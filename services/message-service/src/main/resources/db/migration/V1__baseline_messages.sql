-- Baseline schema owned by message-service.
--
-- No foreign key to chats: that table belongs to chat-service, and coupling the
-- two schemas would stop either from being extracted to its own database.

CREATE TABLE IF NOT EXISTS messages (
    id                  VARCHAR(36)   NOT NULL,
    chat_id             BIGINT        NOT NULL,
    sender_id           BIGINT        NOT NULL,
    -- Encrypted at rest, so it is longer than the 8000-char plaintext limit.
    content             VARCHAR(8192) NULL,
    type                VARCHAR(16)   NOT NULL,
    media_url           VARCHAR(512)  NULL,
    reply_to_message_id VARCHAR(36)   NULL,
    reply_preview       VARCHAR(512)  NULL,
    created_at          DATETIME(6)   NOT NULL,
    -- Soft delete: the row stays so replies pointing at it stay resolvable.
    deleted_at          DATETIME(6)   NULL,
    PRIMARY KEY (id),
    -- Serves the paged history query, which is always newest-first per chat.
    KEY idx_messages_chat_created (chat_id, created_at),
    KEY idx_messages_sender (sender_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS message_status (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    message_id VARCHAR(36) NOT NULL,
    user_id    BIGINT      NOT NULL,
    status     VARCHAR(16) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    -- One row per (message, recipient); also makes the status lookup a unique seek.
    UNIQUE KEY uk_message_status_message_user (message_id, user_id),
    -- Serves unread counts.
    KEY idx_message_status_user (user_id, status),
    CONSTRAINT fk_message_status_message
        FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
