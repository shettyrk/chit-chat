-- 24-hour status updates ("stories").
--
-- Visibility is computed at read time from user-service's saved contacts: you
-- see someone's status only when you have each other saved. Nothing about the
-- audience is stored here, so removing a contact hides their statuses at once.
CREATE TABLE IF NOT EXISTS status_updates (
    id               VARCHAR(36)  NOT NULL,
    author_id        BIGINT       NOT NULL,
    type             VARCHAR(8)   NOT NULL,
    -- Encrypted at rest like message bodies: text, or a media caption.
    content          VARCHAR(4096) NULL,
    media_url        VARCHAR(512) NULL,
    background_color VARCHAR(9)   NULL,
    created_at       DATETIME(6)  NOT NULL,
    expires_at       DATETIME(6)  NOT NULL,
    deleted_at       DATETIME(6)  NULL,
    PRIMARY KEY (id),
    -- The feed reads "live statuses of these authors".
    KEY idx_status_updates_author_expiry (author_id, expires_at),
    -- The sweeper reads "everything already expired".
    KEY idx_status_updates_expiry (expires_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS status_views (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    status_id  VARCHAR(36) NOT NULL,
    viewer_id  BIGINT      NOT NULL,
    viewed_at  DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    -- One view per person; repeat views are ignored.
    UNIQUE KEY uk_status_views_status_viewer (status_id, viewer_id),
    KEY idx_status_views_viewer (viewer_id),
    CONSTRAINT fk_status_views_status
        FOREIGN KEY (status_id) REFERENCES status_updates (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
