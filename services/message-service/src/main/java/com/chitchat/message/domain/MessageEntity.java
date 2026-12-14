package com.chitchat.message.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * A single message. Bodies are stored encrypted at rest; see
 * {@code PayloadCipher}.
 */
@Entity
@Table(
        name = "messages",
        indexes = {
                // History is always read newest-first within one chat.
                @Index(name = "idx_messages_chat_created", columnList = "chat_id, created_at"),
                @Index(name = "idx_messages_sender", columnList = "sender_id")
        },
        uniqueConstraints = @UniqueConstraint(
                name = "uk_messages_sender_client_id",
                columnNames = {"sender_id", "client_message_id"}
        )
)
public class MessageEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "chat_id", nullable = false)
    private Long chatId;

    @Column(name = "sender_id", nullable = false)
    private Long senderId;

    @Column(length = 8192)
    private String content;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Enumerated(EnumType.STRING)
    @Column(length = 16, nullable = false)
    private MessageType type = MessageType.TEXT;

    @Column(name = "media_url", length = 512)
    private String mediaUrl;

    /**
     * Sender-supplied id for the send, used to make retries idempotent. Unique
     * per sender when present; null for messages the server originates, such as
     * call log entries.
     */
    @Column(name = "client_message_id", length = 64)
    private String clientMessageId;

    @Column(name = "reply_to_message_id", length = 36)
    private String replyToMessageId;

    @Column(name = "reply_preview", length = 512)
    private String replyPreview;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "deleted_at")
    private Instant deletedAt;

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

    public Long getSenderId() {
        return senderId;
    }

    public void setSenderId(Long senderId) {
        this.senderId = senderId;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public MessageType getType() {
        return type;
    }

    public void setType(MessageType type) {
        this.type = type;
    }

    public String getMediaUrl() {
        return mediaUrl;
    }

    public void setMediaUrl(String mediaUrl) {
        this.mediaUrl = mediaUrl;
    }

    public String getClientMessageId() {
        return clientMessageId;
    }

    public void setClientMessageId(String clientMessageId) {
        this.clientMessageId = clientMessageId;
    }

    public String getReplyToMessageId() {
        return replyToMessageId;
    }

    public void setReplyToMessageId(String replyToMessageId) {
        this.replyToMessageId = replyToMessageId;
    }

    public String getReplyPreview() {
        return replyPreview;
    }

    public void setReplyPreview(String replyPreview) {
        this.replyPreview = replyPreview;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
    }

    public boolean isDeleted() {
        return deletedAt != null;
    }
}
