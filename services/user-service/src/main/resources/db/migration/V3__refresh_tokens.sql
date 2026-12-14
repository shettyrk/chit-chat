-- Refresh tokens, so an access token can be short-lived enough for revocation
-- to mean something.
--
-- Previously a single JWT was issued with a 30-day life and no server-side
-- record, which made "log out", "delete my account" and "revoke this session"
-- unimplementable: nothing the server could do would stop that token working
-- until it expired a month later.

CREATE TABLE IF NOT EXISTS user_refresh_tokens (
    id         BIGINT      NOT NULL AUTO_INCREMENT,
    -- SHA-256 of the token, hex. The token itself is 256 bits from a CSPRNG, so
    -- a plain digest is enough — there is no low-entropy guess to slow down,
    -- and a database dump still yields nothing usable.
    -- VARCHAR rather than CHAR so it matches what Hibernate maps String to;
    -- `ddl-auto: validate` rejects the mismatch at startup.
    token_hash VARCHAR(64) NOT NULL,
    user_id    BIGINT      NOT NULL,
    -- Every token minted by rotating an earlier one keeps its family id, so a
    -- replayed token can revoke the whole descendant chain at once.
    family_id  VARCHAR(36) NOT NULL,
    issued_at  DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    -- Set when the token is rotated away, logged out, or killed by reuse
    -- detection. A revoked row is kept until it expires: it is what lets a
    -- replay be recognised rather than looking like an unknown token.
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_refresh_tokens_hash (token_hash),
    KEY idx_user_refresh_tokens_user (user_id, revoked_at),
    KEY idx_user_refresh_tokens_family (family_id, revoked_at),
    -- Serves the expiry sweep.
    KEY idx_user_refresh_tokens_expiry (expires_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
