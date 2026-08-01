package com.chitchat.call.domain;

import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface CallRepository extends JpaRepository<CallEntity, String> {

    Slice<CallEntity> findByChatIdOrderByStartedAtDesc(Long chatId, Pageable pageable);

    /** Calls a user took part in, newest first. */
    @Query("""
            select c from CallEntity c
            where c.id in (select p.callId from CallParticipantEntity p where p.userId = :userId)
            order by c.startedAt desc
            """)
    Slice<CallEntity> findByParticipant(@Param("userId") Long userId, Pageable pageable);

    /** Unanswered calls past the ring timeout, swept into MISSED. */
    List<CallEntity> findByStatusAndStartedAtBefore(CallStatus status, Instant before);

    /** Runaway calls past the hard duration ceiling. */
    List<CallEntity> findByStatusAndAnsweredAtBefore(CallStatus status, Instant before);

    /** Prevents a user from starting a second call while one is in flight. */
    @Query("""
            select count(c) from CallEntity c
            where c.chatId = :chatId and c.status in (
                com.chitchat.call.domain.CallStatus.RINGING,
                com.chitchat.call.domain.CallStatus.ACTIVE
            )
            """)
    long countLiveCallsInChat(@Param("chatId") Long chatId);
}
