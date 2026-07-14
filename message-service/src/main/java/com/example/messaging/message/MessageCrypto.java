package com.example.messaging.message;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

@Component
public class MessageCrypto {
    private static final String PREFIX = "enc:v1:";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public MessageCrypto(@Value("${app.encryption-key}") String secret) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
        this.key = new SecretKeySpec(digest, "AES");
    }

    public String encryptText(String value) {
        if (value == null || value.isBlank() || value.startsWith(PREFIX)) return value;
        return PREFIX + Base64.getEncoder().encodeToString(encryptBytes(value.getBytes(StandardCharsets.UTF_8)));
    }

    public String decryptText(String value) {
        if (value == null || !value.startsWith(PREFIX)) return value;
        try {
            byte[] encrypted = Base64.getDecoder().decode(value.substring(PREFIX.length()));
            return new String(decryptBytes(encrypted), StandardCharsets.UTF_8);
        } catch (Exception ex) {
            return "[Unable to decrypt message]";
        }
    }

    public byte[] encryptBytes(byte[] value) {
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(value);
            return ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
        } catch (Exception ex) {
            throw new IllegalStateException("Encryption failed", ex);
        }
    }

    public byte[] decryptBytes(byte[] value) {
        try {
            byte[] iv = Arrays.copyOfRange(value, 0, IV_BYTES);
            byte[] encrypted = Arrays.copyOfRange(value, IV_BYTES, value.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            return cipher.doFinal(encrypted);
        } catch (Exception ex) {
            throw new IllegalStateException("Decryption failed", ex);
        }
    }
}
