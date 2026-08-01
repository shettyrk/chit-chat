package com.chitchat.common.crypto;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PayloadCipherTest {
    private final PayloadCipher cipher = new PayloadCipher("a-test-key-that-is-long-enough-32");

    @Test
    void roundTripsText() {
        String plaintext = "Hello 👋 this has unicode and punctuation!";
        String encrypted = cipher.encryptText(plaintext);

        assertThat(encrypted).startsWith("enc:v1:").isNotEqualTo(plaintext);
        assertThat(cipher.decryptText(encrypted)).isEqualTo(plaintext);
    }

    @Test
    void producesDifferentCiphertextForTheSameInput() {
        // A fresh IV per encryption; identical messages must not look identical
        // in the database.
        assertThat(cipher.encryptText("same")).isNotEqualTo(cipher.encryptText("same"));
    }

    @Test
    void leavesBlankAndNullValuesAlone() {
        assertThat(cipher.encryptText(null)).isNull();
        assertThat(cipher.encryptText("")).isEmpty();
        assertThat(cipher.encryptText("   ")).isEqualTo("   ");
    }

    @Test
    void isIdempotentOnAlreadyEncryptedValues() {
        String encrypted = cipher.encryptText("payload");
        assertThat(cipher.encryptText(encrypted)).isEqualTo(encrypted);
    }

    @Test
    void passesThroughValuesWrittenBeforeEncryptionWasEnabled() {
        // Legacy rows have no version prefix and must remain readable.
        assertThat(cipher.decryptText("plain legacy row")).isEqualTo("plain legacy row");
    }

    @Test
    void reportsRatherThanThrowsWhenTheKeyDoesNotMatch() {
        String encrypted = cipher.encryptText("secret");
        PayloadCipher otherKey = new PayloadCipher("a-different-key-also-long-enough1");

        // One undecryptable message must not take the whole conversation down.
        assertThat(otherKey.decryptText(encrypted)).isEqualTo("[Unable to decrypt message]");
    }

    @Test
    void roundTripsBinaryPayloads() {
        byte[] original = "binary media bytes".getBytes(StandardCharsets.UTF_8);
        assertThat(cipher.decryptBytes(cipher.encryptBytes(original))).isEqualTo(original);
    }

    @Test
    void rejectsCiphertextTooShortToHoldAnIv() {
        assertThatThrownBy(() -> cipher.decryptBytes(new byte[]{1, 2, 3}))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("too short");
    }

    @Test
    void rejectsABlankKey() {
        assertThatThrownBy(() -> new PayloadCipher("  "))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
