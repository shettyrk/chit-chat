-- Device push tokens. One row per device; a token that moves to another
-- account (a phone handed to someone else) is reassigned, never duplicated.
CREATE TABLE IF NOT EXISTS user_push_tokens (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    user_id    BIGINT       NOT NULL,
    token      VARCHAR(255) NOT NULL,
    platform   VARCHAR(8)   NOT NULL,
    created_at DATETIME(6)  NOT NULL,
    updated_at DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_push_tokens_token (token),
    KEY idx_user_push_tokens_user (user_id),
    CONSTRAINT fk_user_push_tokens_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
