package com.chitchat.user.api;

import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.service.UserAccountService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import com.chitchat.common.security.JwtSupport;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/** Profile reads and self-service updates. */
@RestController
@RequestMapping("/api/users")
public class UserController {
    private final UserAccountService accounts;

    public UserController(UserAccountService accounts) {
        this.accounts = accounts;
    }

    /**
     * The caller's visible contacts. Kept as {@code GET /api/users} for
     * backwards compatibility with existing clients.
     */
    @GetMapping
    public List<UserDtos.UserView> list(@RequestHeader("X-User-Id") Long currentUserId) {
        return accounts.savedContacts(currentUserId);
    }

    @GetMapping("/{id}")
    public UserDtos.UserView get(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id
    ) {
        return accounts.requireVisibleProfile(currentUserId, id);
    }

    @PatchMapping("/{id}/profile")
    public UserDtos.UserView updateProfile(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @Valid @RequestBody UserDtos.ProfileRequest request
    ) {
        requireSelf(currentUserId, id);
        return accounts.updateProfile(id, request);
    }

    @PatchMapping("/{id}/status")
    public UserDtos.UserView updateStatus(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("id") Long id,
            @RequestBody Map<String, String> body
    ) {
        requireSelf(currentUserId, id);
        return accounts.updateStatus(id, body.get("status"));
    }

    @DeleteMapping("/me")
    public Map<String, Object> deleteAccount(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization
    ) {
        // The bearer token is passed through so deletion can also denylist the
        // access token the caller is holding right now.
        return accounts.deleteAccount(
                currentUserId,
                JwtSupport.bearerToken(authorization).orElse(null)
        );
    }

    private void requireSelf(Long currentUserId, Long targetUserId) {
        if (currentUserId == null || !currentUserId.equals(targetUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot modify another user");
        }
    }
}
