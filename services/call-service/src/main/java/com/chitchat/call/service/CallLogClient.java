package com.chitchat.call.service;

import com.chitchat.call.config.CallProperties;
import com.chitchat.call.domain.CallStatus;
import com.chitchat.call.dto.CallDtos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Map;

/**
 * Writes a finished call into the chat timeline so call history appears inline
 * with messages, the way it does in WhatsApp.
 *
 * <p>Best-effort: a failure here logs and moves on. Losing a timeline entry must
 * never roll back the call's own state.
 */
@Component
public class CallLogClient {
    private static final Logger log = LoggerFactory.getLogger(CallLogClient.class);

    private final RestClient client;

    public CallLogClient(RestClient.Builder builder, CallProperties properties) {
        this.client = builder.baseUrl(properties.getMessageServiceUrl()).build();
    }

    public void record(CallDtos.CallView call) {
        try {
            client.post()
                    .uri("/internal/call-log")
                    .body(Map.of(
                            "chatId", call.chatId(),
                            "callerId", call.initiatorId(),
                            "summary", summarize(call)
                    ))
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.warn("Could not write call {} to the chat timeline", call.id(), ex);
        }
    }

    private String summarize(CallDtos.CallView call) {
        String kind = call.media() == com.chitchat.call.domain.CallMedia.VIDEO ? "Video call" : "Voice call";
        if (call.status() == CallStatus.MISSED) {
            return kind + " · Missed";
        }
        if (call.status() == CallStatus.DECLINED) {
            return kind + " · Declined";
        }
        return kind + " · " + formatDuration(Duration.ofSeconds(call.durationSeconds()));
    }

    private String formatDuration(Duration duration) {
        long totalSeconds = Math.max(duration.toSeconds(), 0);
        long hours = totalSeconds / 3600;
        long minutes = (totalSeconds % 3600) / 60;
        long seconds = totalSeconds % 60;
        return hours > 0
                ? "%d:%02d:%02d".formatted(hours, minutes, seconds)
                : "%d:%02d".formatted(minutes, seconds);
    }
}
