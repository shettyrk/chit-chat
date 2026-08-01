package com.chitchat.message.dto;

import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.message.domain.MessageEntity;
import com.chitchat.message.domain.MessageType;

import java.time.Instant;
import java.util.List;

/**
 * The decrypted, wire-facing shape of a message. This is what clients receive
 * over both REST and STOMP.
 */
public record MessageEvent(
        String id,
        Long chatId,
        Long senderId,
        List<Long> recipientIds,
        String content,
        MessageType type,
        String mediaUrl,
        String replyToMessageId,
        String replyPreview,
        Instant createdAt,
        boolean deleted
) {
    public static MessageEvent from(MessageEntity message, List<Long> recipientIds, PayloadCipher cipher) {
        boolean deleted = message.isDeleted();
        return new MessageEvent(
                message.getId(),
                message.getChatId(),
                message.getSenderId(),
                recipientIds,
                deleted ? null : cipher.decryptText(message.getContent()),
                message.getType(),
                deleted ? null : message.getMediaUrl(),
                message.getReplyToMessageId(),
                deleted ? null : cipher.decryptText(message.getReplyPreview()),
                message.getCreatedAt(),
                deleted
        );
    }
}
