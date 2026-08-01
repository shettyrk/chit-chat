package com.chitchat.presence;

import com.chitchat.common.json.JsonCodec;
import com.chitchat.common.messaging.Subjects;
import io.nats.client.Connection;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Online/offline state and typing indicators.
 *
 * <p>Presence is stored in Redis with a TTL, so a client that disappears
 * without sending {@code /offline} ages out on its own.
 */
@RestController
@RequestMapping("/api/presence")
public class PresenceController {
    /** Presence expires if the client stops heartbeating. */
    private static final Duration PRESENCE_TTL = Duration.ofMinutes(5);
    private static final String KEY_PREFIX = "presence:";

    private final StringRedisTemplate redis;
    private final Connection nats;
    private final JsonCodec json;

    public PresenceController(StringRedisTemplate redis, Connection nats, JsonCodec json) {
        this.redis = redis;
        this.nats = nats;
        this.json = json;
    }

    @PostMapping("/{userId}/online")
    public PresenceEvent online(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        requireSelf(currentUserId, userId);
        return update(userId, "ONLINE");
    }

    @PostMapping("/{userId}/offline")
    public PresenceEvent offline(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("userId") Long userId
    ) {
        requireSelf(currentUserId, userId);
        return update(userId, "OFFLINE");
    }

    @GetMapping("/{userId}")
    public PresenceView get(@PathVariable("userId") Long userId) {
        String status = redis.opsForValue().get(KEY_PREFIX + userId);
        return new PresenceView(userId, status == null ? "OFFLINE" : status);
    }

    /** Bulk presence lookup, so a chat list needs one call rather than N. */
    @PostMapping("/bulk")
    public List<PresenceView> bulk(@RequestBody BulkPresenceRequest request) {
        if (request.userIds() == null || request.userIds().isEmpty()) {
            return List.of();
        }
        List<String> keys = request.userIds().stream().map(id -> KEY_PREFIX + id).toList();
        List<String> values = redis.opsForValue().multiGet(keys);
        return java.util.stream.IntStream.range(0, request.userIds().size())
                .mapToObj(index -> {
                    String status = values == null ? null : values.get(index);
                    return new PresenceView(request.userIds().get(index), status == null ? "OFFLINE" : status);
                })
                .toList();
    }

    @PostMapping("/typing")
    public TypingEvent typing(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody TypingRequest request
    ) {
        // The user id comes from the authenticated header, never the body.
        TypingEvent event = new TypingEvent(request.chatId(), currentUserId, request.typing());
        nats.publish(Subjects.typing(event.chatId()), json.bytes(event));
        return event;
    }

    private PresenceEvent update(Long userId, String status) {
        redis.opsForValue().set(KEY_PREFIX + userId, status, PRESENCE_TTL);
        PresenceEvent event = new PresenceEvent(userId, status, Instant.now());
        nats.publish(Subjects.USER_STATUS_UPDATE, json.bytes(event));
        return event;
    }

    private void requireSelf(Long currentUserId, Long targetUserId) {
        if (currentUserId == null || !currentUserId.equals(targetUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot update another user's presence");
        }
    }

    public record PresenceEvent(Long userId, String status, Instant timestamp) {
    }

    public record PresenceView(Long userId, String status) {
    }

    public record TypingRequest(@NotNull Long chatId, boolean typing) {
    }

    public record TypingEvent(Long chatId, Long userId, boolean typing) {
    }

    public record BulkPresenceRequest(List<Long> userIds) {
    }
}
