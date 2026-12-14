package com.chitchat.common.messaging;

import java.util.List;

/**
 * JetStream stream layout.
 *
 * <p>Persisting every subject would be wrong. Typing indicators, presence and
 * the per-recipient message fan-out are all correctly at-most-once: a client
 * that missed a frame reconnects and re-reads state over REST, so a dropped
 * message costs nothing. Paying for disk and acks on those subjects would add
 * latency to the hottest path in the system for no benefit.
 *
 * <p>The subjects below are different. They drive push notifications, and a
 * notification-service that was down while a message was sent has no way to
 * discover it afterwards — the push is simply never sent, and the user never
 * learns they were messaged. A durable consumer lets the service resume from
 * where it stopped.
 */
public final class EventStreams {

    /** Stream capturing the events notification-service must not miss. */
    public static final String NOTIFICATIONS = "CHAT_NOTIFICATIONS";

    /** Durable consumer name used by notification-service. */
    public static final String NOTIFICATION_CONSUMER = "notification-worker";

    /** Subjects captured by {@link #NOTIFICATIONS}. */
    public static final List<String> NOTIFICATION_SUBJECTS = List.of(
            Subjects.MESSAGE_SEND,
            Subjects.CALL_INVITE
    );

    private EventStreams() {
    }

    /**
     * Whether a publish to {@code subject} should go through JetStream and wait
     * for a persistence ack, rather than being a fire-and-forget core publish.
     */
    public static boolean isPersisted(String subject) {
        return NOTIFICATION_SUBJECTS.contains(subject);
    }
}
