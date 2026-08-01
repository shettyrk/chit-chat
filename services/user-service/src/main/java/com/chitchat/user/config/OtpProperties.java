package com.chitchat.user.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "chitchat.otp")
public class OtpProperties {
    /** How long a challenge stays valid. */
    private Duration ttl = Duration.ofMinutes(5);

    /** Minimum wait between requesting codes for the same number. */
    private Duration resendCooldown = Duration.ofSeconds(30);

    /** Verification attempts allowed before the challenge is discarded. */
    private int maxAttempts = 5;

    /**
     * Returns the code in the API response. Development only — this bypasses
     * SMS entirely and must stay false in production.
     */
    private boolean returnCode = false;

    public Duration getTtl() {
        return ttl;
    }

    public void setTtl(Duration ttl) {
        this.ttl = ttl;
    }

    public Duration getResendCooldown() {
        return resendCooldown;
    }

    public void setResendCooldown(Duration resendCooldown) {
        this.resendCooldown = resendCooldown;
    }

    public int getMaxAttempts() {
        return maxAttempts;
    }

    public void setMaxAttempts(int maxAttempts) {
        this.maxAttempts = maxAttempts;
    }

    public boolean isReturnCode() {
        return returnCode;
    }

    public void setReturnCode(boolean returnCode) {
        this.returnCode = returnCode;
    }
}
