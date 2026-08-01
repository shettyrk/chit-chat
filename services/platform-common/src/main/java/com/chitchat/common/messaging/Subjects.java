package com.chitchat.common.messaging;

/**
 * Canonical NATS subject names.
 *
 * <p>These strings are the contract between publishers and subscribers across
 * services, so they live in one place rather than being spelled out at each
 * call site.
 */
public final class Subjects {
    /** Fan-in subject carrying every message that is sent. */
    public static final String MESSAGE_SEND = "chat.message.send";

    /** Per-recipient delivery subject. */
    public static final String MESSAGE_RECEIVE_PREFIX = "chat.message.receive.";
    public static final String MESSAGE_RECEIVE_WILDCARD = MESSAGE_RECEIVE_PREFIX + "*";

    /** Per-chat read-receipt subject. */
    public static final String READ_PREFIX = "chat.read.";
    public static final String READ_WILDCARD = READ_PREFIX + "*";

    /** Per-chat typing-indicator subject. */
    public static final String TYPING_PREFIX = "chat.typing.";
    public static final String TYPING_WILDCARD = TYPING_PREFIX + "*";

    /** Presence updates for all users. */
    public static final String USER_STATUS_UPDATE = "user.status.update";

    /** Per-recipient call signaling (offer, answer, ICE candidate). */
    public static final String CALL_SIGNAL_PREFIX = "call.signal.";
    public static final String CALL_SIGNAL_WILDCARD = CALL_SIGNAL_PREFIX + "*";

    /** Per-call lifecycle transitions (ringing, accepted, ended). */
    public static final String CALL_STATE_PREFIX = "call.state.";
    public static final String CALL_STATE_WILDCARD = CALL_STATE_PREFIX + "*";

    /** Fan-in subject for call events that notification-service consumes. */
    public static final String CALL_INVITE = "call.invite";

    /**
     * Published by chat-service whenever a chat's membership changes. Services
     * that cache membership subscribe to this to evict stale entries rather
     * than waiting for the cache TTL.
     */
    public static final String MEMBERSHIP_CHANGED = "chat.membership.changed";

    private Subjects() {
    }

    public static String messageReceive(Object userId) {
        return MESSAGE_RECEIVE_PREFIX + userId;
    }

    public static String read(Object chatId) {
        return READ_PREFIX + chatId;
    }

    public static String typing(Object chatId) {
        return TYPING_PREFIX + chatId;
    }

    public static String callSignal(Object userId) {
        return CALL_SIGNAL_PREFIX + userId;
    }

    public static String callState(Object callId) {
        return CALL_STATE_PREFIX + callId;
    }

    /** Returns the trailing token of a dot-delimited subject, e.g. the user id. */
    public static String lastToken(String subject) {
        return subject.substring(subject.lastIndexOf('.') + 1);
    }
}
