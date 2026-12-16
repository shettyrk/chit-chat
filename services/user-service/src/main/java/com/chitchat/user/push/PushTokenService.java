package com.chitchat.user.push;

import com.chitchat.user.domain.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class PushTokenService {
    /** A phone rarely has more; this caps damage from a client registering in a loop. */
    static final int MAX_TOKENS_PER_USER = 10;

    private final PushTokenRepository tokens;
    private final UserRepository users;

    public PushTokenService(PushTokenRepository tokens, UserRepository users) {
        this.tokens = tokens;
        this.users = users;
    }

    @Transactional
    public void register(Long userId, String token, PushPlatform platform) {
        if (platform == PushPlatform.EXPO && !(token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken["))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Not an Expo push token");
        }
        Instant now = Instant.now();
        PushTokenEntity row = tokens.findByToken(token).orElseGet(() -> {
            PushTokenEntity fresh = new PushTokenEntity();
            fresh.setToken(token);
            fresh.setCreatedAt(now);
            return fresh;
        });
        // Re-registering on another account moves the device: the previous
        // owner must stop receiving pushes on a phone they no longer hold.
        row.setUserId(userId);
        row.setPlatform(platform);
        row.setUpdatedAt(now);
        tokens.save(row);

        List<PushTokenEntity> mine = tokens.findByUserIdIn(List.of(userId));
        if (mine.size() > MAX_TOKENS_PER_USER) {
            mine.stream()
                    .sorted((a, b) -> a.getUpdatedAt().compareTo(b.getUpdatedAt()))
                    .limit(mine.size() - MAX_TOKENS_PER_USER)
                    .forEach(tokens::delete);
        }
    }

    @Transactional
    public void unregister(Long userId, String token) {
        tokens.deleteByTokenAndUserId(token, userId);
    }

    /** Called by notification-service when the push provider reports a dead token. */
    @Transactional
    public void forget(String token) {
        tokens.deleteByToken(token);
    }

    @Transactional
    public void forgetUser(Long userId) {
        tokens.deleteByUserId(userId);
    }

    /**
     * Display name and device tokens for each recipient that has any.
     *
     * <p>With a {@code senderId}, recipients on either side of a block with the
     * sender are dropped, matching what message delivery already does.
     */
    @Transactional(readOnly = true)
    public List<PushTarget> targets(Collection<Long> userIds, Long senderId) {
        if (userIds.isEmpty()) {
            return List.of();
        }
        Set<Long> senderBlocks = senderId == null
                ? Set.of()
                : users.findById(senderId).map(user -> Set.copyOf(user.getBlockedUserIds())).orElse(Set.of());
        Map<Long, List<PushTarget.Device>> devices = tokens.findByUserIdIn(userIds).stream()
                .collect(Collectors.groupingBy(
                        PushTokenEntity::getUserId,
                        Collectors.mapping(t -> new PushTarget.Device(t.getToken(), t.getPlatform()), Collectors.toList())
                ));
        return users.findAllById(devices.keySet()).stream()
                .filter(user -> !user.isDeleted())
                .filter(user -> !senderBlocks.contains(user.getId()))
                .filter(user -> senderId == null || !user.getBlockedUserIds().contains(senderId))
                .map(user -> new PushTarget(user.getId(), user.getName(), devices.get(user.getId())))
                .toList();
    }

    public record PushTarget(Long userId, String name, List<Device> devices) {
        public record Device(String token, PushPlatform platform) {
        }
    }
}
