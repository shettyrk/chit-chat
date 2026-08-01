-- Upgrades a legacy `ddl-auto=update` schema to match the entities.
-- See the equivalent migration in chat-service for why this is needed.

-- The column was called `timestamp` before it became `created_at`.
-- CHANGE preserves the data; the guard makes it safe to re-run.
SET @has_legacy_timestamp := (
    SELECT COUNT(*) > 0 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'timestamp'
);
SET @statement := IF(@has_legacy_timestamp,
    'ALTER TABLE messages CHANGE COLUMN `timestamp` created_at DATETIME(6) NOT NULL',
    'DO 0');
PREPARE rename_timestamp FROM @statement;
EXECUTE rename_timestamp;
DEALLOCATE PREPARE rename_timestamp;

-- Soft delete: added so a deleted message keeps its row and replies pointing at
-- it stay resolvable.
SET @needs_deleted_at := (
    SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'deleted_at'
);
SET @statement := IF(@needs_deleted_at,
    'ALTER TABLE messages ADD COLUMN deleted_at DATETIME(6) NULL',
    'DO 0');
PREPARE add_deleted_at FROM @statement;
EXECUTE add_deleted_at;
DEALLOCATE PREPARE add_deleted_at;

-- The legacy `type` was a MySQL ENUM holding only TEXT, IMAGE and FILE.
-- VARCHAR means adding VIDEO, AUDIO and CALL needs no further schema change.
ALTER TABLE messages
    MODIFY COLUMN id VARCHAR(36) NOT NULL,
    MODIFY COLUMN chat_id BIGINT NOT NULL,
    MODIFY COLUMN sender_id BIGINT NOT NULL,
    MODIFY COLUMN type VARCHAR(16) NOT NULL,
    MODIFY COLUMN media_url VARCHAR(512) NULL,
    MODIFY COLUMN reply_to_message_id VARCHAR(36) NULL,
    MODIFY COLUMN reply_preview VARCHAR(512) NULL,
    MODIFY COLUMN created_at DATETIME(6) NOT NULL;

ALTER TABLE message_status
    MODIFY COLUMN message_id VARCHAR(36) NOT NULL,
    MODIFY COLUMN user_id BIGINT NOT NULL,
    MODIFY COLUMN status VARCHAR(16) NOT NULL,
    MODIFY COLUMN updated_at DATETIME(6) NOT NULL;

-- History is always read newest-first within one chat; without this index that
-- is a full scan of the table.
SET @needs_chat_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages'
      AND INDEX_NAME = 'idx_messages_chat_created'
);
SET @statement := IF(@needs_chat_index,
    'CREATE INDEX idx_messages_chat_created ON messages (chat_id, created_at)',
    'DO 0');
PREPARE add_chat_index FROM @statement;
EXECUTE add_chat_index;
DEALLOCATE PREPARE add_chat_index;

SET @needs_sender_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages'
      AND INDEX_NAME = 'idx_messages_sender'
);
SET @statement := IF(@needs_sender_index,
    'CREATE INDEX idx_messages_sender ON messages (sender_id)',
    'DO 0');
PREPARE add_sender_index FROM @statement;
EXECUTE add_sender_index;
DEALLOCATE PREPARE add_sender_index;

-- Deduplicate before adding the unique key, or it cannot be created. The old
-- schema allowed two rows for the same (message, user); keep the newest.
DELETE older FROM message_status older
    JOIN message_status newer
      ON older.message_id = newer.message_id
     AND older.user_id = newer.user_id
     AND older.id < newer.id;

SET @needs_status_unique := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_status'
      AND INDEX_NAME = 'uk_message_status_message_user'
);
SET @statement := IF(@needs_status_unique,
    'CREATE UNIQUE INDEX uk_message_status_message_user ON message_status (message_id, user_id)',
    'DO 0');
PREPARE add_status_unique FROM @statement;
EXECUTE add_status_unique;
DEALLOCATE PREPARE add_status_unique;

SET @needs_status_index := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_status'
      AND INDEX_NAME = 'idx_message_status_user'
);
SET @statement := IF(@needs_status_index,
    'CREATE INDEX idx_message_status_user ON message_status (user_id, status)',
    'DO 0');
PREPARE add_status_index FROM @statement;
EXECUTE add_status_index;
DEALLOCATE PREPARE add_status_index;
