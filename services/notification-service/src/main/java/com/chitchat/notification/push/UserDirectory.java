package com.chitchat.notification.push;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Reads names and device tokens from user-service's internal API. */
@Component
public class UserDirectory {
    private static final ParameterizedTypeReference<List<PushTarget>> TARGETS = new ParameterizedTypeReference<>() {
    };
    private static final ParameterizedTypeReference<List<Summary>> SUMMARIES = new ParameterizedTypeReference<>() {
    };

    /** Mirrors user-service's UserSummary. */
    record Summary(Long id, String name) {
    }

    private final RestClient client;

    public UserDirectory(RestClient.Builder builder, PushProperties properties) {
        this.client = builder.baseUrl(properties.getUserServiceUrl()).build();
    }

    /**
     * Recipients with registered devices, minus anyone on either side of a
     * block with {@code senderId}. Failures propagate so the event is retried.
     */
    public List<PushTarget> targets(Collection<Long> userIds, Long senderId) {
        if (userIds.isEmpty()) {
            return List.of();
        }
        List<PushTarget> targets = client.get()
                .uri(builder -> builder.path("/internal/users/push-targets")
                        .queryParam("ids", userIds.toArray())
                        .queryParamIfPresent("senderId", Optional.ofNullable(senderId))
                        .build())
                .retrieve()
                .body(TARGETS);
        return targets == null ? List.of() : targets;
    }

    /** Display name for one user, for titles such as "Asha is calling". */
    public String nameOf(Long userId) {
        List<Summary> found = client.get()
                .uri(builder -> builder.path("/internal/users/summaries").queryParam("ids", userId).build())
                .retrieve()
                .body(SUMMARIES);
        return found == null || found.isEmpty() || found.get(0).name() == null ? "ChitChat" : found.get(0).name();
    }

    public void forgetToken(String token) {
        client.delete()
                .uri(builder -> builder.path("/internal/users/push-tokens").queryParam("token", token).build())
                .retrieve()
                .toBodilessEntity();
    }
}
