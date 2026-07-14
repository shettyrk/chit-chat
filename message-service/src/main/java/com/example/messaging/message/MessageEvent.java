package com.example.messaging.message;

import java.time.Instant;
import java.util.List;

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
        Instant timestamp
) {
    static MessageEvent from(MessageEntity message, List<Long> recipientIds, MessageCrypto crypto) {
        return new MessageEvent(
                message.getId(),
                message.getChatId(),
                message.getSenderId(),
                recipientIds,
                crypto.decryptText(message.getContent()),
                message.getType(),
                message.getMediaUrl(),
                message.getReplyToMessageId(),
                crypto.decryptText(message.getReplyPreview()),
                message.getTimestamp()
        );
    }
}

