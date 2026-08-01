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
        /** How long an issued access token stays valid. */
        private Duration ttl = Duration.ofDays(30);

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
