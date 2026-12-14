package com.chitchat.message.dto;

import com.chitchat.common.crypto.PayloadCipher;
import com.chitchat.message.domain.MessageEntity;
import com.chitchat.message.domain.MessageType;
import com.chitchat.message.media.MediaUrlSigner;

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
    /**
     * Builds the wire shape from a stored message.
     *
     * <p>The media URL is signed here rather than at upload time, because the
     * database holds the bare path: a signature stored alongside the message
     * would expire and leave the attachment permanently unfetchable. Minting it
     * per serialisation means every client that receives a message also
     * receives a URL that currently works.
     */
    public static MessageEvent from(
            MessageEntity message,
            List<Long> recipientIds,
            PayloadCipher cipher,
            MediaUrlSigner mediaUrls
    ) {
        boolean deleted = message.isDeleted();
        return new MessageEvent(
                message.getId(),
                message.getChatId(),
                message.getSenderId(),
                recipientIds,
                deleted ? null : cipher.decryptText(message.getContent()),
                message.getType(),
                deleted ? null : mediaUrls.sign(message.getMediaUrl()),
                message.getReplyToMessageId(),
                deleted ? null : cipher.decryptText(message.getReplyPreview()),
                message.getCreatedAt(),
                deleted
        );
    }
}
