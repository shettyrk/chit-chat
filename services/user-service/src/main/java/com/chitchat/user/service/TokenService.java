package com.chitchat.user.service;

import com.chitchat.common.config.ChitChatProperties;
import com.chitchat.common.security.JwtSupport;
import com.chitchat.common.security.RevokedTokens;
import com.chitchat.user.domain.RefreshTokenEntity;
import com.chitchat.user.domain.RefreshTokenRepository;
import com.chitchat.user.domain.User;
import com.chitchat.user.domain.UserRepository;
import com.chitchat.user.dto.UserDtos;
import io.jsonwebtoken.Claims;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Issues, rotates and revokes sessions.
 *
 * <p>The previous design was a single JWT with a 30-day life and no server-side
 * record of it. That made every form of session invalidation impossible —
 * logging out only cleared the client's own storage, and a leaked token stayed
 * good for a month.
 *
 * <p>Now a session is two credentials. The access token is a short-lived JWT
 * that services can still verify offline, with a {@code jti} so it can be
 * denylisted for the little time it has left. The refresh token is an opaque
 * random string that only exists as a hash in the database, is rotated on every
 * use, and can be revoked instantly.
 */
@Service
public class TokenService {
    private static final Logger log = LoggerFactory.getLogger(TokenService.class);

    /** 256 bits from a CSPRNG: not guessable, and not worth hashing slowly. */
    private static final int REFRESH_TOKEN_BYTES = 32;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final JwtSupport jwt;
    private final RefreshTokenRepository refreshTokens;
    private final UserRepository users;
    private final StringRedisTemplate redis;
    private final Duration refreshTtl;

    public TokenService(
            JwtSupport jwt,
            RefreshTokenRepository refreshTokens,
            UserRepository users,
            StringRedisTemplate redis,
            ChitChatProperties properties
    ) {
        this.jwt = jwt;
        this.refreshTokens = refreshTokens;
        this.users = users;
        this.redis = redis;
        this.refreshTtl = properties.getJwt().getRefreshTtl();
    }

    /** Starts a new session. Called after a successful login or OTP verification. */
    @Transactional
    public UserDtos.SessionView startSession(User user) {
        return mintPair(user, UUID.randomUUID().toString());
    }

    /**
     * Exchanges a refresh token for a fresh pair, invalidating the one used.
     *
     * <p>Rotation is what limits the damage from a stolen refresh token: the
     * thief and the real client cannot both keep using the chain, and whichever
     * one presents the superseded token triggers {@link #handleReuse}.
     */
    @Transactional
    public UserDtos.SessionView refresh(String refreshToken) {
        String presented = trimToNull(refreshToken);
        if (presented == null) {
            throw unauthorized();
        }

        RefreshTokenEntity stored = refreshTokens.findByTokenHash(hash(presented))
                .orElseThrow(TokenService::unauthorized);

        Instant now = Instant.now();
        if (stored.isRevoked()) {
            handleReuse(stored, now);
            throw unauthorized();
        }
        if (stored.isExpired(now)) {
            throw unauthorized();
        }

        User user = users.findById(stored.getUserId())
                .filter(candidate -> !candidate.isDeleted())
                .orElseThrow(TokenService::unauthorized);

        // Retire the presented token before minting its replacement, so the two
        // are never usable at the same time.
        stored.revoke();
        refreshTokens.save(stored);

        return mintPair(user, stored.getFamilyId());
    }

    /**
     * Ends one session: the refresh token is revoked and the access token is
     * denylisted for whatever remains of its life.
     */
    @Transactional
    public void logout(String accessToken, String refreshToken) {
        String presented = trimToNull(refreshToken);
        if (presented != null) {
            refreshTokens.findByTokenHash(hash(presented)).ifPresent(stored -> {
                stored.revoke();
                refreshTokens.save(stored);
            });
        }
        denylist(accessToken);
    }

    /**
     * Ends every session a user has. Used by account deletion, where leaving
     * live tokens behind would let a deleted account keep making requests.
     */
    @Transactional
    public void revokeAllSessions(Long userId, String currentAccessToken) {
        int revoked = refreshTokens.revokeAllForUser(userId, Instant.now());
        denylist(currentAccessToken);
        log.info("Revoked {} refresh tokens for user {}", revoked, userId);
    }

    /**
     * Records an access token's {@code jti} as revoked until it would have
     * expired anyway.
     *
     * <p>Only the caller's own token can be denylisted this way — the others
     * are not known to the server, which is the price of offline verification
     * and the reason the access TTL is short.
     */
    private void denylist(String accessToken) {
        String token = trimToNull(accessToken);
        if (token == null) {
            return;
        }
        Optional<Claims> claims = jwt.verify(token);
        if (claims.isEmpty()) {
            return;
        }
        String tokenId = claims.get().getId();
        if (tokenId == null || tokenId.isBlank()) {
            // Issued before tokens carried a jti; nothing to key a denial on.
            return;
        }
        Date expiration = claims.get().getExpiration();
        Duration remaining = expiration == null
                ? jwt.tokenTtl()
                : Duration.between(Instant.now(), expiration.toInstant());
        if (remaining.isNegative() || remaining.isZero()) {
            return;
        }
        try {
            redis.opsForValue().set(RevokedTokens.key(tokenId), "1", remaining);
        } catch (Exception ex) {
            // The refresh token is already revoked, so the session cannot be
            // renewed; the access token just outlives the logout by its TTL.
            log.warn("Could not denylist access token {}; it expires in {}", tokenId, remaining, ex);
        }
    }

    /**
     * A superseded token was presented again. Either it leaked, or a client
     * retried a rotation whose response it never received — indistinguishable
     * from here, so the whole family goes.
     */
    private void handleReuse(RefreshTokenEntity stored, Instant now) {
        int revoked = refreshTokens.revokeFamily(stored.getFamilyId(), now);
        log.warn(
                "Refresh token reuse detected for user {}; revoked {} tokens in family {}",
                stored.getUserId(), revoked, stored.getFamilyId()
        );
    }

    private UserDtos.SessionView mintPair(User user, String familyId) {
        String accessToken = jwt.issue(user.getId(), Map.of("phone", user.getPhone()));

        String refreshToken = randomToken();
        refreshTokens.save(new RefreshTokenEntity(
                hash(refreshToken),
                user.getId(),
                familyId,
                Instant.now().plus(refreshTtl)
        ));

        return new UserDtos.SessionView(
                accessToken,
                refreshToken,
                jwt.tokenTtl().toSeconds(),
                UserDtos.UserView.from(user)
        );
    }

    /** Drops refresh tokens that can no longer be presented successfully. */
    @Scheduled(
            initialDelayString = "${chitchat.jwt.refresh-cleanup-interval:PT1H}",
            fixedDelayString = "${chitchat.jwt.refresh-cleanup-interval:PT1H}"
    )
    @Transactional
    public void purgeExpired() {
        try {
            int removed = refreshTokens.deleteExpiredBefore(Instant.now());
            if (removed > 0) {
                log.debug("Purged {} expired refresh tokens", removed);
            }
        } catch (Exception ex) {
            log.warn("Refresh token purge failed; will retry", ex);
        }
    }

    private static String randomToken() {
        byte[] bytes = new byte[REFRESH_TOKEN_BYTES];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to hash refresh token", ex);
        }
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** Deliberately identical for every failure, so it leaks nothing about why. */
    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired refresh token");
    }
}
