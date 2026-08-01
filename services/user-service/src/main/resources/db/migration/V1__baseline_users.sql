-- Baseline schema owned by user-service.
--
-- Enum-backed columns are plain VARCHAR rather than MySQL ENUM or CHECK
-- constraints: the application enum is the source of truth, and this way adding
-- a new value does not require a schema change that Hibernate's `validate`
-- would not have caught at boot anyway.

CREATE TABLE IF NOT EXISTS users (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    name           VARCHAR(120) NULL,
    phone          VARCHAR(32)  NOT NULL,
    password_hash  VARCHAR(100) NULL,
    status         VARCHAR(16)  NULL,
    avatar_url     VARCHAR(512) NULL,
    about          VARCHAR(200) NULL,
    phone_verified BIT(1)       NOT NULL DEFAULT b'0',
    deleted        BIT(1)       NOT NULL DEFAULT b'0',
    created_at     DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY idx_users_phone (phone)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- Numbers the user has explicitly saved. Contact discovery is opt-in, so this
-- gates whose profile they are allowed to see.
CREATE TABLE IF NOT EXISTS user_saved_contacts (
    owner_id BIGINT      NOT NULL,
    phone    VARCHAR(32) NULL,
    KEY idx_user_saved_contacts_owner (owner_id),
    CONSTRAINT fk_user_saved_contacts_owner
        FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- Read directly by message-service and call-service to suppress delivery.
CREATE TABLE IF NOT EXISTS user_blocked_users (
    owner_id        BIGINT NOT NULL,
    blocked_user_id BIGINT NULL,
    KEY idx_user_blocked_users_owner (owner_id),
    KEY idx_user_blocked_users_blocked (blocked_user_id),
    CONSTRAINT fk_user_blocked_users_owner
        FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_reports (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    reporter_id      BIGINT       NOT NULL,
    reported_user_id BIGINT       NOT NULL,
    chat_id          BIGINT       NULL,
    reason           VARCHAR(500) NULL,
    created_at       DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_user_reports_reported (reported_user_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
