-- Baseline schema owned by call-service.
--
-- call_participants is also read by message-service, which uses it to authorize
-- /topic/call-state/{callId} STOMP subscriptions.

CREATE TABLE IF NOT EXISTS calls (
    id           VARCHAR(36) NOT NULL,
    chat_id      BIGINT      NOT NULL,
    initiator_id BIGINT      NOT NULL,
    media        VARCHAR(16) NOT NULL,
    status       VARCHAR(16) NOT NULL,
    started_at   DATETIME(6) NOT NULL,
    -- Null for calls that were never answered; talk time is measured from here.
    answered_at  DATETIME(6) NULL,
    ended_at     DATETIME(6) NULL,
    end_reason   VARCHAR(64) NULL,
    PRIMARY KEY (id),
    KEY idx_calls_chat_started (chat_id, started_at),
    -- Drives the ring-timeout sweep, which scans RINGING calls by age.
    KEY idx_calls_status_started (status, started_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS call_participants (
    id        BIGINT      NOT NULL AUTO_INCREMENT,
    call_id   VARCHAR(36) NOT NULL,
    user_id   BIGINT      NOT NULL,
    state     VARCHAR(16) NOT NULL,
    joined_at DATETIME(6) NULL,
    left_at   DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_call_participants_call_user (call_id, user_id),
    -- Serves "calls this user took part in".
    KEY idx_call_participants_user (user_id),
    CONSTRAINT fk_call_participants_call
        FOREIGN KEY (call_id) REFERENCES calls (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
