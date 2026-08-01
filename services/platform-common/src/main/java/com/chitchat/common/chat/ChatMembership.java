package com.chitchat.common.chat;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.util.List;
import java.util.Set;

/**
 * Answers "is this user in this chat?" and "who else is in this chat?".
 *
 * <p>Both questions were previously answered with a fresh {@code SELECT} on
 * every message send and every STOMP subscribe. Membership changes rarely, so
 * results are cached in-process for a short window and evicted eagerly when
 * chat-service announces a change on {@code chat.membership.changed}.
 */
public class ChatMembership {
    private static final Duration TTL = Duration.ofSeconds(60);
    private static final int MAX_CHATS = 50_000;

    private final JdbcTemplate jdbc;
    private final Cache<Long, Set<Long>> membersByChat = Caffeine.newBuilder()
            .expireAfterWrite(TTL)
            .maximumSize(MAX_CHATS)
            .build();

    public ChatMembership(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** All user ids belonging to the chat. */
    public Set<Long> members(Long chatId) {
        if (chatId == null) {
            return Set.of();
        }
        return membersByChat.get(chatId, id -> Set.copyOf(
                jdbc.queryForList("select user_id from chat_members where chat_id = ?", Long.class, id)
        ));
    }

    public boolean isMember(Long chatId, Long userId) {
        return chatId != null && userId != null && members(chatId).contains(userId);
    }

    /** Every member except the given user — the recipients of their message. */
    public List<Long> recipients(Long chatId, Long senderId) {
        return members(chatId).stream()
                .filter(userId -> !userId.equals(senderId))
                .toList();
    }

    /** Drops the cached membership for one chat. */
    public void evict(Long chatId) {
        if (chatId != null) {
            membersByChat.invalidate(chatId);
        }
    }

    public void evictAll() {
        membersByChat.invalidateAll();
    }
}
