package com.chitchat.message.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * One NATS event awaiting publication.
 *
 * <p>Written in the same transaction as the change it describes, so the record
 * of "this happened" and the promise to tell everyone about it commit or roll
 * back together.
 */
@Entity
@Table(
        name = "message_outbox",
        indexes = @Index(name = "idx_message_outbox_pending", columnList = "published_at, id")
)
public class OutboxEntry {
    /** Ascending id doubles as publication order and as the dedup key. */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String subject;

    // Match the V3 LONGBLOB and the JDBC type returned by MySQL Connector/J.
    @JdbcTypeCode(SqlTypes.LONGVARBINARY)
    @Column(nullable = false, columnDefinition = "LONGBLOB")
    private byte[] payload;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    /** Null until the relay has confirmation the event reached NATS. */
    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "last_error", length = 500)
    private String lastError;

    protected OutboxEntry() {
    }

    public OutboxEntry(String subject, byte[] payload) {
        this.subject = subject;
        this.payload = payload;
    }

    public Long getId() {
        return id;
    }

    public String getSubject() {
        return subject;
    }

    public byte[] getPayload() {
        return payload;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void markPublished() {
        this.publishedAt = Instant.now();
        this.lastError = null;
    }

    public void markFailed(String error) {
        this.attempts++;
        // The column is bounded; a stack-trace-length message must not fail the
        // update that records the failure.
        this.lastError = error == null || error.length() <= 500 ? error : error.substring(0, 500);
    }

    public int getAttempts() {
        return attempts;
    }

    public String getLastError() {
        return lastError;
    }
}
