package com.chitchat.notification;

import com.chitchat.common.config.ChitChatProperties;
import com.chitchat.common.messaging.EventStreams;
import com.chitchat.common.messaging.Subjects;
import com.chitchat.notification.push.PushNotifier;
import io.nats.client.Connection;
import io.nats.client.Dispatcher;
import io.nats.client.JetStream;
import io.nats.client.Message;
import io.nats.client.PushSubscribeOptions;
import io.nats.client.api.AckPolicy;
import io.nats.client.api.ConsumerConfiguration;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Consumes message and call events and decides what to push.
 *
 * <p>Still a logging sink — this is the seam where FCM/APNs delivery goes: look
 * up the recipient's presence, and if they are offline, send a push. Call
 * invites in particular need a high-priority/VoIP push so the callee's device
 * wakes up and can display the incoming call.
 *
 * <p>What changed is the subscription underneath. These were core NATS
 * subscriptions, which are at-most-once and only deliver to whoever is
 * connected at that instant: a restart or a crash meant every push in that
 * window was lost, silently and unrecoverably, because nothing else in the
 * system will ever mention that message again. They are now durable JetStream
 * consumers, so the service resumes from the last event it acknowledged.
 *
 * <p>Messages are acknowledged only after handling succeeds. A handler that
 * throws leaves the event unacknowledged, and JetStream redelivers it after
 * {@link #ACK_WAIT} — which is the behaviour a real push integration needs when
 * FCM is briefly unreachable.
 */
@Component
public class NotificationSubscriber {
    private static final Logger log = LoggerFactory.getLogger(NotificationSubscriber.class);

    /** How long JetStream waits for an ack before redelivering. */
    private static final Duration ACK_WAIT = Duration.ofSeconds(30);

    /** Attempts before an event is treated as poison and dropped. */
    private static final int MAX_DELIVER = 5;

    private final Connection nats;
    private final PushNotifier pushes;
    private final boolean durable;
    private final List<Dispatcher> dispatchers = new ArrayList<>();

    public NotificationSubscriber(Connection nats, PushNotifier pushes, ChitChatProperties properties) {
        this.nats = nats;
        this.pushes = pushes;
        this.durable = properties.getNats().getJetstream().isEnabled();
    }

    @PostConstruct
    void subscribe() throws Exception {
        if (durable) {
            // Separate consumers per subject, not one over the whole stream: a
            // backlog of message pushes must not delay a call invite, which is
            // only useful while the caller is still waiting.
            subscribeDurable(Subjects.MESSAGE_SEND, "message");
            subscribeDurable(Subjects.CALL_INVITE, "call");
            log.info("Notification subscriber listening on {} durable JetStream consumers", dispatchers.size());
        } else {
            subscribeCore(Subjects.MESSAGE_SEND, "message");
            subscribeCore(Subjects.CALL_INVITE, "call");
            log.warn(
                    "JetStream is disabled: notification events are at-most-once and pushes "
                            + "will be lost while this service is down"
            );
        }
    }

    private void subscribeDurable(String subject, String kind) throws Exception {
        JetStream jetStream = nats.jetStream();
        String consumer = EventStreams.NOTIFICATION_CONSUMER + "-" + kind;

        PushSubscribeOptions options = PushSubscribeOptions.builder()
                .stream(EventStreams.NOTIFICATIONS)
                .durable(consumer)
                // Lets several notification-service instances share the consumer,
                // so each event is handled once across the deployment.
                .deliverGroup(consumer)
                .configuration(ConsumerConfiguration.builder()
                        .filterSubject(subject)
                        .ackPolicy(AckPolicy.Explicit)
                        .ackWait(ACK_WAIT)
                        .maxDeliver(MAX_DELIVER)
                        .build())
                .build();

        Dispatcher dispatcher = nats.createDispatcher();
        // autoAck false: acking is the handler's job, once the work succeeded.
        jetStream.subscribe(subject, consumer, dispatcher, message -> handleDurable(message, kind), false, options);
        dispatchers.add(dispatcher);
    }

    private void subscribeCore(String subject, String kind) {
        Dispatcher dispatcher = nats.createDispatcher(message -> {
            try {
                handle(message, kind);
            } catch (Exception ex) {
                log.warn("Failed to handle {} notification", kind, ex);
            }
        });
        dispatcher.subscribe(subject);
        dispatchers.add(dispatcher);
    }

    private void handleDurable(Message message, String kind) {
        try {
            handle(message, kind);
            message.ack();
        } catch (Exception ex) {
            log.warn("Failed to handle {} notification; leaving it for redelivery", kind, ex);
            try {
                // Explicit nak redelivers immediately rather than after ACK_WAIT.
                message.nak();
            } catch (Exception nakFailure) {
                log.debug("Could not nak {} notification", kind, nakFailure);
            }
        }
    }

    private void handle(Message message, String kind) throws Exception {
        if ("call".equals(kind)) {
            pushes.onCallInvite(message.getData());
        } else {
            pushes.onMessage(message.getData());
        }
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
