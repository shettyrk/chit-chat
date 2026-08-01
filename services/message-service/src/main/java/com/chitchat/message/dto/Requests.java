package com.chitchat.message.dto;

import com.chitchat.message.domain.DeliveryStatus;
import com.chitchat.message.domain.MessageType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Request and event payloads for the message API. */
public final class Requests {

    private Requests() {
    }

    /**
     * Body of {@code POST /api/messages}.
     *
     * <p>{@code senderId} and {@code recipientIds} were previously accepted from
     * the client and ignored server-side; they are gone. The sender comes from
     * the authenticated {@code X-User-Id} header and recipients are derived from
     * chat membership.
     */
    public record SendMessage(
            @NotNull Long chatId,
            @Size(max = 8000) String content,
            MessageType type,
            @Size(max = 512) String mediaUrl,
            @Size(max = 36) String replyToMessageId,
            /** Client-generated id, echoed back so optimistic UI can reconcile. */
            @Size(max = 64) String clientMessageId
    ) {
    }

    /** Body of {@code PATCH /api/messages/{id}/status}. */
    public record UpdateStatus(@NotNull DeliveryStatus status) {
    }

    /** Body of {@code POST /api/messages/chats/{chatId}/read}. */
    public record MarkChatRead(DeliveryStatus status) {
    }

    /** Broadcast when one user's delivery state for a message changes. */
    public record StatusEvent(String messageId, Long chatId, Long userId, DeliveryStatus status) {
    }

    /** Broadcast when a user marks a whole chat read. */
    public record ChatStatusEvent(Long chatId, Long userId, DeliveryStatus status, int updated) {
    }

    /** One page of history, newest first. */
    public record MessagePage(List<MessageEvent> messages, boolean hasMore, String nextCursor) {
    }
}
