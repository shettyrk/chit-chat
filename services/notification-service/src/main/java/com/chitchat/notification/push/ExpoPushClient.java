package com.chitchat.notification.push;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Sends notifications through Expo's push service, which forwards them to FCM
 * (Android) and APNs (iOS), so this service needs no Google or Apple keys.
 */
@Component
public class ExpoPushClient {
    private static final Logger log = LoggerFactory.getLogger(ExpoPushClient.class);
    /** Expo's documented per-request limit. */
    static final int BATCH_SIZE = 100;

    private final RestClient client;

    public ExpoPushClient(RestClient.Builder builder, PushProperties properties) {
        RestClient.Builder configured = builder.baseUrl(properties.getExpoUrl())
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE);
        if (!properties.getExpoAccessToken().isBlank()) {
            configured = configured.defaultHeader("Authorization", "Bearer " + properties.getExpoAccessToken());
        }
        this.client = configured.build();
    }

    /** One notification to one device, in Expo's message format. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record PushMessage(
            String to,
            String title,
            String body,
            Map<String, Object> data,
            String channelId,
            String priority,
            Integer ttl,
            String sound
    ) {
    }

    /**
     * Sends the messages and returns the tokens Expo reported as dead.
     *
     * <p>Transport errors and non-2xx responses throw, so the caller leaves the
     * event unacknowledged and JetStream retries it.
     */
    public List<String> send(List<PushMessage> messages) {
        List<String> dead = new ArrayList<>();
        for (int start = 0; start < messages.size(); start += BATCH_SIZE) {
            List<PushMessage> batch = messages.subList(start, Math.min(start + BATCH_SIZE, messages.size()));
            JsonNode response = client.post()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(batch)
                    .retrieve()
                    .body(JsonNode.class);
            dead.addAll(deadTokens(batch, response));
        }
        return dead;
    }

    /** Tickets come back in request order; DeviceNotRegistered means the app is gone. */
    static List<String> deadTokens(List<PushMessage> batch, JsonNode response) {
        List<String> dead = new ArrayList<>();
        JsonNode tickets = response == null ? null : response.path("data");
        if (tickets == null || !tickets.isArray()) {
            return dead;
        }
        for (int i = 0; i < tickets.size() && i < batch.size(); i++) {
            JsonNode ticket = tickets.get(i);
            if (!"error".equals(ticket.path("status").asText())) {
                continue;
            }
            String error = ticket.path("details").path("error").asText("");
            if ("DeviceNotRegistered".equals(error)) {
                dead.add(batch.get(i).to());
            } else {
                log.warn("Expo rejected a push: {} {}", error, ticket.path("message").asText(""));
            }
        }
        return dead;
    }
}
