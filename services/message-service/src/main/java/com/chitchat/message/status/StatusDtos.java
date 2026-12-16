package com.chitchat.message.status;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class StatusDtos {
    private StatusDtos() {
    }

    public record CreateStatusRequest(
            @NotNull StatusType type,
            @Size(max = 700) String content,
            @Size(max = 512) String mediaUrl,
            @Pattern(regexp = "^#[0-9a-fA-F]{6}$", message = "must be a #rrggbb colour") String backgroundColor
    ) {
    }

    public record StatusView(
            String id,
            Long authorId,
            StatusType type,
            String content,
            String mediaUrl,
            String backgroundColor,
            Instant createdAt,
            Instant expiresAt,
            boolean viewed,
            Long viewCount
    ) {
    }

    public record AuthorStatuses(Long authorId, List<StatusView> items) {
    }

    public record StatusFeed(List<StatusView> mine, List<AuthorStatuses> others) {
    }

    public record ViewerView(Long userId, Instant viewedAt) {
    }
}
