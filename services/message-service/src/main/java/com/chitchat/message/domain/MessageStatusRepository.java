package com.chitchat.message.domain;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface MessageStatusRepository extends JpaRepository<MessageStatusEntity, Long> {

    List<MessageStatusEntity> findByMessageId(String messageId);

    List<MessageStatusEntity> findByMessageIdIn(List<String> messageIds);

    Optional<MessageStatusEntity> findByMessageIdAndUserId(String messageId, Long userId);

    /**
     * Marks a whole chat read for one user in a single statement.
     *
     * <p>Clients previously issued one PATCH per message when opening a chat.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update MessageStatusEntity s
            set s.status = :status, s.updatedAt = :now
            where s.userId = :userId
              and s.status <> :status
              and s.messageId in (
                  select m.id from MessageEntity m where m.chatId = :chatId
              )
            """)
    int markChatStatus(
            @Param("chatId") Long chatId,
            @Param("userId") Long userId,
            @Param("status") DeliveryStatus status,
            @Param("now") Instant now
    );

    long countByUserIdAndStatus(Long userId, DeliveryStatus status);
}
