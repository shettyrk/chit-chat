package com.chitchat.call.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CallParticipantRepository extends JpaRepository<CallParticipantEntity, Long> {

    List<CallParticipantEntity> findByCallId(String callId);

    List<CallParticipantEntity> findByCallIdIn(List<String> callIds);

    Optional<CallParticipantEntity> findByCallIdAndUserId(String callId, Long userId);

    long countByCallIdAndState(String callId, ParticipantState state);
}
