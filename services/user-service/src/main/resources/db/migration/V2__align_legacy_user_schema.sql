-- Upgrades a legacy `ddl-auto=update` schema to match the entities.
-- See the equivalent migration in chat-service for why this is needed.
--
-- The legacy columns were all VARCHAR(255); the entities declare narrower,
-- meaningful widths. Narrowing is safe here because the application has always
-- enforced shorter values (phones are E.164, names are bounded by the UI).

ALTER TABLE users
    MODIFY COLUMN name VARCHAR(120) NULL,
    MODIFY COLUMN phone VARCHAR(32) NOT NULL,
    MODIFY COLUMN password_hash VARCHAR(100) NULL,
    MODIFY COLUMN status VARCHAR(16) NULL,
    MODIFY COLUMN avatar_url VARCHAR(512) NULL,
    MODIFY COLUMN about VARCHAR(200) NULL,
    MODIFY COLUMN created_at DATETIME(6) NOT NULL;

ALTER TABLE user_saved_contacts
    MODIFY COLUMN phone VARCHAR(32) NULL;

ALTER TABLE user_reports
    MODIFY COLUMN reporter_id BIGINT NOT NULL,
    MODIFY COLUMN reported_user_id BIGINT NOT NULL,
    MODIFY COLUMN created_at DATETIME(6) NOT NULL;

-- message-service and call-service look up blocks by the blocked user as well
-- as by owner.
SET @needs_blocked_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_blocked_users'
      AND INDEX_NAME = 'idx_user_blocked_users_blocked'
);
SET @statement := IF(@needs_blocked_index,
    'CREATE INDEX idx_user_blocked_users_blocked ON user_blocked_users (blocked_user_id)',
    'DO 0');
PREPARE add_blocked_index FROM @statement;
EXECUTE add_blocked_index;
DEALLOCATE PREPARE add_blocked_index;

SET @needs_report_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_reports'
      AND INDEX_NAME = 'idx_user_reports_reported'
);
SET @statement := IF(@needs_report_index,
    'CREATE INDEX idx_user_reports_reported ON user_reports (reported_user_id, created_at)',
    'DO 0');
PREPARE add_report_index FROM @statement;
EXECUTE add_report_index;
DEALLOCATE PREPARE add_report_index;
