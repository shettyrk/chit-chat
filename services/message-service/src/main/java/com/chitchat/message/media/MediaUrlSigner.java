package com.chitchat.message.media;

import com.chitchat.common.config.ChitChatProperties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

/**
 * Signs media URLs so they expire.
 *
 * <p>{@code /api/media/**} is public at the gateway and has to stay that way:
 * {@code <img>} and {@code <video>} cannot send an Authorization header. Until
 * now the only protection was that the filename embedded a UUID, which makes a
 * URL unguessable but permanent — anything that ever saw one (a browser
 * extension, a proxy log, a forwarded link, a screenshot of a dev console) could
 * fetch that file forever.
 *
 * <p>A signature with an expiry bounds that. The URL is minted fresh each time a
 * message is serialised, so a client always holds a current one, and a leaked
 * URL stops working within {@link #ttl}.
 *
 * <p>What this does not do is bind the URL to a viewer. Anyone holding an
 * unexpired signed URL can fetch it, exactly as with an S3 presigned URL. Fixing
 * that means abandoning plain {@code <img src>} for authenticated fetches into
 * blob URLs, which is a client-side change of a different size.
 */
@Component
public class MediaUrlSigner {
    private static final String ALGORITHM = "HmacSHA256";

    /** Prefix of the paths this signer is responsible for. */
    static final String MEDIA_PATH_PREFIX = "/api/media/";

    private final SecretKeySpec key;
    private final Duration ttl;

    public MediaUrlSigner(
            ChitChatProperties properties,
            @Value("${chitchat.media.url-ttl:24h}") Duration ttl
    ) {
        // Domain-separated from the at-rest encryption key. Both derive from the
        // same configured secret, but a signing oracle must not hand out
        // anything usable against the cipher.
        this.key = new SecretKeySpec(
                digest("media-url-signing:" + properties.getCrypto().getKey()), ALGORITHM
        );
        this.ttl = ttl;
    }

    /**
     * Returns {@code mediaUrl} with a signature and expiry appended.
     *
     * <p>Pass-through for null, already-signed, and non-media URLs, so callers
     * do not have to special-case deleted messages or externally hosted media.
     */
    public String sign(String mediaUrl) {
        if (mediaUrl == null || mediaUrl.isBlank()) {
            return mediaUrl;
        }
        if (!mediaUrl.startsWith(MEDIA_PATH_PREFIX) || mediaUrl.indexOf('?') >= 0) {
            return mediaUrl;
        }
        String name = mediaUrl.substring(MEDIA_PATH_PREFIX.length());
        long expiresAt = Instant.now().plus(ttl).getEpochSecond();
        return mediaUrl + "?exp=" + expiresAt + "&sig=" + signature(name, expiresAt);
    }

    /**
     * Strips any signature back off, giving the form that belongs in the
     * database.
     *
     * <p>The upload endpoint hands the client a signed URL so it can preview
     * the file immediately, and clients then send that same string back as the
     * message's {@code mediaUrl}. Storing it verbatim would persist an expiry
     * into the row and leave the attachment dead a day later, so incoming
     * values are normalised here instead of trusting them to be bare.
     */
    public String canonical(String mediaUrl) {
        if (mediaUrl == null || !mediaUrl.startsWith(MEDIA_PATH_PREFIX)) {
            return mediaUrl;
        }
        int query = mediaUrl.indexOf('?');
        return query < 0 ? mediaUrl : mediaUrl.substring(0, query);
    }

    /** True when the signature matches and the deadline has not passed. */
    public boolean isValid(String name, Long expiresAt, String presentedSignature) {
        if (name == null || expiresAt == null || presentedSignature == null) {
            return false;
        }
        if (Instant.now().getEpochSecond() > expiresAt) {
            return false;
        }
        // Constant-time: a byte-at-a-time comparison would leak the expected
        // signature to anyone able to time enough requests.
        return MessageDigest.isEqual(
                signature(name, expiresAt).getBytes(StandardCharsets.UTF_8),
                presentedSignature.getBytes(StandardCharsets.UTF_8)
        );
    }

    private String signature(String name, long expiresAt) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(key);
            // The separator keeps ("ab", 1) from colliding with ("a", 12).
            byte[] raw = mac.doFinal((name + "\n" + expiresAt).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to sign media URL", ex);
        }
    }

    private static byte[] digest(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to derive the media signing key", ex);
        }
    }
}
