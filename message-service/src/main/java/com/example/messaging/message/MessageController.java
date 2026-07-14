package com.example.messaging.message;

import io.nats.client.Connection;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@RestController
@RequestMapping("/api/messages")
public class MessageController {
    private final MessageRepository messages;
    private final MessageStatusRepository statuses;
    private final Connection nats;
    private final MessageJson json;
    private final MessageCrypto crypto;
    private final Path mediaDir;
    private final JdbcTemplate jdbc;

    public MessageController(
            MessageRepository messages,
            MessageStatusRepository statuses,
            Connection nats,
            MessageJson json,
            MessageCrypto crypto,
            @Value("${app.media-dir:uploads}") String mediaDir,
            JdbcTemplate jdbc
    ) {
        this.messages = messages;
        this.statuses = statuses;
        this.nats = nats;
        this.json = json;
        this.crypto = crypto;
        this.mediaDir = Path.of(mediaDir).toAbsolutePath().normalize();
        this.jdbc = jdbc;
    }

    @PostMapping
    public MessageEvent send(@RequestHeader("X-User-Id") Long currentUserId, @RequestBody SendMessageRequest request) {
        requireChatMember(request.chatId(), currentUserId);
        List<Long> recipientIds = chatRecipients(request.chatId(), currentUserId);
        if (isPrivateChat(request.chatId()) && hasBlockBetween(currentUserId, recipientIds)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This private chat is blocked");
        }

        MessageEntity message = new MessageEntity();
        MessageType type = request.type() == null ? MessageType.TEXT : request.type();
        message.setId(UUID.randomUUID().toString());
        message.setChatId(request.chatId());
        message.setSenderId(currentUserId);
        message.setContent(crypto.encryptText(request.content()));
        message.setType(type);
        message.setMediaUrl(request.mediaUrl());
        message.setReplyToMessageId(request.replyToMessageId());
        message.setReplyPreview(crypto.encryptText(replyPreviewFor(request.chatId(), request.replyToMessageId())));
        messages.save(message);

        for (Long userId : recipientIds) {
            MessageStatusEntity status = new MessageStatusEntity();
            status.setMessageId(message.getId());
            status.setUserId(userId);
            status.setStatus(DeliveryStatus.SENT);
            statuses.save(status);
        }

        MessageEvent event = MessageEvent.from(message, recipientIds, crypto);
        nats.publish("chat.message.send", json.bytes(event));
        recipientIds.forEach(userId -> nats.publish("chat.message.receive." + userId, json.bytes(event)));
        return event;
    }

    @GetMapping("/chats/{chatId}")
    public List<MessageEvent> history(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("chatId") Long chatId) {
        requireChatMember(chatId, currentUserId);
        return messages.findByChatIdOrderByTimestampAsc(chatId).stream()
                .map(message -> MessageEvent.from(message, List.of(), crypto))
                .toList();
    }

    @PatchMapping("/{messageId}/status")
    public Map<String, Object> updateStatus(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("messageId") String messageId,
            @RequestBody StatusRequest request
    ) {
        MessageEntity message = messages.findById(messageId).orElseThrow();
        requireChatMember(message.getChatId(), currentUserId);
        MessageStatusEntity status = statuses.findByMessageIdAndUserId(messageId, currentUserId).orElseThrow();
        status.setStatus(request.status());
        statuses.save(status);
        nats.publish("chat.read." + message.getChatId(), json.bytes(new StatusEvent(messageId, message.getChatId(), currentUserId, request.status())));
        return Map.of("messageId", messageId, "status", request.status());
    }

    @PostMapping(path = "/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestHeader("X-User-Id") Long currentUserId, @RequestPart("file") MultipartFile file) throws Exception {
        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file is empty");
        }
        Files.createDirectories(mediaDir);
        String originalName = StringUtils.cleanPath(Objects.requireNonNullElse(file.getOriginalFilename(), "upload.bin"))
                .replace("\\", "_")
                .replace("/", "_");
        String name = UUID.randomUUID() + "-" + originalName;
        Path target = mediaDir.resolve(name).normalize();
        if (!target.startsWith(mediaDir)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid file name");
        }
        Files.write(target, crypto.encryptBytes(file.getBytes()));
        String contentType = Objects.requireNonNullElse(file.getContentType(), MediaType.APPLICATION_OCTET_STREAM_VALUE);
        Files.writeString(mediaMetadataPath(target), contentType + "\n" + originalName, StandardCharsets.UTF_8);
        return Map.of("url", "/api/media/" + name);
    }

    private void requireChatMember(Long chatId, Long userId) {
        if (chatId == null || userId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chat membership is required");
        }
        Integer count = jdbc.queryForObject(
                "select count(*) from chat_members where chat_id = ? and user_id = ?",
                Integer.class,
                chatId,
                userId
        );
        if (count == null || count == 0) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }

    private List<Long> chatRecipients(Long chatId, Long senderId) {
        return jdbc.queryForList(
                "select user_id from chat_members where chat_id = ? and user_id <> ?",
                Long.class,
                chatId,
                senderId
        );
    }

    private String replyPreviewFor(Long chatId, String replyToMessageId) {
        if (replyToMessageId == null || replyToMessageId.isBlank()) return null;
        MessageEntity reply = messages.findById(replyToMessageId)
                .filter(message -> message.getChatId().equals(chatId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reply message must belong to this chat"));
        if (reply.getType() == null) return "Message";
        String preview = switch (reply.getType()) {
            case IMAGE -> "Photo";
            case FILE -> "Attachment";
            case TEXT -> {
                String content = crypto.decryptText(reply.getContent());
                yield content == null || content.isBlank() ? "Message" : content.trim();
            }
        };
        return preview.length() > 120 ? preview.substring(0, 117) + "..." : preview;
    }

    private boolean isPrivateChat(Long chatId) {
        String type = jdbc.queryForObject("select type from chats where id = ?", String.class, chatId);
        return "PRIVATE".equals(type);
    }

    private boolean hasBlockBetween(Long senderId, List<Long> recipientIds) {
        if (recipientIds.isEmpty()) return false;
        String placeholders = String.join(",", Collections.nCopies(recipientIds.size(), "?"));
        String sql = "select count(*) from user_blocked_users "
                + "where (owner_id = ? and blocked_user_id in (" + placeholders + ")) "
                + "or (owner_id in (" + placeholders + ") and blocked_user_id = ?)";
        List<Object> args = new ArrayList<>();
        args.add(senderId);
        args.addAll(recipientIds);
        args.addAll(recipientIds);
        args.add(senderId);
        try {
            Integer count = jdbc.queryForObject(sql, Integer.class, args.toArray());
            return count != null && count > 0;
        } catch (Exception ex) {
            return false;
        }
    }

    private Path mediaMetadataPath(Path mediaPath) {
        return mediaPath.resolveSibling(mediaPath.getFileName() + ".meta");
    }
}

record SendMessageRequest(Long chatId, Long senderId, List<Long> recipientIds, String content, MessageType type, String mediaUrl, String replyToMessageId) {}
record StatusRequest(Long chatId, Long userId, DeliveryStatus status) {}
record StatusEvent(String messageId, Long chatId, Long userId, DeliveryStatus status) {}
