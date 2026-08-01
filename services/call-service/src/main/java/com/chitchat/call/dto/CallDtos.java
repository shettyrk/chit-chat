package com.chitchat.call.dto;

import com.chitchat.call.domain.CallEntity;
import com.chitchat.call.domain.CallMedia;
import com.chitchat.call.domain.CallParticipantEntity;
import com.chitchat.call.domain.CallStatus;
import com.chitchat.call.domain.ParticipantState;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.List;

public final class CallDtos {

    private CallDtos() {
    }

    // -- requests ---------------------------------------------------------

    public record StartCallRequest(@NotNull Long chatId, @NotNull CallMedia media) {
    }

    /**
     * One WebRTC signaling message, relayed verbatim to {@code toUserId}.
     *
     * <p>{@code payload} is an opaque {@link JsonNode}: the SDP and ICE shapes
     * are defined by the browser, and the server has no reason to parse them.
     * Keeping it opaque means WebRTC spec changes need no server change.
     */
    public record SignalRequest(
            @NotNull Long toUserId,
            @NotNull SignalType type,
            @NotNull JsonNode payload
    ) {
    }

    public enum SignalType {
        OFFER,
        ANSWER,
        ICE_CANDIDATE,
        /** Sent when a peer adds or removes a track mid-call, e.g. screenshare. */
        RENEGOTIATE
    }

    public record EndCallRequest(String reason) {
    }

    // -- views ------------------------------------------------------------

    public record ParticipantView(Long userId, ParticipantState state, Instant joinedAt, Instant leftAt) {
        public static ParticipantView from(CallParticipantEntity participant) {
            return new ParticipantView(
                    participant.getUserId(),
                    participant.getState(),
                    participant.getJoinedAt(),
                    participant.getLeftAt()
            );
        }
    }

    public record CallView(
            String id,
            Long chatId,
            Long initiatorId,
            CallMedia media,
            CallStatus status,
            Instant startedAt,
            Instant answeredAt,
            Instant endedAt,
            String endReason,
            long durationSeconds,
            List<ParticipantView> participants
    ) {
        public static CallView from(CallEntity call, List<CallParticipantEntity> participants) {
            return new CallView(
                    call.getId(),
                    call.getChatId(),
                    call.getInitiatorId(),
                    call.getMedia(),
                    call.getStatus(),
                    call.getStartedAt(),
                    call.getAnsweredAt(),
                    call.getEndedAt(),
                    call.getEndReason(),
                    call.talkDuration().toSeconds(),
                    participants.stream().map(ParticipantView::from).toList()
            );
        }
    }

    /**
     * What a client receives on {@code /topic/calls/{userId}} and
     * {@code /topic/call-state/{callId}}.
     */
    public record CallEnvelope(
            EnvelopeKind kind,
            String callId,
            Long fromUserId,
            Long toUserId,
            CallView call,
            SignalType signalType,
            JsonNode payload
    ) {
        public static CallEnvelope lifecycle(EnvelopeKind kind, CallView call, Long fromUserId) {
            return new CallEnvelope(kind, call.id(), fromUserId, null, call, null, null);
        }

        public static CallEnvelope signal(
                String callId,
                Long fromUserId,
                Long toUserId,
                SignalType type,
                JsonNode payload
        ) {
            return new CallEnvelope(EnvelopeKind.SIGNAL, callId, fromUserId, toUserId, null, type, payload);
        }
    }

    public enum EnvelopeKind {
        /** Ring the callee. */
        INCOMING_CALL,
        CALL_ACCEPTED,
        CALL_DECLINED,
        CALL_ENDED,
        PARTICIPANT_JOINED,
        PARTICIPANT_LEFT,
        /** Carries SDP or an ICE candidate. */
        SIGNAL
    }

    /** ICE configuration in the exact shape {@code RTCPeerConnection} expects. */
    public record IceServer(List<String> urls, String username, String credential) {
        public static IceServer stun(List<String> urls) {
            return new IceServer(urls, null, null);
        }
    }

    public record IceServersView(List<IceServer> iceServers, Instant expiresAt) {
    }

    public record CallHistoryPage(List<CallView> calls, boolean hasMore) {
    }
}
