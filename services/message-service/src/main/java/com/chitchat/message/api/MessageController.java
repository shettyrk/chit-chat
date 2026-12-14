package com.chitchat.message.api;

import com.chitchat.message.domain.DeliveryStatus;
import com.chitchat.message.dto.MessageEvent;
import com.chitchat.message.dto.Requests;
import com.chitchat.message.media.MediaStorage;
import com.chitchat.message.media.MediaUrlSigner;
import com.chitchat.message.service.MessageService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * HTTP surface for messages. All business rules live in {@link MessageService};
 * this class only binds and delegates.
 *
 * <p>{@code X-User-Id} is set by api-gateway after JWT verification and stripped
 * from inbound requests, so it is trustworthy here.
 */
@RestController
@RequestMapping("/api/messages")
public class MessageController {
    private final MessageService messages;
    private final MediaStorage media;
    private final MediaUrlSigner mediaUrls;

    public MessageController(MessageService messages, MediaStorage media, MediaUrlSigner mediaUrls) {
        this.messages = messages;
        this.media = media;
        this.mediaUrls = mediaUrls;
    }

    @PostMapping
    public MessageEvent send(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody Requests.SendMessage request
    ) {
        return messages.send(currentUserId, request);
    }

    /**
     * Newest page of a chat's history.
     *
     * @param before cursor: return messages strictly older than this instant
     * @param size   page size, capped server-side
     */
    @GetMapping("/chats/{chatId}")
    public Requests.MessagePage history(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("chatId") Long chatId,
            @RequestParam(value = "before", required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant before,
            @RequestParam(value = "size", required = false) Integer size
    ) {
        return messages.history(currentUserId, chatId, before, size);
    }

    /**
     * Newest message in each requested chat, for rendering the chat list.
     * Chats the caller is not a member of are silently omitted.
     */
    @GetMapping("/latest")
    public List<MessageEvent> latest(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestParam("chatIds") List<Long> chatIds
    ) {
        return messages.latestPerChat(currentUserId, chatIds);
    }

    @PatchMapping("/{messageId}/status")
    public Requests.StatusEvent updateStatus(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("messageId") String messageId,
            @Valid @RequestBody Requests.UpdateStatus request
    ) {
        return messages.updateStatus(currentUserId, messageId, request.status());
    }

    /** Marks a whole chat read in one call instead of one PATCH per message. */
    @PostMapping("/chats/{chatId}/read")
    public Requests.ChatStatusEvent markChatRead(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("chatId") Long chatId,
            @RequestBody(required = false) Requests.MarkChatRead request
    ) {
        DeliveryStatus status = request == null ? null : request.status();
        return messages.markChatRead(currentUserId, chatId, status);
    }

    @DeleteMapping("/{messageId}")
    public MessageEvent delete(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("messageId") String messageId
    ) {
        return messages.delete(currentUserId, messageId);
    }

    /**
     * Stores an upload and returns a signed, immediately usable URL.
     *
     * <p>Clients send this value straight back as a message's {@code mediaUrl};
     * the signature is stripped before it is stored and re-minted on every read.
     */
    @PostMapping(path = "/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestPart("file") MultipartFile file
    ) throws IOException {
        return Map.of("url", mediaUrls.sign(media.store(file)));
    }
}
