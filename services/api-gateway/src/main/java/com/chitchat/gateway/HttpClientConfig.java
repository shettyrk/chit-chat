package com.chitchat.gateway;

import org.springframework.cloud.gateway.config.HttpClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/**
 * Bounds how long the gateway caches DNS results for downstream services.
 *
 * <p>Reactor Netty's resolver caches a successful lookup for a long time by
 * default. Container IPs change on every redeploy, so after rolling one service
 * the gateway would keep dialling the old address — and that address is often
 * now a <em>different</em> service, producing connection-refused errors that
 * only a gateway restart clears.
 *
 * <p>A short TTL costs one extra lookup against Docker's embedded DNS and makes
 * redeploys self-healing.
 */
@Configuration
public class HttpClientConfig {
    private static final Duration DNS_TTL = Duration.ofSeconds(30);
    /** Negative results expire faster so a service coming up is picked up quickly. */
    private static final Duration DNS_NEGATIVE_TTL = Duration.ofSeconds(5);

    @Bean
    public HttpClientCustomizer dnsCacheCustomizer() {
        return httpClient -> httpClient.resolver(spec -> spec
                .cacheMaxTimeToLive(DNS_TTL)
                .cacheMinTimeToLive(Duration.ZERO)
                .cacheNegativeTimeToLive(DNS_NEGATIVE_TTL));
    }
}
