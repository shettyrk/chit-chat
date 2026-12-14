package com.chitchat.message.api;

import com.chitchat.message.media.MediaStorage;
import com.chitchat.message.media.MediaUrlSigner;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Duration;

/**
 * Serves stored media.
 *
 * <p>This route is public at the gateway so {@code <img src>} works without an
 * Authorization header. Access control is therefore in the URL itself: each one
 * carries an expiry and an HMAC over it, minted when the message was
 * serialised. An unsigned or stale URL is refused, which is what stops a
 * filename that leaked once from being fetchable forever.
 */
@RestController
@RequestMapping("/api/media")
public class MediaController {
    private final MediaStorage media;
    private final MediaUrlSigner signer;

    public MediaController(MediaStorage media, MediaUrlSigner signer) {
        this.media = media;
        this.signer = signer;
    }

    @GetMapping("/{name:.+}")
    public ResponseEntity<Resource> get(
            @PathVariable("name") String name,
            @RequestParam(value = "exp", required = false) Long expiresAt,
            @RequestParam(value = "sig", required = false) String signature
    ) throws IOException {
        if (!signer.isValid(name, expiresAt, signature)) {
            // Deliberately not distinguished from a missing file: a 403 here
            // would confirm which UUIDs exist.
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
        }

        MediaStorage.StoredMedia stored = media.load(name);
        boolean isDownload = MediaType.APPLICATION_OCTET_STREAM_VALUE.equals(stored.contentType());

        return ResponseEntity.ok()
                // Content is immutable: the filename embeds a fresh UUID per
                // upload. The cache window is capped to the signature's life so
                // a shared cache cannot outlive the grant that produced it.
                .cacheControl(CacheControl.maxAge(cacheFor(expiresAt)).cachePrivate().immutable())
                .contentType(MediaType.parseMediaType(stored.contentType()))
                .header(
                        "Content-Disposition",
                        ContentDisposition.builder(isDownload ? "attachment" : "inline")
                                .filename(stored.filename())
                                .build()
                                .toString()
                )
                .body(new ByteArrayResource(stored.bytes()));
    }

    private static Duration cacheFor(long expiresAt) {
        long seconds = expiresAt - java.time.Instant.now().getEpochSecond();
        return seconds > 0 ? Duration.ofSeconds(seconds) : Duration.ZERO;
    }
}
