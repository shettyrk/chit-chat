package com.chitchat.gateway;

import com.chitchat.common.security.JwtSupport;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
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
 */
@Component
public class JwtGatewayFilter implements GlobalFilter, Ordered {
    public static final String USER_ID_HEADER = "X-User-Id";

    /** Paths reachable without a token. */
    private static final List<String> PUBLIC_PREFIXES = List.of(
            "/api/users/login",
            "/api/users/register",
            "/api/users/otp/start",
            "/api/users/otp/verify",
            // Media URLs embed a UUID and are loaded by <img>/<video>, which
            // cannot send an Authorization header.
            "/api/media/",
            // STOMP authenticates on its own CONNECT frame, not per HTTP request.
            "/ws",
            "/actuator"
    );

    private final JwtSupport jwt;

    public JwtGatewayFilter(JwtSupport jwt) {
        this.jwt = jwt;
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

        Optional<String> userId = JwtSupport
                .bearerToken(sanitized.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION))
                .flatMap(jwt::subject);

        if (userId.isEmpty()) {
            sanitized.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return sanitized.getResponse().setComplete();
        }

        ServerWebExchange authenticated = sanitized.mutate()
                .request(builder -> builder.headers(headers -> headers.set(USER_ID_HEADER, userId.get())))
                .build();
        return chain.filter(authenticated);
    }

    private boolean isPublic(String path) {
        return PUBLIC_PREFIXES.stream().anyMatch(path::startsWith);
    }

    @Override
    public int getOrder() {
        return -1;
    }
}
