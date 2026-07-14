package com.example.messaging.chat;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/chats")
public class ChatController {
    private final ChatRepository chats;

    public ChatController(ChatRepository chats) {
        this.chats = chats;
    }

    @PostMapping
    public Chat create(@RequestHeader("X-User-Id") Long currentUserId, @RequestBody ChatRequest request) {
        if (request.type() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chat type is required");
        }
        Set<Long> memberIds = new HashSet<>(request.memberIds() == null ? Set.of() : request.memberIds());
        memberIds.add(currentUserId);
        if (request.type() == ChatType.PRIVATE && memberIds.size() == 2) {
            return chats.findPrivateCandidates(ChatType.PRIVATE, memberIds.stream().toList()).stream()
                    .filter(chat -> chat.getMemberIds().equals(memberIds))
                    .findFirst()
                    .orElseGet(() -> save(request, memberIds, currentUserId));
        }
        if (request.type() == ChatType.PRIVATE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private chats require exactly two members");
        }
        return save(request, memberIds, currentUserId);
    }

    private Chat save(ChatRequest request, Set<Long> memberIds, Long currentUserId) {
        if (request.type() == ChatType.GROUP && memberIds.size() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Groups require at least two members");
        }
        Chat chat = new Chat();
        chat.setType(request.type());
        chat.setName(request.name());
        chat.setMemberIds(memberIds);
        if (request.type() == ChatType.GROUP) {
            chat.getAdminIds().add(currentUserId);
        }
        return chats.save(chat);
    }

    @GetMapping("/{id}")
    public Chat get(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("id") Long id) {
        Chat chat = chats.findById(id).orElseThrow();
        requireMember(chat, currentUserId);
        return chat;
    }

    @GetMapping("/users/{userId}")
    public List<Chat> byUser(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("userId") Long userId) {
        if (!currentUserId.equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot list another user's chats");
        }
        return chats.findByMember(userId);
    }

    @PostMapping("/{id}/members/{userId}")
    public Chat addMember(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        Chat chat = chats.findById(id).orElseThrow();
        requireGroupAdmin(chat, currentUserId);
        chat.getMemberIds().add(userId);
        return chats.save(chat);
    }

    @GetMapping("/{id}/members")
    public ChatMembersView members(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("id") Long id) {
        Chat chat = chats.findById(id).orElseThrow();
        requireMember(chat, currentUserId);
        return ChatMembersView.from(chat);
    }

    @DeleteMapping("/{id}/members/{userId}")
    public Chat removeMember(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        Chat chat = chats.findById(id).orElseThrow();
        requireMember(chat, currentUserId);
        if (chat.getType() != ChatType.GROUP) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Private chat members cannot be changed");
        }
        if (!currentUserId.equals(userId)) {
            requireGroupAdmin(chat, currentUserId);
        }
        chat.getMemberIds().remove(userId);
        chat.getAdminIds().remove(userId);
        ensureAtLeastOneAdmin(chat);
        return chats.save(chat);
    }

    @PostMapping("/{id}/admins/{userId}")
    public Chat promoteAdmin(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        Chat chat = chats.findById(id).orElseThrow();
        requireGroupAdmin(chat, currentUserId);
        if (!chat.getMemberIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only group members can be admins");
        }
        chat.getAdminIds().add(userId);
        return chats.save(chat);
    }

    @DeleteMapping("/{id}/admins/{userId}")
    public Chat demoteAdmin(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @PathVariable("userId") Long userId
    ) {
        Chat chat = chats.findById(id).orElseThrow();
        requireGroupAdmin(chat, currentUserId);
        if (chat.getAdminIds().contains(userId) && chat.getAdminIds().size() <= 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A group needs at least one admin");
        }
        chat.getAdminIds().remove(userId);
        return chats.save(chat);
    }

    private void requireMember(Chat chat, Long userId) {
        if (userId == null || !chat.getMemberIds().contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }

    private void requireGroupAdmin(Chat chat, Long userId) {
        requireMember(chat, userId);
        if (chat.getType() != ChatType.GROUP) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Group chat required");
        }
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
        if (chat.getType() == ChatType.GROUP && chat.getAdminIds().isEmpty() && !chat.getMemberIds().isEmpty()) {
            chat.getAdminIds().add(chat.getMemberIds().iterator().next());
        }
    }
}

record ChatRequest(ChatType type, String name, Set<Long> memberIds) {}
record ChatMembersView(Long chatId, Set<Long> memberIds, Set<Long> adminIds) {
    static ChatMembersView from(Chat chat) {
        return new ChatMembersView(chat.getId(), Set.copyOf(chat.getMemberIds()), Set.copyOf(chat.getAdminIds()));
    }
}
