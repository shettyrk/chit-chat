package com.chitchat.message.service;

import com.chitchat.common.chat.ChatMembership;
import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.common.json.JsonCodec;
import com.chitchat.common.messaging.Subjects;
import com.chitchat.message.domain.DeliveryStatus;
import com.chitchat.message.domain.MessageEntity;
import com.chitchat.message.domain.MessageRepository;
import com.chitchat.message.domain.MessageStatusEntity;
import com.chitchat.message.domain.MessageStatusRepository;
import com.chitchat.message.domain.MessageType;
import com.chitchat.message.dto.MessageEvent;
import com.chitchat.message.dto.Requests;
import io.nats.client.Connection;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Message send, history and delivery-state logic.
 *
 * <p>Extracted from {@code MessageController}, which previously mixed HTTP
 * concerns, raw SQL and NATS publishing in one class.
 */
@Service
public class MessageService {
    /** Upper bound on page size so a client cannot ask for a whole chat. */
    private static final int MAX_PAGE_SIZE = 100;
    private static final int DEFAULT_PAGE_SIZE = 50;
    private static final int REPLY_PREVIEW_LIMIT = 120;

    private final MessageRepository messages;
    private final MessageStatusRepository statuses;
    private final ChatMembership membership;
    private final BlockRegistry blocks;
    private final PayloadCipher cipher;
    private final JsonCodec json;
    private final Connection nats;
    private final JdbcTemplate jdbc;

    public MessageService(
            MessageRepository messages,
            MessageStatusRepository statuses,
            ChatMembership membership,
            BlockRegistry blocks,
            PayloadCipher cipher,
            JsonCodec json,
            Connection nats,
            JdbcTemplate jdbc
    ) {
        this.messages = messages;
        this.statuses = statuses;
        this.membership = membership;
        this.blocks = blocks;
        this.cipher = cipher;
        this.json = json;
        this.nats = nats;
        this.jdbc = jdbc;
    }

