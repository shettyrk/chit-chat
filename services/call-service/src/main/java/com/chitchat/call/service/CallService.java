package com.chitchat.call.service;

import com.chitchat.call.config.CallProperties;
import com.chitchat.call.domain.CallEntity;
import com.chitchat.call.domain.CallParticipantEntity;
import com.chitchat.call.domain.CallParticipantRepository;
import com.chitchat.call.domain.CallRepository;
import com.chitchat.call.domain.CallStatus;
import com.chitchat.call.domain.ParticipantState;
import com.chitchat.call.dto.CallDtos;
import com.chitchat.common.chat.ChatMembership;
import com.chitchat.common.json.JsonCodec;
import com.chitchat.common.messaging.Subjects;
import io.nats.client.Connection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Call lifecycle and WebRTC signaling relay.
 *
 * <p>The server never touches media. It authorizes participants, tracks call
 * state, and forwards opaque SDP and ICE payloads between peers over NATS.
 * Media flows directly peer-to-peer, falling back to the TURN relay when no
 * direct path exists.
 *
 * <p>Signaling reaches clients on {@code /topic/calls/{userId}}, which
 * message-service bridges from {@code call.signal.{userId}}, so clients keep a
 * single WebSocket.
 */
@Service
public class CallService {
    private static final Logger log = LoggerFactory.getLogger(CallService.class);

    private final CallRepository calls;
    private final CallParticipantRepository participants;
    private final ChatMembership membership;
    private final CallLogClient callLog;
    private final CallProperties properties;
    private final JsonCodec json;
    private final Connection nats;

    public CallService(
            CallRepository calls,
            CallParticipantRepository participants,
            ChatMembership membership,
            CallLogClient callLog,
            CallProperties properties,
            JsonCodec json,
            Connection nats
    ) {
        this.calls = calls;
        this.participants = participants;
        this.membership = membership;
        this.callLog = callLog;
        this.properties = properties;
        this.json = json;
        this.nats = nats;
    }

    // -- lifecycle --------------------------------------------------------

    /** Starts a call and rings every other member of the chat. */
    @Transactional
    public CallDtos.CallView start(Long callerId, CallDtos.StartCallRequest request) {
        requireMember(request.chatId(), callerId);

        List<Long> calleeIds = membership.recipients(request.chatId(), callerId);
        if (calleeIds.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nobody else is in this chat");
        }
        int total = calleeIds.size() + 1;
        if (total > properties.getMaxParticipants()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Mesh calls support at most " + properties.getMaxParticipants() + " participants"
            );
        }
        if (calls.countLiveCallsInChat(request.chatId()) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A call is already in progress in this chat");
        }

        CallEntity call = new CallEntity();
        call.setId(UUID.randomUUID().toString());
        call.setChatId(request.chatId());
        call.setInitiatorId(callerId);
        call.setMedia(request.media());
        call.setStatus(CallStatus.RINGING);
        calls.save(call);

        List<CallParticipantEntity> rows = new ArrayList<>();
        rows.add(participant(call.getId(), callerId, ParticipantState.JOINED, Instant.now()));
        for (Long calleeId : calleeIds) {
            rows.add(participant(call.getId(), calleeId, ParticipantState.INVITED, null));
        }
        // Persisted before the invite is published so the STOMP subscription
        // authorizer in message-service can already see them.
        participants.saveAll(rows);

        CallDtos.CallView view = CallDtos.CallView.from(call, rows);
        CallDtos.CallEnvelope invite =
                CallDtos.CallEnvelope.lifecycle(CallDtos.EnvelopeKind.INCOMING_CALL, view, callerId);

        byte[] payload = json.bytes(invite);
        for (Long calleeId : calleeIds) {
            nats.publish(Subjects.callSignal(calleeId), payload);
        }
        // notification-service turns this into a high-priority push so a
        // backgrounded device still rings.
        nats.publish(Subjects.CALL_INVITE, payload);

