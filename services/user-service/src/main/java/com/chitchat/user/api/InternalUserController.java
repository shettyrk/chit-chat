package com.chitchat.user.api;

import com.chitchat.user.domain.UserRepository;
import com.chitchat.user.dto.UserDtos;
import com.chitchat.user.push.PushTokenService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Service-to-service lookups. call-service uses this to put a caller's name and
 * avatar on the incoming-call screen.
 *
 * <p>Mounted under {@code /internal}, which api-gateway does not route, so it is
 * only reachable inside the Docker network.
 */
@RestController
@RequestMapping("/internal/users")
public class InternalUserController {
    private final UserRepository users;
    private final PushTokenService pushTokens;

    public InternalUserController(UserRepository users, PushTokenService pushTokens) {
        this.users = users;
        this.pushTokens = pushTokens;
    }

    /** Names and device tokens for notification-service. Users without devices are omitted. */
    @GetMapping("/push-targets")
    public List<PushTokenService.PushTarget> pushTargets(
            @RequestParam("ids") List<Long> ids,
            @RequestParam(value = "senderId", required = false) Long senderId
    ) {
        return ids == null ? List.of() : pushTokens.targets(ids, senderId);
    }

    /** The push provider said this token is dead (app uninstalled, token rotated). */
    @DeleteMapping("/push-tokens")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void forgetPushToken(@RequestParam("token") String token) {
        pushTokens.forget(token);
    }

    @GetMapping("/summaries")
    public List<UserDtos.UserSummary> summaries(@RequestParam("ids") List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return users.findAllById(ids).stream()
                .map(UserDtos.UserSummary::from)
                .toList();
    }
}
