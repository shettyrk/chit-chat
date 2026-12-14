package com.chitchat.message.media;

import com.chitchat.common.config.ChitChatProperties;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class MediaUrlSignerTest {

    private static MediaUrlSigner signer(Duration ttl) {
        ChitChatProperties properties = new ChitChatProperties();
        properties.getCrypto().setKey("test-key-test-key-test-key-test-key");
        return new MediaUrlSigner(properties, ttl);
    }

    private static MediaUrlSigner signer() {
        return signer(Duration.ofHours(24));
    }

    /** Pulls the query parameters back off a signed URL. */
    private static long expiryOf(String signed) {
        String query = signed.substring(signed.indexOf('?') + 1);
        return Long.parseLong(query.split("&")[0].substring("exp=".length()));
    }

    private static String signatureOf(String signed) {
        String query = signed.substring(signed.indexOf('?') + 1);
        return query.split("&")[1].substring("sig=".length());
    }

    @Test
    void signedUrlVerifies() {
        MediaUrlSigner signer = signer();
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signed).startsWith("/api/media/abc-photo.png?exp=");
        assertThat(signer.isValid("abc-photo.png", expiryOf(signed), signatureOf(signed))).isTrue();
    }

    @Test
    void rejectsMissingSignature() {
        MediaUrlSigner signer = signer();
        assertThat(signer.isValid("abc-photo.png", System.currentTimeMillis() / 1000 + 60, null)).isFalse();
        assertThat(signer.isValid("abc-photo.png", null, "whatever")).isFalse();
    }

    @Test
    void rejectsTamperedSignature() {
        MediaUrlSigner signer = signer();
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signer.isValid("abc-photo.png", expiryOf(signed), "not-the-signature")).isFalse();
    }

    /** Extending the deadline must invalidate the signature it was signed with. */
    @Test
    void rejectsExtendedExpiry() {
        MediaUrlSigner signer = signer();
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signer.isValid("abc-photo.png", expiryOf(signed) + 86_400, signatureOf(signed))).isFalse();
    }

    /** A signature for one file must not serve another. */
    @Test
    void rejectsSignatureFromAnotherFile() {
        MediaUrlSigner signer = signer();
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signer.isValid("other-photo.png", expiryOf(signed), signatureOf(signed))).isFalse();
    }

    @Test
    void rejectsExpiredUrl() {
        MediaUrlSigner signer = signer(Duration.ofSeconds(-30));
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signer.isValid("abc-photo.png", expiryOf(signed), signatureOf(signed))).isFalse();
    }

    /** A different deployment secret must not produce interchangeable URLs. */
    @Test
    void rejectsSignatureFromAnotherKey() {
        ChitChatProperties other = new ChitChatProperties();
        other.getCrypto().setKey("another-key-another-key-another-key");
        MediaUrlSigner foreign = new MediaUrlSigner(other, Duration.ofHours(24));

        String signed = foreign.sign("/api/media/abc-photo.png");
        assertThat(signer().isValid("abc-photo.png", expiryOf(signed), signatureOf(signed))).isFalse();
    }

    @Test
    void leavesNonMediaAndEmptyValuesAlone() {
        MediaUrlSigner signer = signer();

        assertThat(signer.sign(null)).isNull();
        assertThat(signer.sign("")).isEmpty();
        assertThat(signer.sign("https://cdn.example.com/x.png")).isEqualTo("https://cdn.example.com/x.png");
        // Already signed: signing again would nest query strings.
        String signed = signer.sign("/api/media/abc.png");
        assertThat(signer.sign(signed)).isEqualTo(signed);
    }

    /**
     * Clients echo the signed URL back when sending the message, so the stored
     * value has to be normalised or the row would carry a baked-in expiry.
     */
    @Test
    void canonicalStripsTheSignature() {
        MediaUrlSigner signer = signer();
        String signed = signer.sign("/api/media/abc-photo.png");

        assertThat(signer.canonical(signed)).isEqualTo("/api/media/abc-photo.png");
        assertThat(signer.canonical("/api/media/abc-photo.png")).isEqualTo("/api/media/abc-photo.png");
        assertThat(signer.canonical(null)).isNull();
        assertThat(signer.canonical("https://cdn.example.com/x.png?v=1"))
                .isEqualTo("https://cdn.example.com/x.png?v=1");
    }

    /** Each signing produces a fresh deadline, so a message read today works today. */
    @Test
    void signsWithACurrentDeadline() {
        MediaUrlSigner signer = signer(Duration.ofHours(1));
        long now = System.currentTimeMillis() / 1000;

        long expiry = expiryOf(signer.sign("/api/media/abc-photo.png"));

        assertThat(expiry).isBetween(now + 3_500, now + 3_700);
    }
}
