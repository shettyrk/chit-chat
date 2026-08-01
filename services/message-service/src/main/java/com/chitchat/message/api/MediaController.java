package com.chitchat.message.api;

import com.chitchat.message.media.MediaStorage;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.time.Duration;

/**
 * Serves stored media.
 *
 * <p>This route is public at the gateway so {@code <img src>} works without an
 * Authorization header. Filenames contain a UUID, so they are unguessable, but
 * they are not access-controlled — see {@code docs/architecture.md}.
 */
@RestController
@RequestMapping("/api/media")
public class MediaController {
    private final MediaStorage media;

    public MediaController(MediaStorage media) {
        this.media = media;
    }

    @GetMapping("/{name:.+}")
    public ResponseEntity<Resource> get(@PathVariable("name") String name) throws IOException {
        MediaStorage.StoredMedia stored = media.load(name);
        boolean isDownload = MediaType.APPLICATION_OCTET_STREAM_VALUE.equals(stored.contentType());

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(stored.contentType()))
                // Content is immutable: the filename embeds a fresh UUID per upload.
                .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePrivate().immutable())
                .header(
                        "Content-Disposition",
                        ContentDisposition.builder(isDownload ? "attachment" : "inline")
                                .filename(stored.filename())
                                .build()
                                .toString()
                )
                .body(new ByteArrayResource(stored.bytes()));
    }
}
