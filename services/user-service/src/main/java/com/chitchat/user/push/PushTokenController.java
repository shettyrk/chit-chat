package com.chitchat.user.push;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Devices register here so messages and calls can reach them while the app is closed. */
@RestController
@RequestMapping("/api/users/me/push-tokens")
public class PushTokenController {
    private final PushTokenService pushTokens;

    public PushTokenController(PushTokenService pushTokens) {
        this.pushTokens = pushTokens;
    }

    public record RegisterRequest(@NotBlank @Size(max = 255) String token, @NotNull PushPlatform platform) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void register(@RequestHeader("X-User-Id") Long currentUserId, @Valid @RequestBody RegisterRequest request) {
        pushTokens.register(currentUserId, request.token().strip(), request.platform());
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unregister(@RequestHeader("X-User-Id") Long currentUserId, @RequestParam("token") String token) {
        pushTokens.unregister(currentUserId, token);
    }
}
