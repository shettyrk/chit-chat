package com.chitchat.user.service;

import com.chitchat.user.config.OtpProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Duration;

/**
 * Phone OTP challenge and verification, backed by Redis.
 *
 * <p>Codes are stored hashed so a Redis dump does not expose live challenges.
 * Rate limiting is enforced on both issue (cooldown) and verify (attempts).
 */
@Service
public class OtpService {
    private static final Logger log = LoggerFactory.getLogger(OtpService.class);
    private static final int CODE_BOUND = 1_000_000;

    private final StringRedisTemplate redis;
    private final PasswordEncoder passwordEncoder;
    private final OtpProperties properties;
    private final SecureRandom secureRandom = new SecureRandom();

    public OtpService(StringRedisTemplate redis, PasswordEncoder passwordEncoder, OtpProperties properties) {
        this.redis = redis;
        this.passwordEncoder = passwordEncoder;
        this.properties = properties;
    }

    public Result start(String phone) {
        Boolean allowed = redis.opsForValue()
                .setIfAbsent(cooldownKey(phone), "1", properties.getResendCooldown());
        if (Boolean.FALSE.equals(allowed)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait before requesting another code");
        }

        String code = "%06d".formatted(secureRandom.nextInt(CODE_BOUND));
        redis.opsForValue().set(codeKey(phone), passwordEncoder.encode(code), properties.getTtl());
        redis.delete(attemptsKey(phone));

        if (properties.isReturnCode()) {
            log.info("Development OTP for {} is {}", phone, code);
        } else {
            log.info("OTP challenge created for {}", phone);
            // TODO: hand off to an SMS provider here. See docs/deployment.md.
        }
        return new Result((int) properties.getTtl().toSeconds(), properties.isReturnCode() ? code : null);
    }

    public void verify(String phone, String code) {
        if (code == null || !code.matches("^\\d{4,8}$")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid OTP");
        }

        String hash = redis.opsForValue().get(codeKey(phone));
        if (hash == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "OTP expired or invalid");
        }

        Long attempts = redis.opsForValue().increment(attemptsKey(phone));
        if (attempts != null && attempts == 1) {
            redis.expire(attemptsKey(phone), properties.getTtl());
        }
        if (attempts != null && attempts > properties.getMaxAttempts()) {
            clear(phone);
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many OTP attempts");
        }

        if (!passwordEncoder.matches(code, hash)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid OTP");
        }

        clear(phone);
    }

    private void clear(String phone) {
        redis.delete(codeKey(phone));
        redis.delete(attemptsKey(phone));
        redis.delete(cooldownKey(phone));
    }

    private String codeKey(String phone) {
        return "otp:code:" + phone;
    }

    private String attemptsKey(String phone) {
        return "otp:attempts:" + phone;
    }

    private String cooldownKey(String phone) {
        return "otp:cooldown:" + phone;
    }

    /** {@code devCode} is non-null only in development. */
    public record Result(int expiresInSeconds, String devCode) {
    }
}
