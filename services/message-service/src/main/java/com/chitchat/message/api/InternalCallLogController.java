package com.chitchat.message.api;

import com.chitchat.message.dto.MessageEvent;
import com.chitchat.message.service.MessageService;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Service-to-service endpoint used by call-service to drop a call summary into
 * the chat timeline once a call ends.
 *
 * <p>Mounted under {@code /internal}, which api-gateway does not route, so it is
 * only reachable from inside the Docker network.
 */
@RestController
@RequestMapping("/internal/call-log")
public class InternalCallLogController {
    private final MessageService messages;

    public InternalCallLogController(MessageService messages) {
        this.messages = messages;
    }

    @PostMapping
    public MessageEvent record(@RequestBody CallLogRequest request) {
        return messages.recordCallEntry(request.chatId(), request.callerId(), request.summary());
    }

    public record CallLogRequest(@NotNull Long chatId, @NotNull Long callerId, String summary) {
    }
}
