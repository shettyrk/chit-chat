package com.example.messaging.gateway;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Component
public class JwtGatewayFilter implements GlobalFilter, Ordered {
    private static final List<String> PUBLIC_PATHS = List.of(
            "/api/users/login",
            "/api/users/register",
            "/api/users/otp/start",
            "/api/users/otp/verify",
            "/api/media/",
            "/ws"
    );
    private final SecretKey key;

    public JwtGatewayFilter(@Value("${app.jwt-secret}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerWebExchange sanitized = exchange.mutate()
                .request(builder -> builder.headers(headers -> headers.remove("X-User-Id")))
                .build();
        String path = sanitized.getRequest().getURI().getPath();
        if (sanitized.getRequest().getMethod() == HttpMethod.OPTIONS
                || PUBLIC_PATHS.stream().anyMatch(path::startsWith)
                || path.startsWith("/actuator")) {
            return chain.filter(sanitized);
        }
        String authorization = sanitized.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            sanitized.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return sanitized.getResponse().setComplete();
        }
        try {
            String token = authorization.substring(7);
            String subject = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload().getSubject();
            ServerWebExchange mutated = sanitized.mutate()
                    .request(builder -> builder.headers(headers -> headers.set("X-User-Id", subject)))
                    .build();
            return chain.filter(mutated);
        } catch (Exception ex) {
            sanitized.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return sanitized.getResponse().setComplete();
        }
    }

    @Override
    public int getOrder() {
        return -1;
    }
}
