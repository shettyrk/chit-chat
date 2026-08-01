-- Upgrades a database whose schema was created by the old `ddl-auto=update`
-- setting to match the entities exactly.
--
-- V1 uses CREATE TABLE IF NOT EXISTS, so on an existing installation it is a
-- no-op and the pre-Flyway shape survives. This migration reconciles the
-- difference. On a fresh database created by V1 every statement here is
-- already satisfied and does nothing.

-- MODIFY is naturally idempotent: setting a column to the type it already has
-- is valid and changes nothing.
ALTER TABLE chats
    MODIFY COLUMN type VARCHAR(16) NOT NULL,
    MODIFY COLUMN name VARCHAR(120) NULL,
    MODIFY COLUMN created_at DATETIME(6) NOT NULL;

-- ADD COLUMN is not idempotent in MySQL (no IF NOT EXISTS), so it is guarded.
SET @needs_avatar := (
    SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chats' AND COLUMN_NAME = 'avatar_url'
);
SET @statement := IF(@needs_avatar,
    'ALTER TABLE chats ADD COLUMN avatar_url VARCHAR(512) NULL',
    'DO 0');
PREPARE apply_avatar FROM @statement;
EXECUTE apply_avatar;
DEALLOCATE PREPARE apply_avatar;

-- "Which chats is this user in" backs the chat list and every membership check.
SET @needs_member_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_members'
      AND INDEX_NAME = 'idx_chat_members_user'
);
SET @statement := IF(@needs_member_index,
    'CREATE INDEX idx_chat_members_user ON chat_members (user_id)',
    'DO 0');
PREPARE apply_member_index FROM @statement;
EXECUTE apply_member_index;
DEALLOCATE PREPARE apply_member_index;
