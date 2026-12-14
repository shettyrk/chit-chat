package com.chitchat.common.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * HMAC-SHA JWT issuing and verification.
 *
 * <p>Previously each of api-gateway, user-service and message-service built its
 * own key and parser inline; centralising it keeps the signing algorithm and
 * claim names consistent across services.
 */
public class JwtSupport {
    private final SecretKey key;
    private final Duration tokenTtl;

    public JwtSupport(String secret, Duration tokenTtl) {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("JWT secret must be at least 32 bytes");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.tokenTtl = tokenTtl;
    }

    /** Issues a token whose subject is the user id, with a generated {@code jti}. */
    public String issue(Object userId, Map<String, Object> extraClaims) {
        return issue(userId, extraClaims, UUID.randomUUID().toString());
    }

    /**
     * Issues a token carrying a caller-chosen {@code jti}.
     *
     * <p>A signed JWT cannot be withdrawn once handed out, so the id is what
     * makes revocation possible at all: logout and account deletion record it
     * in a denylist that the gateway consults, and it expires from that
     * denylist when the token would have expired anyway.
     */
    public String issue(Object userId, Map<String, Object> extraClaims, String tokenId) {
        Instant now = Instant.now();
        return Jwts.builder()
                .id(tokenId)
                .subject(String.valueOf(userId))
                .claims(extraClaims == null ? Map.of() : extraClaims)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(tokenTtl)))
                .signWith(key)
                .compact();
    }

    /** Parses and verifies a token, throwing when the signature or expiry fails. */
    public Claims parse(String token) {
        return Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
    }

    /** Verified claims, or empty when the signature or expiry does not hold. */
    public Optional<Claims> verify(String token) {
        try {
            return Optional.of(parse(token));
        } catch (Exception ex) {
            return Optional.empty();
        }
    }

    /** Returns the subject (user id) when the token is valid, otherwise empty. */
    public Optional<String> subject(String token) {
        return verify(token).map(Claims::getSubject);
    }

    /** Extracts a bearer token from an {@code Authorization} header value. */
    public static Optional<String> bearerToken(String authorizationHeader) {
        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")) {
            return Optional.empty();
        }
        String token = authorizationHeader.substring(7).trim();
        return token.isEmpty() ? Optional.empty() : Optional.of(token);
    }

    public Duration tokenTtl() {
        return tokenTtl;
    }
}
