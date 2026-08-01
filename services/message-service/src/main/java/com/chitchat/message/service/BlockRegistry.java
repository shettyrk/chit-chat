package com.chitchat.message.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.Set;

/**
 * Reads the block list that user-service owns.
 *
 * <p>The previous implementation built an {@code IN (...)} clause by string
 * concatenation and swallowed every exception, which meant a malformed query
 * silently reported "not blocked". This version binds parameters properly and
 * lets failures surface.
 */
@Component
public class BlockRegistry {
    private static final Duration TTL = Duration.ofSeconds(30);

    private final JdbcTemplate jdbc;
    private final Cache<Long, Set<Long>> blockedByOwner = Caffeine.newBuilder()
            .expireAfterWrite(TTL)
            .maximumSize(50_000)
            .build();

    public BlockRegistry(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** User ids that {@code ownerId} has blocked. */
    public Set<Long> blockedBy(Long ownerId) {
        if (ownerId == null) {
            return Set.of();
        }
        return blockedByOwner.get(ownerId, id -> Set.copyOf(jdbc.queryForList(
                "select blocked_user_id from user_blocked_users where owner_id = ?", Long.class, id
        )));
    }

    /**
     * True when a block exists in either direction between the sender and any
     * of the recipients.
     */
    public boolean anyBlockBetween(Long senderId, Collection<Long> recipientIds) {
        if (senderId == null || recipientIds == null || recipientIds.isEmpty()) {
            return false;
        }
        Set<Long> senderBlocks = blockedBy(senderId);
        for (Long recipientId : recipientIds) {
            if (senderBlocks.contains(recipientId) || blockedBy(recipientId).contains(senderId)) {
                return true;
            }
        }
        return false;
    }

    /** Filters out recipients on either side of a block. */
    public List<Long> deliverableRecipients(Long senderId, Collection<Long> recipientIds) {
        Set<Long> senderBlocks = blockedBy(senderId);
        return recipientIds.stream()
                .filter(recipientId -> !senderBlocks.contains(recipientId))
                .filter(recipientId -> !blockedBy(recipientId).contains(senderId))
                .toList();
    }

    public void evict(Long ownerId) {
        blockedByOwner.invalidate(ownerId);
    }
}
