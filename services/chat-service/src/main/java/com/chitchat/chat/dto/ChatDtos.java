package com.chitchat.chat.dto;

import com.chitchat.chat.domain.Chat;
import com.chitchat.chat.domain.ChatType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Set;

public final class ChatDtos {

    private ChatDtos() {
    }

    public record CreateChatRequest(
            @NotNull ChatType type,
            @Size(max = 120) String name,
            Set<Long> memberIds
    ) {
    }

    public record ChatView(
            Long id,
            ChatType type,
            String name,
            String avatarUrl,
            Instant createdAt,
            Set<Long> memberIds,
            Set<Long> adminIds
    ) {
        public static ChatView from(Chat chat) {
            return new ChatView(
                    chat.getId(),
                    chat.getType(),
                    chat.getName(),
                    chat.getAvatarUrl(),
                    chat.getCreatedAt(),
                    Set.copyOf(chat.getMemberIds()),
                    Set.copyOf(chat.getAdminIds())
            );
        }
    }

    public record ChatMembersView(Long chatId, Set<Long> memberIds, Set<Long> adminIds) {
        public static ChatMembersView from(Chat chat) {
            return new ChatMembersView(
                    chat.getId(),
                    Set.copyOf(chat.getMemberIds()),
                    Set.copyOf(chat.getAdminIds())
            );
        }
    }
}
