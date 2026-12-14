package com.chitchat.common.security;

/**
 * Redis key layout for the access-token denylist.
 *
 * <p>user-service writes these keys; api-gateway reads them. Neither shares
 * code with the other beyond this class, so the format lives here rather than
 * being spelled out at both ends and drifting.
 *
 * <p>Entries are always written with a TTL equal to the token's remaining life.
 * The denylist therefore stays proportional to tokens revoked <em>early</em>
 * rather than to tokens ever issued, and cannot grow without bound.
 */
public final class RevokedTokens {
    private static final String PREFIX = "revoked-token:";

    private RevokedTokens() {
    }

    /** Key for a token's {@code jti}. */
    public static String key(String tokenId) {
        return PREFIX + tokenId;
    }
}
