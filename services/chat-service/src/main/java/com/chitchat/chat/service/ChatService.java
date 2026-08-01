package com.chitchat.chat.service;

import com.chitchat.chat.domain.Chat;
import com.chitchat.chat.domain.ChatRepository;
import com.chitchat.chat.domain.ChatType;
import com.chitchat.chat.dto.ChatDtos;
import com.chitchat.common.messaging.Subjects;
import io.nats.client.Connection;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Conversation metadata and membership.
 *
 * <p>Every membership mutation announces itself on
 * {@link Subjects#MEMBERSHIP_CHANGED} so services that cache membership (message
 * and call) evict immediately instead of waiting out their TTL.
 */
@Service
public class ChatService {
    private final ChatRepository chats;
    private final Connection nats;

    public ChatService(ChatRepository chats, Connection nats) {
        this.chats = chats;
        this.nats = nats;
    }

    @Transactional
    public ChatDtos.ChatView create(Long currentUserId, ChatDtos.CreateChatRequest request) {
        Set<Long> memberIds = new HashSet<>(request.memberIds() == null ? Set.of() : request.memberIds());
        memberIds.add(currentUserId);

        if (request.type() == ChatType.PRIVATE) {
            if (memberIds.size() != 2) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private chats require exactly two members");
            }
            // Reuse an existing 1:1 rather than creating a duplicate.
            return chats.findPrivateCandidates(ChatType.PRIVATE, List.copyOf(memberIds)).stream()
                    .filter(chat -> chat.getMemberIds().equals(memberIds))
                    .findFirst()
                    .map(ChatDtos.ChatView::from)
                    .orElseGet(() -> ChatDtos.ChatView.from(persist(request, memberIds, currentUserId)));
        }

        if (memberIds.size() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Groups require at least two members");
        }
        return ChatDtos.ChatView.from(persist(request, memberIds, currentUserId));
    }

    @Transactional(readOnly = true)
    public ChatDtos.ChatView get(Long currentUserId, Long chatId) {
        Chat chat = require(chatId);
        requireMember(chat, currentUserId);
        return ChatDtos.ChatView.from(chat);
    }

    @Transactional(readOnly = true)
    public List<ChatDtos.ChatView> byUser(Long currentUserId, Long userId) {
        if (!currentUserId.equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot list another user's chats");
        }
        return chats.findByMember(userId).stream().map(ChatDtos.ChatView::from).toList();
    }

    @Transactional(readOnly = true)
    public ChatDtos.ChatMembersView members(Long currentUserId, Long chatId) {
        Chat chat = require(chatId);
        requireMember(chat, currentUserId);
        return ChatDtos.ChatMembersView.from(chat);
    }

    @Transactional
    public ChatDtos.ChatView addMember(Long currentUserId, Long chatId, Long userId) {
        Chat chat = require(chatId);
        requireGroupAdmin(chat, currentUserId);
        chat.getMemberIds().add(userId);
        return saveAndAnnounce(chat);
    }

    @Transactional
    public ChatDtos.ChatView removeMember(Long currentUserId, Long chatId, Long userId) {
        Chat chat = require(chatId);
        requireMember(chat, currentUserId);
        if (!chat.isGroup()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private chat members cannot be changed");
        }
        // Leaving is always allowed; removing someone else requires admin.
        if (!currentUserId.equals(userId)) {
            requireGroupAdmin(chat, currentUserId);
        }
        chat.getMemberIds().remove(userId);
        chat.getAdminIds().remove(userId);
        ensureAtLeastOneAdmin(chat);
        return saveAndAnnounce(chat);
    }

    @Transactional
    public ChatDtos.ChatView promoteAdmin(Long currentUserId, Long chatId, Long userId) {
        Chat chat = require(chatId);
        requireGroupAdmin(chat, currentUserId);
        if (!chat.getMemberIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only group members can be admins");
        }
        chat.getAdminIds().add(userId);
        return ChatDtos.ChatView.from(chats.save(chat));
    }

    @Transactional
    public ChatDtos.ChatView demoteAdmin(Long currentUserId, Long chatId, Long userId) {
        Chat chat = require(chatId);
        requireGroupAdmin(chat, currentUserId);
        if (chat.getAdminIds().contains(userId) && chat.getAdminIds().size() <= 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A group needs at least one admin");
        }
        chat.getAdminIds().remove(userId);
        return ChatDtos.ChatView.from(chats.save(chat));
    }

    // -- helpers ----------------------------------------------------------

    private Chat persist(ChatDtos.CreateChatRequest request, Set<Long> memberIds, Long currentUserId) {
        Chat chat = new Chat();
        chat.setType(request.type());
        chat.setName(request.name());
        chat.setMemberIds(memberIds);
        if (request.type() == ChatType.GROUP) {
            chat.getAdminIds().add(currentUserId);
        }
        Chat saved = chats.save(chat);
        announceMembershipChange(saved.getId());
        return saved;
    }

    private ChatDtos.ChatView saveAndAnnounce(Chat chat) {
        Chat saved = chats.save(chat);
        announceMembershipChange(saved.getId());
        return ChatDtos.ChatView.from(saved);
    }

    private void announceMembershipChange(Long chatId) {
        nats.publish(Subjects.MEMBERSHIP_CHANGED, String.valueOf(chatId).getBytes(StandardCharsets.UTF_8));
    }

    private Chat require(Long chatId) {
        return chats.findById(chatId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chat not found"));
    }

    private void requireMember(Chat chat, Long userId) {
        if (userId == null || !chat.getMemberIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }

    private void requireGroupAdmin(Chat chat, Long userId) {
        requireMember(chat, userId);
        if (!chat.isGroup()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Group chat required");
        }
        // Self-heal groups created before admins were tracked.
        if (chat.getAdminIds().isEmpty()) {
            chat.getAdminIds().add(userId);
            chats.save(chat);
            return;
        }
        if (!chat.getAdminIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Group admin permission required");
        }
    }

    private void ensureAtLeastOneAdmin(Chat chat) {
        if (chat.isGroup() && chat.getAdminIds().isEmpty() && !chat.getMemberIds().isEmpty()) {
            chat.getAdminIds().add(chat.getMemberIds().iterator().next());
        }
    }
}
