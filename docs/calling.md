# Calling

Voice and video are peer-to-peer WebRTC. The server is a **signaling relay and
authorization point** — media never passes through it.

## Why P2P rather than an SFU

| | Mesh P2P (this) | SFU |
| --- | --- | --- |
| Server bandwidth | none | all media |
| 1:1 quality | best possible | one extra hop |
| Group limit | ~4 | 50+ |
| Recording, simulcast | no | yes |
| Extra infrastructure | STUN/TURN only | a media server |

For 1:1 and small groups, mesh is strictly better: lower latency, no server
bandwidth cost, and nothing extra to operate. Each participant uploads one
stream *per peer*, so a 4-way video call means 3 uploads — that is the ceiling,
and it is why `chitchat.call.max-participants` defaults to 4.

Moving to an SFU later means replacing `packages/call-sdk` and adding a media
server. The signaling API and call lifecycle would not change.

## Components

| Piece | Role |
| --- | --- |
| `call-service` | Call lifecycle, participant authorization, signal relay, TURN credentials |
| `message-service` | Owns the single STOMP endpoint; bridges `call.*` NATS subjects to clients |
| `coturn` | STUN (find your public address) and TURN (relay when direct fails) |
| `packages/call-sdk` | Peer connections, perfect negotiation, call state machine — shared by both clients |

Signaling deliberately rides the **existing** WebSocket rather than opening a
second one: clients already hold a STOMP connection for chat, and a call must
work the instant it arrives.

## Call flow

```
Alice                        call-service                      Bob
  │                                │                            │
  ├─ POST /api/calls ─────────────▶│                            │
  │   {chatId, media}              │ status=RINGING             │
  │                                │ participants persisted     │
  │◀──────────── CallView ─────────┤                            │
  │                                ├─ call.signal.{bob} ───────▶│  INCOMING_CALL
  │                                ├─ call.invite ─────────────▶│  (push for offline devices)
  │                                │                            │
  │                                │◀── POST /accept ───────────┤
  │                                │ status=ACTIVE              │
  │◀─ CALL_ACCEPTED ───────────────┤─── CALL_ACCEPTED ─────────▶│
  │                                │                            │
  ├─ POST /signal {OFFER} ────────▶│─── call.signal.{bob} ─────▶│
  │◀─ call.signal.{alice} ─────────│◀── POST /signal {ANSWER} ──┤
  ├─ POST /signal {ICE} ──────────▶│─── call.signal.{bob} ─────▶│
  │                                │                            │
  │◀═══════════ media flows directly, P2P ════════════════════▶│
  │                                │                            │
  ├─ POST /end ───────────────────▶│ status=ENDED               │
  │◀─ CALL_ENDED ──────────────────┤─── CALL_ENDED ────────────▶│
  │                                ├─ POST /internal/call-log ──▶ message-service
  │                                │   (call appears in the chat timeline)
```

### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/calls/ice-servers` | STUN + freshly minted TURN credentials |
| `POST` | `/api/calls` | Start a call; rings every other chat member |
| `POST` | `/api/calls/{id}/accept` | Join |
| `POST` | `/api/calls/{id}/decline` | Reject |
| `POST` | `/api/calls/{id}/end` | Leave; the call ends when fewer than two remain |
| `POST` | `/api/calls/{id}/signal` | Relay one SDP or ICE payload to one peer (202) |
| `GET` | `/api/calls` | Call history, optionally scoped to a chat |

### STOMP destinations

| Destination | Contents | Who may subscribe |
| --- | --- | --- |
| `/topic/calls/{userId}` | Invites and relayed SDP/ICE | That user only |
| `/topic/call-state/{callId}` | Lifecycle updates | Rows in `call_participants` |

Subscription authorization is **deny by default** in
`StompAuthChannelInterceptor`: a destination that is not explicitly matched is
rejected.

## Perfect negotiation

Both peers publish their tracks, so both fire `onnegotiationneeded` and both
produce an offer. That collision ("glare") is expected and resolved by the
[perfect negotiation pattern](https://w3c.github.io/webrtc-pc/#perfect-negotiation-example)
in `packages/call-sdk/src/peer.ts`.

Politeness is derived from user ids — the higher id is polite and yields. This
is deterministic and needs no extra round trip. The impolite peer ignores the
colliding offer; the polite one rolls back and accepts it.

This is what makes mid-call renegotiation safe: starting a screen share or
toggling a camera can happen from either side at any moment.

ICE candidates that arrive before the remote description is set are queued
rather than dropped — adding one early throws, and discarding it loses a
connectivity path.

## TURN credentials

coturn runs with `use-auth-secret`. `call-service` shares that secret and mints
short-lived credentials:

```
username = "<expiryEpochSeconds>:<userId>"
password = base64(HMAC-SHA1(TURN_SECRET, username))
```

coturn recomputes the HMAC to verify, so no per-user password is ever stored and
a leaked credential expires on its own. Clients fetch `/api/calls/ice-servers`
immediately before creating a peer connection — a value cached at app start will
eventually stop working.

## Operational notes

- **TURN is required in production.** Symmetric NAT affects roughly 10–20% of
  connections and those calls simply fail without a relay.
- **`TURN_EXTERNAL_IP` must be the public IP.** On a cloud VM with a private NIC,
  coturn otherwise advertises the private address and relaying silently breaks.
  `validate-prod-env.sh` warns when this looks like a private range.
- **Open the relay port range** (`TURN_MIN_PORT`–`TURN_MAX_PORT`, UDP) in the
  cloud firewall, not just 3478. A blocked range is the single most common cause
  of "the call connects then goes silent".
- **The web app needs a secure context.** `getUserMedia` is unavailable over
  plain HTTP on anything but localhost; the UI disables the call buttons and
  explains why rather than failing at the prompt.
- **Stale calls are swept.** `CallSweeper` marks unanswered calls MISSED after
  `ring-timeout` and closes calls exceeding `max-duration`. Without it a client
  that force-quits would leave a row RINGING forever and block future calls in
  that chat.

## Not implemented

- Screen sharing on mobile (needs a foreground service on Android and a
  Broadcast Upload Extension on iOS)
- CallKit / ConnectionService native incoming-call UI
- Push-triggered wakeup for a backgrounded callee — `notification-service`
  consumes `call.invite` but currently only logs; wiring FCM/APNs VoIP pushes is
  the remaining step
- Call recording (needs an SFU)
