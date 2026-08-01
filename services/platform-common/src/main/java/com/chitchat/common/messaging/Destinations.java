package com.chitchat.common.messaging;

/**
 * Canonical STOMP destinations that clients subscribe to.
 *
 * <p>Kept alongside {@link Subjects} so the NATS-to-WebSocket bridge and the
 * subscription authorizer agree on naming.
 */
public final class Destinations {
    public static final String MESSAGES_PREFIX = "/topic/messages/";
    public static final String READ_PREFIX = "/topic/read/";
    public static final String TYPING_PREFIX = "/topic/typing/";
    public static final String PRESENCE = "/topic/presence";
    public static final String CALLS_PREFIX = "/topic/calls/";
    public static final String CALL_STATE_PREFIX = "/topic/call-state/";

    private Destinations() {
    }

    public static String messages(Object userId) {
        return MESSAGES_PREFIX + userId;
    }

    public static String read(Object chatId) {
        return READ_PREFIX + chatId;
    }

    public static String typing(Object chatId) {
        return TYPING_PREFIX + chatId;
    }

    /** Per-user call signaling channel. */
    public static String calls(Object userId) {
        return CALLS_PREFIX + userId;
    }

    /** Per-call state channel, shared by every participant. */
    public static String callState(Object callId) {
        return CALL_STATE_PREFIX + callId;
    }
}
