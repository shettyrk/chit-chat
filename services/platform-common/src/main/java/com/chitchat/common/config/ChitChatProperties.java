package com.chitchat.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

/**
 * Configuration shared by every service, bound from the {@code chitchat.*} prefix.
 *
 * <p>Replaces the loose {@code app.jwt-secret} / {@code app.nats-url} /
 * {@code app.encryption-key} keys that each service declared independently.
 */
@ConfigurationProperties(prefix = "chitchat")
public class ChitChatProperties {
    private final Jwt jwt = new Jwt();
    private final Nats nats = new Nats();
    private final Crypto crypto = new Crypto();
    private final WebSocket websocket = new WebSocket();

    public Jwt getJwt() {
        return jwt;
    }

    public Nats getNats() {
        return nats;
    }

    public Crypto getCrypto() {
        return crypto;
    }

    public WebSocket getWebsocket() {
        return websocket;
    }

    public static class Jwt {
        /** HMAC signing secret. Must be at least 32 bytes. */
        private String secret;

        /**
         * How long an issued access token stays valid.
         *
         * <p>Short on purpose. Access tokens are verified offline, so the only
         * bound on a leaked or logged-out token is this value plus whatever the
         * denylist catches. Clients renew with their refresh token; they do not
         * see an expiry.
         */
        private Duration ttl = Duration.ofMinutes(15);

        /** How long a refresh token stays valid, absent rotation or revocation. */
        private Duration refreshTtl = Duration.ofDays(30);

        public String getSecret() {
            return secret;
        }

        public void setSecret(String secret) {
            this.secret = secret;
        }

        public Duration getTtl() {
            return ttl;
        }

        public void setTtl(Duration ttl) {
            this.ttl = ttl;
        }

        public Duration getRefreshTtl() {
            return refreshTtl;
        }

        public void setRefreshTtl(Duration refreshTtl) {
            this.refreshTtl = refreshTtl;
        }
    }

    public static class Nats {
        /** NATS server URL, e.g. nats://nats:4222. */
        private String url = "nats://localhost:4222";
        /** How long to wait for the initial connection before failing startup. */
        private Duration connectionTimeout = Duration.ofSeconds(5);
        /** Delay between reconnect attempts after the connection drops. */
        private Duration reconnectWait = Duration.ofSeconds(2);
        /** Reconnect attempts before giving up. -1 means retry forever. */
        private int maxReconnects = -1;

        private final JetStream jetstream = new JetStream();

        public JetStream getJetstream() {
            return jetstream;
        }

        public String getUrl() {
            return url;
        }

        public void setUrl(String url) {
            this.url = url;
        }

        public Duration getConnectionTimeout() {
            return connectionTimeout;
        }

        public void setConnectionTimeout(Duration connectionTimeout) {
            this.connectionTimeout = connectionTimeout;
        }

        public Duration getReconnectWait() {
            return reconnectWait;
        }

        public void setReconnectWait(Duration reconnectWait) {
            this.reconnectWait = reconnectWait;
        }

        public int getMaxReconnects() {
            return maxReconnects;
        }

        public void setMaxReconnects(int maxReconnects) {
            this.maxReconnects = maxReconnects;
        }
    }

    /**
     * Durable event delivery. Only the subjects in {@code EventStreams} are
     * persisted; the rest of the platform stays on core NATS deliberately.
     */
    public static class JetStream {
        /**
         * Turning this off reverts message and call-invite events to
         * fire-and-forget, which means a notification-service restart silently
         * drops the pushes it missed.
         */
        private boolean enabled = true;

        /** How long an unconsumed event stays in the stream before ageing out. */
        private Duration retention = Duration.ofDays(3);

        /**
         * Window in which a repeated {@code Nats-Msg-Id} is treated as a
         * duplicate. Must comfortably exceed the outbox retry interval.
         */
        private Duration duplicateWindow = Duration.ofMinutes(5);

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public Duration getRetention() {
            return retention;
        }

        public void setRetention(Duration retention) {
            this.retention = retention;
        }

        public Duration getDuplicateWindow() {
            return duplicateWindow;
        }

        public void setDuplicateWindow(Duration duplicateWindow) {
            this.duplicateWindow = duplicateWindow;
        }
    }

    public static class Crypto {
        /** Key material for at-rest encryption of message bodies and media. */
        private String key;

        public String getKey() {
            return key;
        }

        public void setKey(String key) {
            this.key = key;
        }
    }

    public static class WebSocket {
        /** Origin patterns permitted to open a STOMP connection. */
        private List<String> allowedOriginPatterns = List.of("http://localhost:*");

        public List<String> getAllowedOriginPatterns() {
            return allowedOriginPatterns;
        }

        public void setAllowedOriginPatterns(List<String> allowedOriginPatterns) {
            this.allowedOriginPatterns = allowedOriginPatterns;
        }
    }
}
