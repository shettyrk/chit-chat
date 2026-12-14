-- Transactional outbox, plus idempotency for message sends.
--
-- Both fix the same class of bug: the send path used to do database work and
-- NATS publishing as if they were one atomic operation when they are not.

-- Events are written here inside the same transaction as the message row, and
-- relayed to NATS only after that transaction commits. A crash between the two
-- leaves a pending row that the relay picks up on restart, so an event is never
-- lost and never published for a transaction that rolled back.
CREATE TABLE IF NOT EXISTS message_outbox (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    subject      VARCHAR(255) NOT NULL,
    -- The exact JSON bytes to publish. Stored rather than rebuilt from the
    -- message row so a later change to the wire shape cannot rewrite the
    -- payload of an event that was already queued.
    -- LONGBLOB, not MEDIUMBLOB: it is what Hibernate maps a @Lob byte[] to on
    -- MySQL, and `ddl-auto: validate` rejects the mismatch at startup.
    payload      LONGBLOB     NOT NULL,
    created_at   DATETIME(6)  NOT NULL,
    published_at DATETIME(6)  NULL,
    attempts     INT          NOT NULL DEFAULT 0,
    last_error   VARCHAR(500) NULL,
    PRIMARY KEY (id),
    -- The relay's only query: pending rows, oldest first. published_at leads so
    -- the already-published majority never has to be examined.
    KEY idx_message_outbox_pending (published_at, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- Idempotent sends. The client already generates this id for optimistic UI and
-- sends it with every message; it was accepted, echoed back and then ignored,
-- so a retried POST (flaky network, app resumed mid-request) created a second
-- copy of the message.
SET @needs_client_message_id := (
    SELECT COUNT(*) = 0 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'client_message_id'
);
SET @statement := IF(@needs_client_message_id,
    'ALTER TABLE messages ADD COLUMN client_message_id VARCHAR(64) NULL',
    'DO 0');
PREPARE add_client_message_id FROM @statement;
EXECUTE add_client_message_id;
DEALLOCATE PREPARE add_client_message_id;

-- Scoped to the sender so two users cannot collide on the same client id.
-- MySQL permits repeated NULLs in a unique index, which is what lets the
-- column stay optional.
SET @needs_client_id_unique := (
    SELECT COUNT(*) = 0 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages'
      AND INDEX_NAME = 'uk_messages_sender_client_id'
);
SET @statement := IF(@needs_client_id_unique,
    'CREATE UNIQUE INDEX uk_messages_sender_client_id ON messages (sender_id, client_message_id)',
    'DO 0');
PREPARE add_client_id_unique FROM @statement;
EXECUTE add_client_id_unique;
DEALLOCATE PREPARE add_client_id_unique;
