package com.chitchat.gateway;

import com.chitchat.common.security.JwtSupport;
import com.chitchat.common.security.RevokedTokens;
import io.jsonwebtoken.Claims;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Optional;

/**
 * Verifies the JWT and forwards the caller's id downstream as
 * {@code X-User-Id}.
 *
 * <p>The header is stripped from every inbound request first, so a client
 * cannot spoof another user by setting it themselves. Downstream services trust
 * this header precisely because this filter is the only thing that sets it.
 *
 * <p>A valid signature is necessary but no longer sufficient. Signing is
 * offline by design, which means a token stays valid until it expires no matter
 * what happens to the account behind it — logging out, deleting the account or
 * revoking a stolen session all did nothing until now. Each token carries a
 * {@code jti}, and user-service records that id in Redis when the session ends;
 * this filter rejects anything on that list.
 */
@Component
public class JwtGatewayFilter implements GlobalFilter, Ordered {
    private static final Logger log = LoggerFactory.getLogger(JwtGatewayFilter.class);

    public static final String USER_ID_HEADER = "X-User-Id";

    /** Paths reachable without a token. */
    private static final List<String> PUBLIC_PREFIXES = List.of(
            "/api/users/login",
            "/api/users/register",
            "/api/users/otp/start",
            "/api/users/otp/verify",
            // Both authenticate on the refresh token in the body, and both have
            // to work once the access token has expired — which is exactly when
            // a client needs them.
            "/api/users/token/refresh",
            "/api/users/logout",
            // Media URLs carry their own signature and expiry, and are loaded by
            // <img>/<video>, which cannot send an Authorization header.
            "/api/media/",
            // STOMP authenticates on its own CONNECT frame, not per HTTP request.
            "/ws",
            "/actuator"
    );

    private final JwtSupport jwt;
    private final ReactiveStringRedisTemplate redis;

    public JwtGatewayFilter(JwtSupport jwt, ReactiveStringRedisTemplate redis) {
        this.jwt = jwt;
        this.redis = redis;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerWebExchange sanitized = exchange.mutate()
                .request(builder -> builder.headers(headers -> headers.remove(USER_ID_HEADER)))
                .build();

        String path = sanitized.getRequest().getURI().getPath();
        if (sanitized.getRequest().getMethod() == HttpMethod.OPTIONS || isPublic(path)) {
            return chain.filter(sanitized);
        }

        Optional<Claims> claims = JwtSupport
                .bearerToken(sanitized.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION))
                .flatMap(jwt::verify);

        if (claims.isEmpty() || claims.get().getSubject() == null) {
            return unauthorized(sanitized);
        }

        String userId = claims.get().getSubject();
        String tokenId = claims.get().getId();

        // Tokens issued before jti existed cannot be revoked individually; they
        // are still signature-valid and simply expire on their own.
        if (tokenId == null || tokenId.isBlank()) {
            return chain.filter(withUserId(sanitized, userId));
        }

        return redis.hasKey(RevokedTokens.key(tokenId))
                .defaultIfEmpty(false)
                .onErrorResume(error -> {
                    // Redis is down. Failing closed would lock every user out of
                    // the product over a cache outage; failing open narrows the
                    // exposure to tokens revoked during the outage, which live
                    // at most one access-token TTL.
                    log.warn("Revocation check unavailable; allowing request for user {}", userId, error);
                    return Mono.just(false);
                })
                .flatMap(revoked -> revoked
                        ? unauthorized(sanitized)
                        : chain.filter(withUserId(sanitized, userId)));
    }

    private static ServerWebExchange withUserId(ServerWebExchange exchange, String userId) {
        return exchange.mutate()
                .request(builder -> builder.headers(headers -> headers.set(USER_ID_HEADER, userId)))
                .build();
    }

    private static Mono<Void> unauthorized(ServerWebExchange exchange) {
        exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
        return exchange.getResponse().setComplete();
    }

    private boolean isPublic(String path) {
        return PUBLIC_PREFIXES.stream().anyMatch(path::startsWith);
    }

    @Override
    public int getOrder() {
        return -1;
    }
}
