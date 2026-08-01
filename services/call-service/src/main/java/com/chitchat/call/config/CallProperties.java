package com.chitchat.call.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties(prefix = "chitchat.call")
public class CallProperties {
    /**
     * How long an unanswered call rings before it is marked MISSED.
     * WhatsApp-style apps sit around 30-60s.
     */
    private Duration ringTimeout = Duration.ofSeconds(45);

    /**
     * Hard ceiling on a single call. Guards against a client that crashes
     * without sending {@code /end} leaving a row ACTIVE forever.
     */
    private Duration maxDuration = Duration.ofHours(4);

    /**
     * Mesh P2P means every participant holds a connection to every other, so
     * cost grows quadratically. Beyond ~4 the uplink becomes the limit and an
     * SFU is the right answer instead.
     */
    private int maxParticipants = 4;

    /** Base URL of message-service, used to write call entries into the chat. */
    private String messageServiceUrl = "http://localhost:8083";

    private final Ice ice = new Ice();

    public Duration getRingTimeout() {
        return ringTimeout;
    }

    public void setRingTimeout(Duration ringTimeout) {
        this.ringTimeout = ringTimeout;
    }

    public Duration getMaxDuration() {
        return maxDuration;
    }

    public void setMaxDuration(Duration maxDuration) {
        this.maxDuration = maxDuration;
    }

    public int getMaxParticipants() {
        return maxParticipants;
    }

    public void setMaxParticipants(int maxParticipants) {
        this.maxParticipants = maxParticipants;
    }

    public String getMessageServiceUrl() {
        return messageServiceUrl;
    }

    public void setMessageServiceUrl(String messageServiceUrl) {
        this.messageServiceUrl = messageServiceUrl;
    }

    public Ice getIce() {
        return ice;
    }

    public static class Ice {
        /** Public STUN servers, used for the common case of a direct P2P path. */
        private List<String> stunUrls = List.of("stun:stun.l.google.com:19302");

        /**
         * TURN relay URLs. Required for the roughly 10-20% of connections behind
         * symmetric NAT that cannot establish a direct path.
         */
        private List<String> turnUrls = List.of();

        /**
         * Shared secret matching coturn's {@code static-auth-secret}. Credentials
         * are derived per user and expire, so no long-lived TURN password exists.
         */
        private String turnSecret;

        /** Lifetime of an issued TURN credential. */
        private Duration credentialTtl = Duration.ofHours(12);

        public List<String> getStunUrls() {
            return stunUrls;
        }

        public void setStunUrls(List<String> stunUrls) {
            this.stunUrls = stunUrls;
        }

        public List<String> getTurnUrls() {
            return turnUrls;
        }

        public void setTurnUrls(List<String> turnUrls) {
            this.turnUrls = turnUrls;
        }

        public String getTurnSecret() {
            return turnSecret;
        }

        public void setTurnSecret(String turnSecret) {
            this.turnSecret = turnSecret;
        }

        public Duration getCredentialTtl() {
            return credentialTtl;
        }

        public void setCredentialTtl(Duration credentialTtl) {
            this.credentialTtl = credentialTtl;
        }
    }
}