    @Transactional
    public MessageEvent send(Long senderId, Requests.SendMessage request) {
        requireMember(request.chatId(), senderId);

        List<Long> recipientIds = membership.recipients(request.chatId(), senderId);
        if (isPrivateChat(request.chatId()) && blocks.anyBlockBetween(senderId, recipientIds)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This conversation is blocked");
        }

        MessageType type = request.type() == null ? MessageType.TEXT : request.type();
        if (type == MessageType.TEXT && (request.content() == null || request.content().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Text messages need content");
        }
        if (type != MessageType.TEXT && type != MessageType.CALL && request.mediaUrl() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Media messages need a mediaUrl");
        }

        MessageEntity message = new MessageEntity();
        message.setId(UUID.randomUUID().toString());
        message.setChatId(request.chatId());
        message.setSenderId(senderId);
        message.setContent(cipher.encryptText(request.content()));
        message.setType(type);
        message.setMediaUrl(request.mediaUrl());
        message.setReplyToMessageId(request.replyToMessageId());
        message.setReplyPreview(cipher.encryptText(replyPreviewFor(request.chatId(), request.replyToMessageId())));
        messages.save(message);

        // One batch insert rather than a save() per recipient.
        List<MessageStatusEntity> initialStatuses = new ArrayList<>(recipientIds.size());
        for (Long recipientId : recipientIds) {
            MessageStatusEntity status = new MessageStatusEntity();
            status.setMessageId(message.getId());
            status.setUserId(recipientId);
            status.setStatus(DeliveryStatus.SENT);
            initialStatuses.add(status);
        }
        statuses.saveAll(initialStatuses);

        MessageEvent event = MessageEvent.from(message, recipientIds, cipher);
        publishSend(event, recipientIds, senderId);
        return event;
    }

    /**
     * Publishes after the transaction so a rollback cannot leave subscribers
     * holding a message that was never persisted.
     */
    private void publishSend(MessageEvent event, List<Long> recipientIds, Long senderId) {
        byte[] payload = json.bytes(event);
        nats.publish(Subjects.MESSAGE_SEND, payload);
        for (Long recipientId : blocks.deliverableRecipients(senderId, recipientIds)) {
            nats.publish(Subjects.messageReceive(recipientId), payload);
        }
        // Echo to the sender's other devices.
        nats.publish(Subjects.messageReceive(senderId), payload);
    }

    @Transactional(readOnly = true)
    public Requests.MessagePage history(Long userId, Long chatId, Instant before, Integer size) {
        requireMember(chatId, userId);
        int pageSize = Math.clamp(size == null ? DEFAULT_PAGE_SIZE : size, 1, MAX_PAGE_SIZE);
        PageRequest page = PageRequest.of(0, pageSize);

        Slice<MessageEntity> slice = before == null
                ? messages.findByChatIdOrderByCreatedAtDesc(chatId, page)
                : messages.findByChatIdAndCreatedAtLessThanOrderByCreatedAtDesc(chatId, before, page);

        List<MessageEvent> events = slice.getContent().stream()
                .map(message -> MessageEvent.from(message, List.of(), cipher))
                .toList();

        String nextCursor = slice.hasNext() && !events.isEmpty()
                ? events.get(events.size() - 1).createdAt().toString()
                : null;
        return new Requests.MessagePage(events, slice.hasNext(), nextCursor);
    }

    /**
     * Newest message in each of the given chats.
     *
     * <p>Backs the chat list, which previously needed one history request per
     * chat just to show a preview line.
     */
    @Transactional(readOnly = true)
    public List<MessageEvent> latestPerChat(Long userId, List<Long> chatIds) {
        List<Long> visible = chatIds.stream()
                .filter(chatId -> membership.isMember(chatId, userId))
                .toList();
        if (visible.isEmpty()) {
            return List.of();
        }
        return messages.findLatestPerChat(visible).stream()
                .map(message -> MessageEvent.from(message, List.of(), cipher))
                .toList();
    }

    @Transactional
    public Requests.StatusEvent updateStatus(Long userId, String messageId, DeliveryStatus status) {
        MessageEntity message = messages.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        requireMember(message.getChatId(), userId);

        MessageStatusEntity entity = statuses.findByMessageIdAndUserId(messageId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No delivery record for this user"));
        // Delivery state only moves forward: SENT -> DELIVERED -> READ.
        if (status.ordinal() > entity.getStatus().ordinal()) {
            entity.setStatus(status);
            statuses.save(entity);
        }

        Requests.StatusEvent event = new Requests.StatusEvent(messageId, message.getChatId(), userId, entity.getStatus());
        nats.publish(Subjects.read(message.getChatId()), json.bytes(event));
        return event;
    }

    /** Marks every message in a chat read for one user in a single statement. */
    @Transactional
    public Requests.ChatStatusEvent markChatRead(Long userId, Long chatId, DeliveryStatus status) {
        requireMember(chatId, userId);
        DeliveryStatus target = status == null ? DeliveryStatus.READ : status;
        int updated = statuses.markChatStatus(chatId, userId, target, Instant.now());

        Requests.ChatStatusEvent event = new Requests.ChatStatusEvent(chatId, userId, target, updated);
        nats.publish(Subjects.read(chatId), json.bytes(event));
        return event;
    }

    /** Soft-deletes a message. Only the sender may do this. */
    @Transactional
    public MessageEvent delete(Long userId, String messageId) {
        MessageEntity message = messages.findById(messageId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Message not found"));
        if (!message.getSenderId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the sender can delete a message");
        }
        message.setDeletedAt(Instant.now());
        message.setContent(null);
        message.setMediaUrl(null);
        message.setReplyPreview(null);
        messages.save(message);

        MessageEvent event = MessageEvent.from(message, List.of(), cipher);
        byte[] payload = json.bytes(event);
        for (Long recipientId : membership.members(message.getChatId())) {
            nats.publish(Subjects.messageReceive(recipientId), payload);
        }
        return event;
    }

    /**
     * Records a completed call in the chat timeline. Called by call-service via
     * the internal endpoint so call history appears inline with messages.
     */
    @Transactional
    public MessageEvent recordCallEntry(Long chatId, Long callerId, String summary) {
        MessageEntity message = new MessageEntity();
        message.setId(UUID.randomUUID().toString());
        message.setChatId(chatId);
        message.setSenderId(callerId);
        message.setType(MessageType.CALL);
        message.setContent(cipher.encryptText(summary));
        messages.save(message);

        MessageEvent event = MessageEvent.from(message, List.of(), cipher);
        byte[] payload = json.bytes(event);
        for (Long memberId : membership.members(chatId)) {
            nats.publish(Subjects.messageReceive(memberId), payload);
        }
        return event;
    }

    private void requireMember(Long chatId, Long userId) {
        if (chatId == null || userId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chat and user are required");
        }
        if (!membership.isMember(chatId, userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }

    private boolean isPrivateChat(Long chatId) {
        String type = jdbc.queryForObject("select type from chats where id = ?", String.class, chatId);
        return "PRIVATE".equals(type);
    }

    private String replyPreviewFor(Long chatId, String replyToMessageId) {
        if (replyToMessageId == null || replyToMessageId.isBlank()) {
            return null;
        }
        MessageEntity reply = messages.findById(replyToMessageId)
                .filter(message -> message.getChatId().equals(chatId))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Reply target must belong to this chat"
                ));
        String preview = switch (reply.getType()) {
            case IMAGE -> "Photo";
            case VIDEO -> "Video";
            case AUDIO -> "Voice message";
            case FILE -> "Attachment";
            case CALL -> "Call";
            case TEXT -> {
                String content = cipher.decryptText(reply.getContent());
                yield content == null || content.isBlank() ? "Message" : content.trim();
            }
        };
        return preview.length() > REPLY_PREVIEW_LIMIT
                ? preview.substring(0, REPLY_PREVIEW_LIMIT - 3) + "..."
                : preview;
    }
}
