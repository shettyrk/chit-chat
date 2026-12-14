package com.chitchat.message.domain;

import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface MessageRepository extends JpaRepository<MessageEntity, String> {

    /**
     * Backs idempotent sends: a retried POST carrying the same client id
     * resolves to the message the first attempt created.
     */
    Optional<MessageEntity> findBySenderIdAndClientMessageId(Long senderId, String clientMessageId);

    /**
     * Newest page of a chat's history.
     *
     * <p>The previous {@code findByChatIdOrderByTimestampAsc} loaded every
     * message in the chat on each open, which grows without bound. Callers now
     * page backwards from the newest message.
     */
    Slice<MessageEntity> findByChatIdOrderByCreatedAtDesc(Long chatId, Pageable pageable);

    /** Page of history strictly older than {@code before}, for infinite scroll. */
    Slice<MessageEntity> findByChatIdAndCreatedAtLessThanOrderByCreatedAtDesc(
            Long chatId, Instant before, Pageable pageable
    );

    /**
     * Latest message per chat, so the chat list renders in one query instead of
     * one history request per chat.
     *
     * <p>The alias must not be {@code inner} — that is a reserved word in HQL.
     */
    @Query("""
            select m from MessageEntity m
            where m.chatId in :chatIds
              and m.createdAt = (
                  select max(latest.createdAt)
                  from MessageEntity latest
                  where latest.chatId = m.chatId
              )
            """)
    List<MessageEntity> findLatestPerChat(@Param("chatIds") List<Long> chatIds);
}