        log.info("Call {} started by {} in chat {} ({})",
                call.getId(), callerId, request.chatId(), request.media());
        return view;
    }

    @Transactional
    public CallDtos.CallView accept(Long userId, String callId) {
        CallEntity call = requireLiveCall(callId);
        CallParticipantEntity participant = requireParticipant(callId, userId);

        if (participant.getState() == ParticipantState.JOINED) {
            return view(call);
        }
        participant.setState(ParticipantState.JOINED);
        participant.setJoinedAt(Instant.now());
        participants.save(participant);

        if (call.getStatus() == CallStatus.RINGING) {
            call.setStatus(CallStatus.ACTIVE);
            call.setAnsweredAt(Instant.now());
            calls.save(call);
        }

        CallDtos.CallView view = view(call);
        broadcast(CallDtos.EnvelopeKind.CALL_ACCEPTED, view, userId);
        return view;
    }

    @Transactional
    public CallDtos.CallView decline(Long userId, String callId) {
        CallEntity call = requireLiveCall(callId);
        CallParticipantEntity participant = requireParticipant(callId, userId);

        participant.setState(ParticipantState.DECLINED);
        participant.setLeftAt(Instant.now());
        participants.save(participant);

        // In a 1:1 call a decline ends the call outright.
        if (!anyoneStillReachable(callId)) {
            return finish(call, CallStatus.DECLINED, "declined", userId);
        }

        CallDtos.CallView view = view(call);
        broadcast(CallDtos.EnvelopeKind.CALL_DECLINED, view, userId);
        return view;
    }

    /**
     * Leaves the call. The call itself ends once fewer than two participants
     * remain connected.
     */
    @Transactional
    public CallDtos.CallView end(Long userId, String callId, String reason) {
        CallEntity call = calls.findById(callId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Call not found"));
        if (call.getStatus().isTerminal()) {
            return view(call);
        }
        CallParticipantEntity participant = requireParticipant(callId, userId);
        participant.setState(ParticipantState.LEFT);
        participant.setLeftAt(Instant.now());
        participants.save(participant);

        long remaining = participants.countByCallIdAndState(callId, ParticipantState.JOINED);
        if (remaining < 2) {
            CallStatus finalStatus = call.getAnsweredAt() == null ? CallStatus.MISSED : CallStatus.ENDED;
            return finish(call, finalStatus, reason == null ? "hangup" : reason, userId);
        }

        CallDtos.CallView view = view(call);
        broadcast(CallDtos.EnvelopeKind.PARTICIPANT_LEFT, view, userId);
        return view;
    }

    // -- signaling --------------------------------------------------------

    /**
     * Relays one SDP or ICE payload to a single peer.
     *
     * <p>Both ends are verified to be participants of a live call, so the
     * signaling channel cannot be used to push arbitrary payloads at arbitrary
     * users.
     */
    @Transactional(readOnly = true)
    public void relaySignal(Long fromUserId, String callId, CallDtos.SignalRequest request) {
        CallEntity call = requireLiveCall(callId);
        requireParticipant(callId, fromUserId);

        if (fromUserId.equals(request.toUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot signal yourself");
        }
        requireParticipant(callId, request.toUserId());

        CallDtos.CallEnvelope envelope = CallDtos.CallEnvelope.signal(
                call.getId(), fromUserId, request.toUserId(), request.type(), request.payload()
        );
        nats.publish(Subjects.callSignal(request.toUserId()), json.bytes(envelope));
    }

    // -- queries ----------------------------------------------------------

    @Transactional(readOnly = true)
    public CallDtos.CallView get(Long userId, String callId) {
        CallEntity call = calls.findById(callId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Call not found"));
        requireParticipant(callId, userId);
        return view(call);
    }

    @Transactional(readOnly = true)
    public CallDtos.CallHistoryPage history(Long userId, Long chatId, int page, int size) {
        int pageSize = Math.clamp(size, 1, 100);
        PageRequest request = PageRequest.of(Math.max(page, 0), pageSize);

        Slice<CallEntity> slice;
        if (chatId == null) {
            slice = calls.findByParticipant(userId, request);
        } else {
            requireMember(chatId, userId);
            slice = calls.findByChatIdOrderByStartedAtDesc(chatId, request);
        }

        List<CallEntity> found = slice.getContent();
        if (found.isEmpty()) {
            return new CallDtos.CallHistoryPage(List.of(), false);
        }
        // One query for all participants rather than one per call.
        List<CallParticipantEntity> allParticipants =
                participants.findByCallIdIn(found.stream().map(CallEntity::getId).toList());

        List<CallDtos.CallView> views = found.stream()
                .map(call -> CallDtos.CallView.from(
                        call,
                        allParticipants.stream()
                                .filter(participant -> participant.getCallId().equals(call.getId()))
                                .toList()
                ))
                .toList();
        return new CallDtos.CallHistoryPage(views, slice.hasNext());
    }

    // -- sweeps -----------------------------------------------------------

    /** Marks calls that rang past the timeout as missed. */
    @Transactional
    public int expireRingingCalls() {
        Instant cutoff = Instant.now().minus(properties.getRingTimeout());
        List<CallEntity> stale = calls.findByStatusAndStartedAtBefore(CallStatus.RINGING, cutoff);
        for (CallEntity call : stale) {
            finish(call, CallStatus.MISSED, "no answer", null);
        }
        return stale.size();
    }

    /** Closes calls that exceeded the hard duration ceiling. */
    @Transactional
    public int expireLongRunningCalls() {
        Instant cutoff = Instant.now().minus(properties.getMaxDuration());
        List<CallEntity> stale = calls.findByStatusAndAnsweredAtBefore(CallStatus.ACTIVE, cutoff);
        for (CallEntity call : stale) {
            finish(call, CallStatus.ENDED, "maximum duration reached", null);
        }
        return stale.size();
    }

    // -- helpers ----------------------------------------------------------

    private CallDtos.CallView finish(CallEntity call, CallStatus status, String reason, Long actorId) {
        call.setStatus(status);
        call.setEndedAt(Instant.now());
        call.setEndReason(reason);
        calls.save(call);

        Instant now = Instant.now();
        List<CallParticipantEntity> rows = participants.findByCallId(call.getId());
        for (CallParticipantEntity participant : rows) {
            if (participant.getState() == ParticipantState.JOINED
                    || participant.getState() == ParticipantState.INVITED
                    || participant.getState() == ParticipantState.RINGING) {
                participant.setState(ParticipantState.LEFT);
                participant.setLeftAt(now);
            }
        }
        participants.saveAll(rows);

        CallDtos.CallView view = CallDtos.CallView.from(call, rows);
        broadcast(CallDtos.EnvelopeKind.CALL_ENDED, view, actorId);
        callLog.record(view);

        log.info("Call {} finished as {} ({})", call.getId(), status, reason);
        return view;
    }

    /**
     * Publishes to the shared call-state topic and to each participant's own
     * channel, so a client that has not subscribed to the call topic yet (it is
     * still showing the incoming-call screen) still gets the update.
     */
    private void broadcast(CallDtos.EnvelopeKind kind, CallDtos.CallView view, Long actorId) {
        CallDtos.CallEnvelope envelope = CallDtos.CallEnvelope.lifecycle(kind, view, actorId);
        byte[] payload = json.bytes(envelope);

        nats.publish(Subjects.callState(view.id()), payload);
        for (CallDtos.ParticipantView participant : view.participants()) {
            nats.publish(Subjects.callSignal(participant.userId()), payload);
        }
    }

    private CallDtos.CallView view(CallEntity call) {
        return CallDtos.CallView.from(call, participants.findByCallId(call.getId()));
    }

    private CallParticipantEntity participant(String callId, Long userId, ParticipantState state, Instant joinedAt) {
        CallParticipantEntity participant = new CallParticipantEntity();
        participant.setCallId(callId);
        participant.setUserId(userId);
        participant.setState(state);
        participant.setJoinedAt(joinedAt);
        return participant;
    }

    /**
     * True while the call can still become a conversation, i.e. at least two
     * people are connected or could still pick up. A 1:1 decline drops this to
     * one and ends the call; in a group, remaining invitees keep it ringing.
     */
    private boolean anyoneStillReachable(String callId) {
        return participants.findByCallId(callId).stream()
                .filter(participant -> switch (participant.getState()) {
                    case INVITED, RINGING, JOINED -> true;
                    case LEFT, DECLINED -> false;
                })
                .count() >= 2;
    }

    private CallEntity requireLiveCall(String callId) {
        CallEntity call = calls.findById(callId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Call not found"));
        if (call.getStatus().isTerminal()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Call has already ended");
        }
        return call;
    }

    private CallParticipantEntity requireParticipant(String callId, Long userId) {
        return participants.findByCallIdAndUserId(callId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a participant in this call"));
    }

    private void requireMember(Long chatId, Long userId) {
        if (!membership.isMember(chatId, userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chat membership required");
        }
    }
}
