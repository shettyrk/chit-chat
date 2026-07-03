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
import java.nio.file.Files;
import java.nio.file.Path;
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
    private final Path mediaDir;
    private final JdbcTemplate jdbc;

    public MessageController(
            MessageRepository messages,
            MessageStatusRepository statuses,
            Connection nats,
            MessageJson json,
            @Value("${app.media-dir:uploads}") String mediaDir,
            JdbcTemplate jdbc
    ) {
        this.messages = messages;
        this.statuses = statuses;
        this.nats = nats;
        this.json = json;
        this.mediaDir = Path.of(mediaDir).toAbsolutePath().normalize();
        this.jdbc = jdbc;
    }

    @PostMapping
    public MessageEvent send(@RequestHeader("X-User-Id") Long currentUserId, @RequestBody SendMessageRequest request) {
        requireChatMember(request.chatId(), currentUserId);
        List<Long> recipientIds = request.recipientIds() == null
                ? List.of()
                : request.recipientIds().stream()
                .filter(Objects::nonNull)
                .filter(userId -> !userId.equals(currentUserId))
                .distinct()
                .toList();

        MessageEntity message = new MessageEntity();
        message.setId(UUID.randomUUID().toString());
        message.setChatId(request.chatId());
        message.setSenderId(currentUserId);
        message.setContent(request.content());
        message.setType(request.type());
        message.setMediaUrl(request.mediaUrl());
        messages.save(message);

        for (Long userId : recipientIds) {
            MessageStatusEntity status = new MessageStatusEntity();
            status.setMessageId(message.getId());
            status.setUserId(userId);
            status.setStatus(DeliveryStatus.SENT);
            statuses.save(status);
        }

        MessageEvent event = MessageEvent.from(message, recipientIds);
        nats.publish("chat.message.send", json.bytes(event));
        recipientIds.forEach(userId -> nats.publish("chat.message.receive." + userId, json.bytes(event)));
        return event;
    }

    @GetMapping("/chats/{chatId}")
    public List<MessageEntity> history(@RequestHeader("X-User-Id") Long currentUserId, @PathVariable("chatId") Long chatId) {
        requireChatMember(chatId, currentUserId);
        return messages.findByChatIdOrderByTimestampAsc(chatId);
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
        file.transferTo(target);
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
}

record SendMessageRequest(Long chatId, Long senderId, List<Long> recipientIds, String content, MessageType type, String mediaUrl) {}
record StatusRequest(Long chatId, Long userId, DeliveryStatus status) {}
record StatusEvent(String messageId, Long chatId, Long userId, DeliveryStatus status) {}
