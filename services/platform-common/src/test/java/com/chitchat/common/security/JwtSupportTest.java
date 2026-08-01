package com.chitchat.common.security;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtSupportTest {
    private static final String SECRET = "a-test-secret-that-is-at-least-32-bytes";

    private final JwtSupport jwt = new JwtSupport(SECRET, Duration.ofHours(1));

    @Test
    void issuesATokenWhoseSubjectIsTheUserId() {
        String token = jwt.issue(42L, Map.of("phone", "+919876543210"));

        assertThat(jwt.subject(token)).contains("42");
        assertThat(jwt.parse(token).get("phone", String.class)).isEqualTo("+919876543210");
    }

    @Test
    void rejectsATokenSignedWithADifferentSecret() {
        JwtSupport other = new JwtSupport("a-completely-different-secret-32-bytes", Duration.ofHours(1));
        String foreignToken = other.issue(1L, Map.of());

        // Empty rather than throwing: callers treat this as "not authenticated".
        assertThat(jwt.subject(foreignToken)).isEmpty();
    }

    @Test
    void rejectsAnExpiredToken() {
        JwtSupport shortLived = new JwtSupport(SECRET, Duration.ofSeconds(-1));
        assertThat(jwt.subject(shortLived.issue(1L, Map.of()))).isEmpty();
    }

    @Test
    void rejectsGarbage() {
        assertThat(jwt.subject("not-a-jwt")).isEmpty();
    }

    @Test
    void refusesASecretShorterThanTheHmacBlockSize() {
        assertThatThrownBy(() -> new JwtSupport("too-short", Duration.ofHours(1)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32 bytes");
    }

    @Test
    void extractsBearerTokens() {
        assertThat(JwtSupport.bearerToken("Bearer abc123")).contains("abc123");
        assertThat(JwtSupport.bearerToken("bearer abc123")).isEmpty();
        assertThat(JwtSupport.bearerToken("Basic abc123")).isEmpty();
        assertThat(JwtSupport.bearerToken("Bearer ")).isEmpty();
        assertThat(JwtSupport.bearerToken(null)).isEmpty();
    }
}
