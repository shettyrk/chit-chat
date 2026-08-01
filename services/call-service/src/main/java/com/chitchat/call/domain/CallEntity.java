package com.chitchat.call.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Duration;
import java.time.Instant;

/** One call, from invite to hang-up. */
@Entity
@Table(
        name = "calls",
        indexes = {
                @Index(name = "idx_calls_chat_started", columnList = "chat_id, started_at"),
                // Drives the ring-timeout sweep.
                @Index(name = "idx_calls_status_started", columnList = "status, started_at")
        }
)
public class CallEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "chat_id", nullable = false)
    private Long chatId;

    @Column(name = "initiator_id", nullable = false)
    private Long initiatorId;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Enumerated(EnumType.STRING)
    @Column(length = 16, nullable = false)
    private CallMedia media = CallMedia.AUDIO;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Enumerated(EnumType.STRING)
    @Column(length = 16, nullable = false)
    private CallStatus status = CallStatus.RINGING;

    @Column(name = "started_at", nullable = false, updatable = false)
    private Instant startedAt = Instant.now();

    /** When the first callee accepted. Null for missed and declined calls. */
    @Column(name = "answered_at")
    private Instant answeredAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Column(name = "end_reason", length = 64)
    private String endReason;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public Long getChatId() {
        return chatId;
    }

    public void setChatId(Long chatId) {
        this.chatId = chatId;
    }

    public Long getInitiatorId() {
        return initiatorId;
    }

    public void setInitiatorId(Long initiatorId) {
        this.initiatorId = initiatorId;
    }

    public CallMedia getMedia() {
        return media;
    }

    public void setMedia(CallMedia media) {
        this.media = media;
    }

    public CallStatus getStatus() {
        return status;
    }

    public void setStatus(CallStatus status) {
        this.status = status;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(Instant startedAt) {
        this.startedAt = startedAt;
    }

    public Instant getAnsweredAt() {
        return answeredAt;
    }

    public void setAnsweredAt(Instant answeredAt) {
        this.answeredAt = answeredAt;
    }

    public Instant getEndedAt() {
        return endedAt;
    }

    public void setEndedAt(Instant endedAt) {
        this.endedAt = endedAt;
    }

    public String getEndReason() {
        return endReason;
    }

    public void setEndReason(String endReason) {
        this.endReason = endReason;
    }

    /** Talk time, measured from answer rather than from invite. */
    public Duration talkDuration() {
        if (answeredAt == null) {
            return Duration.ZERO;
        }
        return Duration.between(answeredAt, endedAt == null ? Instant.now() : endedAt);
    }
}
