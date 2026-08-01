package com.chitchat.call.api;

import com.chitchat.call.dto.CallDtos;
import com.chitchat.call.service.CallService;
import com.chitchat.call.service.TurnCredentialService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpStatus;

/**
 * Call control plane.
 *
 * <p>Media never passes through here — only call state and the SDP/ICE messages
 * peers use to find each other.
 */
@RestController
@RequestMapping("/api/calls")
public class CallController {
    private final CallService calls;
    private final TurnCredentialService turn;

    public CallController(CallService calls, TurnCredentialService turn) {
        this.calls = calls;
        this.turn = turn;
    }

    /**
     * ICE servers with freshly minted, expiring TURN credentials.
     *
     * <p>Clients fetch this immediately before creating an
     * {@code RTCPeerConnection}, not once at startup, because credentials expire.
     */
    @GetMapping("/ice-servers")
    public CallDtos.IceServersView iceServers(@RequestHeader("X-User-Id") Long currentUserId) {
        return turn.iceServersFor(currentUserId);
    }

    @PostMapping
    public CallDtos.CallView start(
            @RequestHeader("X-User-Id") Long currentUserId,
            @Valid @RequestBody CallDtos.StartCallRequest request
    ) {
        return calls.start(currentUserId, request);
    }

    @GetMapping("/{callId}")
    public CallDtos.CallView get(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("callId") String callId
    ) {
        return calls.get(currentUserId, callId);
    }

    @PostMapping("/{callId}/accept")
    public CallDtos.CallView accept(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("callId") String callId
    ) {
        return calls.accept(currentUserId, callId);
    }

    @PostMapping("/{callId}/decline")
    public CallDtos.CallView decline(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("callId") String callId
    ) {
        return calls.decline(currentUserId, callId);
    }

    @PostMapping("/{callId}/end")
    public CallDtos.CallView end(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("callId") String callId,
            @RequestBody(required = false) CallDtos.EndCallRequest request
    ) {
        return calls.end(currentUserId, callId, request == null ? null : request.reason());
    }

    /**
     * Relays one SDP offer/answer or ICE candidate to a peer.
     *
     * <p>Returns 202: the payload is handed to NATS, and delivery to the peer is
     * asynchronous.
     */
    @PostMapping("/{callId}/signal")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void signal(
            @RequestHeader("X-User-Id") Long currentUserId,
            @PathVariable("callId") String callId,
            @Valid @RequestBody CallDtos.SignalRequest request
    ) {
        calls.relaySignal(currentUserId, callId, request);
    }

    /** Call history, either across all chats or scoped to one. */
    @GetMapping
    public CallDtos.CallHistoryPage history(
            @RequestHeader("X-User-Id") Long currentUserId,
            @RequestParam(value = "chatId", required = false) Long chatId,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "30") int size
    ) {
        return calls.history(currentUserId, chatId, page, size);
    }
}
