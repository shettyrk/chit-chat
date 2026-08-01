package com.chitchat.common.crypto;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

/**
 * AES-256-GCM encryption for message bodies and stored media.
 *
 * <p>This is encryption at rest: the server holds the key, so it protects
 * database and disk dumps, not the server itself. It is deliberately not
 * end-to-end encryption — see {@code docs/architecture.md}.
 *
 * <p>Ciphertext layout is {@code IV || ciphertext || GCM tag}. Text values are
 * additionally Base64-encoded and tagged with a version prefix so the format can
 * change later without a migration guess.
 */
public class PayloadCipher {
    private static final String PREFIX = "enc:v1:";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public PayloadCipher(String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalArgumentException("Encryption key must not be blank");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
            this.key = new SecretKeySpec(digest, "AES");
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to derive encryption key", ex);
        }
    }

    /** Encrypts text, returning it unchanged when blank or already encrypted. */
    public String encryptText(String value) {
        if (value == null || value.isBlank() || value.startsWith(PREFIX)) {
            return value;
        }
        return PREFIX + Base64.getEncoder().encodeToString(encryptBytes(value.getBytes(StandardCharsets.UTF_8)));
    }

    /**
     * Decrypts text produced by {@link #encryptText}. Values without the version
     * prefix are returned as-is so rows written before encryption was enabled
     * keep working.
     */
    public String decryptText(String value) {
        if (value == null || !value.startsWith(PREFIX)) {
            return value;
        }
        try {
            byte[] encrypted = Base64.getDecoder().decode(value.substring(PREFIX.length()));
            return new String(decryptBytes(encrypted), StandardCharsets.UTF_8);
        } catch (Exception ex) {
            // A wrong or rotated key must not take the whole conversation down.
            return "[Unable to decrypt message]";
        }
    }

    public byte[] encryptBytes(byte[] value) {
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(value);
            return ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
        } catch (Exception ex) {
            throw new IllegalStateException("Encryption failed", ex);
        }
    }

    public byte[] decryptBytes(byte[] value) {
        if (value == null || value.length <= IV_BYTES) {
            throw new IllegalStateException("Ciphertext is too short to contain an IV");
        }
        try {
            byte[] iv = Arrays.copyOfRange(value, 0, IV_BYTES);
            byte[] encrypted = Arrays.copyOfRange(value, IV_BYTES, value.length);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            return cipher.doFinal(encrypted);
        } catch (Exception ex) {
            throw new IllegalStateException("Decryption failed", ex);
        }
    }
}
