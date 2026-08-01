package com.chitchat.message.media;

import com.chitchat.common.crypto.PayloadCipher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Stores uploaded media encrypted on disk, alongside a sidecar {@code .meta}
 * file holding the original content type and filename.
 *
 * <p>Extracted from the two controllers that each had their own copy of the
 * path-traversal guard and metadata format.
 *
 * <p>Local disk is a single-node story. For multi-node deployments this class is
 * the seam to swap for S3-compatible object storage.
 */
@Component
public class MediaStorage {
    private static final String METADATA_SUFFIX = ".meta";

    /**
     * Content types users may upload. Anything else is stored but always served
     * as {@code application/octet-stream} so it cannot execute in a browser.
     */
    private static final Set<String> INLINE_SAFE_TYPES = Set.of(
            "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic",
            "video/mp4", "video/quicktime", "video/webm",
            "audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/aac",
            "application/pdf"
    );

    private final Path mediaDir;
    private final PayloadCipher cipher;

    public MediaStorage(@Value("${chitchat.media.dir:uploads}") String mediaDir, PayloadCipher cipher) {
        this.mediaDir = Path.of(mediaDir).toAbsolutePath().normalize();
        this.cipher = cipher;
    }

    /** Encrypts and stores the upload, returning the relative URL to serve it. */
    public String store(MultipartFile file) throws IOException {
        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file is empty");
        }
        Files.createDirectories(mediaDir);

        String originalName = StringUtils.cleanPath(
                Objects.requireNonNullElse(file.getOriginalFilename(), "upload.bin")
        ).replace("\\", "_").replace("/", "_");

        String storedName = UUID.randomUUID() + "-" + originalName;
        Path target = resolveInsideMediaDir(storedName);

        Files.write(target, cipher.encryptBytes(file.getBytes()));

        String contentType = Objects.requireNonNullElse(
                file.getContentType(), MediaType.APPLICATION_OCTET_STREAM_VALUE
        );
        Files.writeString(metadataPath(target), contentType + "\n" + originalName, StandardCharsets.UTF_8);

        return "/api/media/" + storedName;
    }

    /** Reads and decrypts stored media. */
    public StoredMedia load(String name) throws IOException {
        if (name.endsWith(METADATA_SUFFIX)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
        }
        Path target = resolveInsideMediaDir(name);
        Path metadata = metadataPath(target);

        if (!Files.exists(target) || !Files.isReadable(target)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
        }

        if (!Files.exists(metadata)) {
            // Pre-encryption upload: serve the bytes as they are on disk.
            String probed = Files.probeContentType(target);
            return new StoredMedia(Files.readAllBytes(target), serveableType(probed), name);
        }

        List<String> lines = Files.readAllLines(metadata, StandardCharsets.UTF_8);
        String contentType = lines.isEmpty() || lines.get(0).isBlank()
                ? MediaType.APPLICATION_OCTET_STREAM_VALUE
                : lines.get(0);
        String originalName = lines.size() > 1 ? lines.get(1) : name;

        return new StoredMedia(cipher.decryptBytes(Files.readAllBytes(target)), serveableType(contentType), originalName);
    }

    /**
     * Serves only known-safe types with their real content type. Anything else
     * becomes a download rather than something the browser will render.
     */
    private String serveableType(String contentType) {
        if (contentType == null) {
            return MediaType.APPLICATION_OCTET_STREAM_VALUE;
        }
        String base = contentType.split(";")[0].trim().toLowerCase();
        return INLINE_SAFE_TYPES.contains(base) ? base : MediaType.APPLICATION_OCTET_STREAM_VALUE;
    }

    private Path resolveInsideMediaDir(String name) {
        Path target = mediaDir.resolve(StringUtils.cleanPath(name)).normalize();
        if (!target.startsWith(mediaDir)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid file name");
        }
        return target;
    }

    private Path metadataPath(Path mediaPath) {
        return mediaPath.resolveSibling(mediaPath.getFileName() + METADATA_SUFFIX);
    }

    public record StoredMedia(byte[] bytes, String contentType, String filename) {
    }
}
