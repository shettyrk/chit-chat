package com.chitchat.notification.push;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Turns message and call events into device pushes.
 *
 * <p>Every recipient with a device gets one; the app hides the banner itself
 * when it is open on that chat. Muting is a per-device setting the server does
 * not know about yet, so a muted chat can still push while the app is closed.
 */
@Component
public class PushNotifier {
    private static final Logger log = LoggerFactory.getLogger(PushNotifier.class);
    private static final int PREVIEW_LIMIT = 160;
    /** A call invite is useless once the caller has given up. */
    private static final int CALL_TTL_SECONDS = 45;

    private final UserDirectory directory;
    private final ExpoPushClient expo;
    private final PushProperties properties;
    private final ObjectMapper mapper;

    public PushNotifier(UserDirectory directory, ExpoPushClient expo, PushProperties properties, ObjectMapper mapper) {
        this.directory = directory;
        this.expo = expo;
        this.properties = properties;
        this.mapper = mapper;
    }

    /** Handles a {@code message.send} event (the MessageEvent JSON). */
    public void onMessage(byte[] payload) throws IOException {
        JsonNode event = mapper.readTree(payload);
        if (!properties.isEnabled() || event.path("deleted").asBoolean(false)) {
            return;
        }
        long senderId = event.path("senderId").asLong();
        List<Long> recipients = new ArrayList<>();
        event.path("recipientIds").forEach(id -> {
            if (id.asLong() != senderId) {
                recipients.add(id.asLong());
            }
        });
        if (recipients.isEmpty()) {
            return;
        }

        List<PushTarget> targets = directory.targets(recipients, senderId);
        if (targets.isEmpty()) {
            return;
        }
        String title = directory.nameOf(senderId);
        String body = properties.isIncludeContent() ? preview(event) : "New message";
        Map<String, Object> data = Map.of(
                "type", "message",
                "chatId", event.path("chatId").asLong(),
                "messageId", event.path("id").asText()
        );
        deliver(targets, title, body, data, "messages", null);
    }

    /** Handles a {@code call.invite} event (the CallEnvelope JSON). */
    public void onCallInvite(byte[] payload) throws IOException {
        JsonNode envelope = mapper.readTree(payload);
        if (!properties.isEnabled()) {
            return;
        }
        JsonNode call = envelope.path("call");
        long callerId = envelope.path("fromUserId").asLong(call.path("initiatorId").asLong());
        List<Long> invited = new ArrayList<>();
        call.path("participants").forEach(participant -> {
            if ("INVITED".equals(participant.path("state").asText()) && participant.path("userId").asLong() != callerId) {
                invited.add(participant.path("userId").asLong());
            }
        });
        if (invited.isEmpty()) {
            return;
        }
        List<PushTarget> targets = directory.targets(invited, callerId);
        if (targets.isEmpty()) {
            return;
        }
        boolean video = "VIDEO".equals(call.path("media").asText());
        Map<String, Object> data = Map.of(
                "type", "call",
                "callId", call.path("id").asText(envelope.path("callId").asText()),
                "chatId", call.path("chatId").asLong()
        );
        deliver(
                targets,
                directory.nameOf(callerId),
                video ? "Incoming video call" : "Incoming voice call",
                data,
                "calls",
                CALL_TTL_SECONDS
        );
    }

    private void deliver(
            List<PushTarget> targets,
            String title,
            String body,
            Map<String, Object> data,
            String channelId,
            Integer ttl
    ) {
        List<ExpoPushClient.PushMessage> messages = new ArrayList<>();
        for (PushTarget target : targets) {
            for (PushTarget.Device device : target.devices()) {
                // Other platforms need their own sender; tokens are stored ahead of it.
                if ("EXPO".equals(device.platform())) {
                    messages.add(new ExpoPushClient.PushMessage(
                            device.token(), title, body, data, channelId, "high", ttl, "default"
                    ));
                }
            }
        }
        if (messages.isEmpty()) {
            return;
        }
        for (String token : expo.send(messages)) {
            try {
                directory.forgetToken(token);
            } catch (Exception ex) {
                // Harmless: Expo will report it again next time.
                log.debug("Could not forget dead push token", ex);
            }
        }
        log.debug("Sent {} push notification(s) on {}", messages.size(), channelId);
    }

    static String preview(JsonNode event) {
        String content = event.path("content").asText("");
        String text = switch (event.path("type").asText("TEXT")) {
            case "IMAGE" -> content.isBlank() ? "📷 Photo" : "📷 " + content;
            case "VIDEO" -> content.isBlank() ? "🎥 Video" : "🎥 " + content;
            case "AUDIO" -> "🎤 Voice message";
            case "FILE" -> "📄 " + (content.isBlank() ? "Document" : content);
            case "CALL" -> "📞 " + (content.isBlank() ? "Call" : content);
            default -> content.isBlank() ? "New message" : content;
        };
        return text.length() > PREVIEW_LIMIT ? text.substring(0, PREVIEW_LIMIT - 1) + "…" : text;
    }
}
