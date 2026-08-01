package com.chitchat.message.ws;

import com.chitchat.common.chat.ChatMembership;
import com.chitchat.common.messaging.Destinations;
import com.chitchat.common.messaging.Subjects;
import io.nats.client.Connection;
import io.nats.client.Dispatcher;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/**
 * Fans NATS subjects out to STOMP destinations.
 *
 * <p>This is what lets the service scale horizontally: every instance
 * subscribes to the same wildcard subjects, and NATS delivers to whichever
 * instance is holding the recipient's WebSocket.
 *
 * <p>Payloads are forwarded as the raw JSON bytes produced by the publisher
 * rather than being deserialized into a DTO and re-serialized. Clients call
 * {@code JSON.parse(message.body)} for every destination.
 */
@Component
public class NatsWebSocketBridge {
    private static final Logger log = LoggerFactory.getLogger(NatsWebSocketBridge.class);

    private final Connection nats;
    private final SimpMessagingTemplate websocket;
    private final ChatMembership membership;
    private final List<Dispatcher> dispatchers = new ArrayList<>();

    public NatsWebSocketBridge(Connection nats, SimpMessagingTemplate websocket, ChatMembership membership) {
        this.nats = nats;
        this.websocket = websocket;
        this.membership = membership;
    }

    @PostConstruct
    void subscribe() {
        // Chat traffic.
        forward(Subjects.MESSAGE_RECEIVE_WILDCARD, subject -> Destinations.messages(Subjects.lastToken(subject)));
        forward(Subjects.READ_WILDCARD, subject -> Destinations.read(Subjects.lastToken(subject)));
        forward(Subjects.TYPING_WILDCARD, subject -> Destinations.typing(Subjects.lastToken(subject)));
        forward(Subjects.USER_STATUS_UPDATE, subject -> Destinations.PRESENCE);

        // Call signaling, produced by call-service.
        forward(Subjects.CALL_SIGNAL_WILDCARD, subject -> Destinations.calls(Subjects.lastToken(subject)));
        forward(Subjects.CALL_STATE_WILDCARD, subject -> Destinations.callState(Subjects.lastToken(subject)));

        // Membership cache invalidation, published by chat-service.
        Dispatcher evictions = nats.createDispatcher(message -> {
            String chatId = new String(message.getData(), StandardCharsets.UTF_8).trim();
            try {
                membership.evict(Long.valueOf(chatId));
            } catch (NumberFormatException ex) {
                log.warn("Ignoring membership invalidation with non-numeric chat id: {}", chatId);
            }
        });
        evictions.subscribe(Subjects.MEMBERSHIP_CHANGED);
        dispatchers.add(evictions);

        log.info("Bridging {} NATS subscriptions to STOMP", dispatchers.size());
    }

    /**
     * Subscribes to {@code subject} and relays each payload to the STOMP
     * destination derived from the subject it arrived on.
     */
    private void forward(String subject, Function<String, String> destinationFor) {
        Dispatcher dispatcher = nats.createDispatcher(message -> {
            try {
                websocket.convertAndSend(
                        destinationFor.apply(message.getSubject()),
                        new String(message.getData(), StandardCharsets.UTF_8)
                );
            } catch (Exception ex) {
                // A single bad frame must not kill the dispatcher thread.
                log.warn("Failed to relay NATS subject {} to STOMP", message.getSubject(), ex);
            }
        });
        dispatcher.subscribe(subject);
        dispatchers.add(dispatcher);
    }

    @PreDestroy
    void unsubscribe() {
        for (Dispatcher dispatcher : dispatchers) {
            try {
                nats.closeDispatcher(dispatcher);
            } catch (Exception ex) {
                log.debug("Dispatcher already closed", ex);
            }
        }
        dispatchers.clear();
    }
}
