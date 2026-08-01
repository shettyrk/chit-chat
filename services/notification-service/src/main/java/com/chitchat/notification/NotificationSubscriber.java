package com.chitchat.notification;

import com.chitchat.common.messaging.Subjects;
import io.nats.client.Connection;
import io.nats.client.Dispatcher;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Consumes message and call events and decides what to push.
 *
 * <p>Currently a logging sink. This is the seam where FCM/APNs delivery goes:
 * look up the recipient's presence, and if they are offline, send a push. Call
 * invites in particular need a high-priority/VoIP push so the callee's device
 * wakes up and can display the incoming call.
 */
@Component
public class NotificationSubscriber {
    private static final Logger log = LoggerFactory.getLogger(NotificationSubscriber.class);

    private final Connection nats;
    private final List<Dispatcher> dispatchers = new ArrayList<>();

    public NotificationSubscriber(Connection nats) {
        this.nats = nats;
    }

    @PostConstruct
    void subscribe() {
        subscribeTo(Subjects.MESSAGE_SEND, "message");
        // Call invites are the latency-critical case: the callee may have the
        // app backgrounded and only a push will bring the call screen up.
        subscribeTo(Subjects.CALL_INVITE, "call");
        log.info("Notification subscriber listening on {} subjects", dispatchers.size());
    }

    private void subscribeTo(String subject, String kind) {
        Dispatcher dispatcher = nats.createDispatcher(message -> {
            try {
                log.info(
                        "{} notification candidate from {}: {}",
                        kind,
                        message.getSubject(),
                        new String(message.getData(), StandardCharsets.UTF_8)
                );
            } catch (Exception ex) {
                log.warn("Failed to handle {} notification", kind, ex);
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
