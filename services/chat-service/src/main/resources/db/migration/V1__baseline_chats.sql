-- Baseline schema owned by chat-service.
--
-- chat_members is read by message-service and call-service for authorization,
-- so its shape is effectively a cross-service contract. Changing it requires
-- checking those consumers.

CREATE TABLE IF NOT EXISTS chats (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    type       VARCHAR(16)  NOT NULL,
    name       VARCHAR(120) NULL,
    avatar_url VARCHAR(512) NULL,
    created_at DATETIME(6)  NOT NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS chat_members (
    chat_id BIGINT NOT NULL,
    user_id BIGINT NULL,
    -- "which chats is this user in" drives the chat list.
    KEY idx_chat_members_user (user_id),
    KEY idx_chat_members_chat (chat_id),
    CONSTRAINT fk_chat_members_chat
        FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS chat_admins (
    chat_id BIGINT NOT NULL,
    user_id BIGINT NULL,
    KEY idx_chat_admins_chat (chat_id),
    CONSTRAINT fk_chat_admins_chat
        FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
