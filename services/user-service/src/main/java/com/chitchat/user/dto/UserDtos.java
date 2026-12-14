package com.chitchat.user.dto;

import com.chitchat.user.domain.User;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

/** Request and response payloads for the user API. */
public final class UserDtos {

    private UserDtos() {
    }

    public record OtpStartRequest(@NotBlank String phone) {
    }

    public record OtpVerifyRequest(
            @NotBlank String phone,
            @NotBlank String code,
            @Size(max = 120) String name
    ) {
    }

    /** {@code devCode} is only populated when {@code chitchat.otp.return-code} is on. */
    public record OtpStartView(String phone, int expiresInSeconds, String devCode) {
    }

    public record RegisterRequest(
            @Size(max = 120) String name,
            @NotBlank String phone,
            @NotBlank @Size(min = 8, max = 100) String password
    ) {
    }

    public record LoginRequest(@NotBlank String phone, @NotBlank String password) {
    }

    public record ContactLookupRequest(List<String> phones) {
    }

    public record SaveContactRequest(@NotBlank String phone) {
    }

    public record ContactSaveView(String phone, UserView user) {
    }

    public record ProfileRequest(
            @Size(max = 120) String name,
            @Size(max = 200) String about,
            @Size(max = 512) String avatarUrl
    ) {
    }

    public record StatusRequest(@NotBlank String status) {
    }

    public record ReportRequest(@NotNull Long reportedUserId, Long chatId, @Size(max = 500) String reason) {
    }

    /**
     * A session is two credentials: a short-lived access token the client sends
     * on every request, and a refresh token it exchanges for a new pair when
     * that expires. {@code expiresInSeconds} lets the client renew ahead of
     * time instead of discovering the expiry through a failed request.
     */
    public record SessionView(String token, String refreshToken, long expiresInSeconds, UserView user) {
    }

    public record RefreshRequest(@NotBlank String refreshToken) {
    }

    /** Refresh token is optional: a client that has lost it can still log out. */
    public record LogoutRequest(String refreshToken) {
    }

    public record UserView(
            Long id,
            String name,
            String phone,
            String status,
            String avatarUrl,
            String about,
            boolean phoneVerified
    ) {
        public static UserView from(User user) {
            return new UserView(
                    user.getId(),
                    user.getName(),
                    user.getPhone(),
                    user.getStatus(),
                    user.getAvatarUrl(),
                    user.getAbout(),
                    user.isPhoneVerified()
            );
        }
    }

    /**
     * Minimal shape for service-to-service lookups, e.g. call-service resolving
     * caller display names.
     */
    public record UserSummary(Long id, String name, String avatarUrl) {
        public static UserSummary from(User user) {
            return new UserSummary(user.getId(), user.getName(), user.getAvatarUrl());
        }
    }

    public static Map<String, Object> ok(String key, Object value) {
        return Map.of(key, value);
    }
}
