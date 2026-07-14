package com.example.messaging.message;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

@RestController
@RequestMapping("/api/media")
public class MediaController {
    private final Path mediaDir;
    private final MessageCrypto crypto;

    public MediaController(@Value("${app.media-dir:uploads}") String mediaDir, MessageCrypto crypto) {
        this.mediaDir = Path.of(mediaDir).toAbsolutePath().normalize();
        this.crypto = crypto;
    }

    @GetMapping("/{name:.+}")
    public ResponseEntity<Resource> get(@PathVariable("name") String name) throws Exception {
        if (name.endsWith(".meta")) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
        }
        Path target = mediaDir.resolve(StringUtils.cleanPath(name)).normalize();
        if (!target.startsWith(mediaDir)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid file name");
        }
        Path metadata = mediaMetadataPath(target);
        if (Files.exists(metadata)) {
            if (!Files.exists(target) || !Files.isReadable(target)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
            }
            List<String> lines = Files.readAllLines(metadata, StandardCharsets.UTF_8);
            String contentType = lines.isEmpty() || lines.get(0).isBlank()
                    ? MediaType.APPLICATION_OCTET_STREAM_VALUE
                    : lines.get(0);
            byte[] decrypted = crypto.decryptBytes(Files.readAllBytes(target));
            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(contentType))
                    .body(new ByteArrayResource(decrypted));
        }
        Resource resource = new UrlResource(target.toUri());
        if (!resource.exists() || !resource.isReadable()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Media not found");
        }
        String contentType = Files.probeContentType(target);
        return ResponseEntity.ok()
                .contentType(contentType == null ? MediaType.APPLICATION_OCTET_STREAM : MediaType.parseMediaType(contentType))
                .body(resource);
    }

    private Path mediaMetadataPath(Path mediaPath) {
        return mediaPath.resolveSibling(mediaPath.getFileName() + ".meta");
    }
}
