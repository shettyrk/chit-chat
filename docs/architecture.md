# Architecture

## Shape

```
                    ┌────────────┐
   web / mobile ───▶│   Caddy    │  TLS
                    └─────┬──────┘
                          ▼
                    ┌────────────┐
                    │api-gateway │  verifies JWT, sets X-User-Id, rate-limits OTP
                    └─────┬──────┘
     ┌────────────┬───────┼────────┬─────────────┬──────────────┐
     ▼            ▼       ▼        ▼             ▼              ▼
  user-svc     chat-svc  message-svc  call-svc  presence-svc  notification-svc
     │            │       │  ▲         │           │              ▲
     └────────────┴───────┤  │         │           │              │
                  MySQL   │  └── STOMP │           │              │
                          │            │           │              │
                          └──────── NATS ──────────┴──────────────┘
```

- **api-gateway** is the only entry point. It strips any inbound `X-User-Id`,
  verifies the JWT, and re-sets the header from the token subject. Downstream
  services trust that header precisely because nothing else can set it.
- **NATS** carries every cross-service event. Each service subscribes to
  wildcard subjects, so any instance can serve any user's connection — that is
  what makes the services horizontally scalable. Most subjects are core NATS
  (at-most-once); the two that drive push notifications are persisted in
  JetStream. See [Event delivery](#event-delivery).
- **message-service owns the single STOMP endpoint.** It bridges NATS subjects
  to WebSocket destinations for chat, presence *and* calls, so a client holds one
  socket rather than one per feature.

## Why the shared TypeScript packages exist

`apps/web` and `apps/mobile` previously each had their own copy of the URL
helpers, chat sorting, STOMP wiring and API calls, and the copies had drifted.
Now:

| Package | Contains | Consumed by |
| --- | --- | --- |
| `shared-types` | Wire contracts mirrored 1:1 from the Java DTOs | both apps, both other packages |
| `api-client` | Typed REST methods + reconnecting STOMP client | both apps |
| `call-sdk` | Peer connections, perfect negotiation, call state machine | both apps |

When a Java record changes, updating `shared-types` makes the compiler point at
every affected call site in both clients. That is the entire reason the package
exists.

`call-sdk` is platform-agnostic: it takes a `WebRtcAdapter`, which the web app
implements with browser APIs and the mobile app with `react-native-webrtc`. The
call state machine (`CallController`) is identical on both.

## Data ownership

Services share one MySQL database but own disjoint tables. Each runs its own
Flyway migrations against its own `flyway_history_*` table.

| Service | Tables |
| --- | --- |
| user-service | `users`, `user_saved_contacts`, `user_blocked_users`, `user_reports`, `user_refresh_tokens` |
| chat-service | `chats`, `chat_members`, `chat_admins` |
| message-service | `messages`, `message_status`, `message_outbox` |
| call-service | `calls`, `call_participants` |

Two tables are read across boundaries and are effectively cross-service
contracts:

- `chat_members` — message-service and call-service both read it to authorize
  access. Cached in-process for 60s and evicted eagerly when chat-service
  publishes `chat.membership.changed`.
- `call_participants` — message-service reads it to authorize
  `/topic/call-state/{callId}` subscriptions.

A shared database is a deliberate trade-off for a single-VM deployment. Splitting
into per-service databases means replacing those reads with API calls or events.

## NATS subjects

| Subject | Publisher | Consumer |
| --- | --- | --- |
| `chat.message.send` | message-service | notification-service |
| `chat.message.receive.{userId}` | message-service | message-service → STOMP |
| `chat.read.{chatId}` | message-service | message-service → STOMP |
| `chat.typing.{chatId}` | presence-service | message-service → STOMP |
| `user.status.update` | presence-service | message-service → STOMP |
| `chat.membership.changed` | chat-service | message-service (cache eviction) |
| `call.signal.{userId}` | call-service | message-service → STOMP |
| `call.state.{callId}` | call-service | message-service → STOMP |
| `call.invite` | call-service | notification-service |

Names live in one place: `Subjects` and `Destinations` in `platform-common`,
mirrored by `Destinations` in `shared-types`.

## Event delivery

Anything that writes to the database and then announces the change publishes
through a **transactional outbox**, not directly to NATS.

`MessageService` used to call `nats.publish(...)` from inside its
`@Transactional` method — its own comment claimed this happened after the
transaction, which was not what the code did. Two failures followed from it: a
commit that failed after the publish left every subscriber holding a message
that does not exist, and a process that died after the commit dropped the
notification entirely.

Now events are written to `message_outbox` in the same transaction as the
message, and `OutboxRelay` publishes them afterwards:

- **`OutboxPublisher`** inserts the row and registers an after-commit hook.
- **`OutboxRelay`** drains on that hook, so the happy path adds no latency, and
  again every 2s, which is what recovers rows orphaned by a crashed instance.
- Claims use `SELECT … FOR UPDATE SKIP LOCKED`, so every instance can drain
  concurrently. Batches may therefore reach NATS slightly out of id order;
  clients sort by `createdAt` and reconcile by message id, so it is not visible.

Delivery is consequently **at-least-once** — a publish whose confirmation is
lost is retried. Clients must key on message id, which both apps already do.

### What is persisted, and what is not

| Subjects | Transport | Why |
| --- | --- | --- |
| `chat.message.send`, `call.invite` | JetStream (`CHAT_NOTIFICATIONS`) | Drive push notifications. A notification-service that was down has no other way to learn a message was sent; the push would simply never happen. |
| everything else | core NATS | At-most-once is correct. A client that missed a frame reconnects and re-reads state over REST, so a dropped frame costs nothing — and persisting the per-recipient fan-out would add disk and acks to the hottest path for no benefit. |

notification-service consumes the stream through **durable** consumers, one per
subject so a backlog of message pushes cannot delay a call invite. It
acknowledges only after handling succeeds, so a failure is redelivered rather
than lost. The outbox stamps `Nats-Msg-Id` with the row id, and the stream's
duplicate window collapses a retry that follows a lost ack.

JetStream is required at startup (the compose files already run NATS with
`-js`). Failing to provision the stream is a hard error rather than a silent
fallback to core NATS, because the fallback would keep reporting events as
delivered while dropping them. `JETSTREAM_ENABLED=false` reverts to the old
at-most-once behaviour deliberately.

### Idempotent sends

`clientMessageId` was accepted, echoed back and otherwise ignored, so a retried
`POST /api/messages` — a flaky network, an app resumed mid-request — created a
second copy of the message. It is now stored, with a unique index on
`(sender_id, client_message_id)`. A retry returns the original message; two
requests that race resolve to whichever one the index admitted.

## Performance decisions

- **Java 21 virtual threads** are enabled on every service. The workload is many
  concurrent, mostly-idle connections, which is exactly what they suit.
- **Message history is paged** (cursor on `created_at`, capped at 100). It
  previously loaded every message in a chat on each open, unbounded.
- **`GET /api/messages/latest?chatIds=…`** returns the newest message per chat in
  one query. The chat list previously issued one history request per chat.
- **`POST /api/messages/chats/{id}/read`** marks a chat read in a single
  statement. Clients previously sent one PATCH per message.
- **`POST /api/presence/bulk`** replaces one presence request per contact.
- **Membership and block lookups are cached** (Caffeine, short TTL) instead of
  hitting MySQL on every send and every subscribe.
- **NATS payloads are forwarded verbatim** to STOMP rather than being
  deserialized into a DTO and re-serialized.
- **The web bundle is split** so React and the realtime stack cache separately
  from app code.

## Security

- JWT verified once, at the gateway. `X-User-Id` is stripped from inbound
  requests and set from the verified token.
- STOMP authenticates on CONNECT and authorizes **every** SUBSCRIBE, deny by
  default.
- Message bodies and uploaded media are encrypted at rest with AES-256-GCM.
  This protects database and disk dumps — the server holds the key, so it is
  **not** end-to-end encryption.
- OTP codes are stored hashed with a resend cooldown and an attempt cap, and the
  OTP routes are IP rate-limited at the gateway.
- Uploaded media is served with a content-type allowlist; anything else becomes
  an attachment download rather than something the browser will render.

### Sessions

A session is two credentials, because a signed JWT cannot be withdrawn once
issued. The old design — one 30-day token with no server-side record — made
logout, account deletion and session revocation all unimplementable: nothing the
server did stopped that token working for a month.

| Credential | Lifetime | Stored | Revocable |
| --- | --- | --- | --- |
| Access token (JWT, carries `jti`) | 15m | not stored; verified offline | denylisted in Redis for its remaining life |
| Refresh token (opaque, 256-bit) | 30d | SHA-256 hash in `user_refresh_tokens` | immediately |

- **Rotation.** Each refresh mints a new pair and retires the one presented, so
  a stolen refresh token and the real client cannot both keep using the chain.
- **Reuse detection.** Presenting an already-rotated token revokes its whole
  family. That covers a replay and a client that retried a rotation whose
  response it never received; the two are indistinguishable from the server, so
  the safe response is to end the chain.
- **Revocation.** `POST /api/users/logout` and account deletion revoke the
  refresh token(s) and denylist the caller's access token. Other live access
  tokens for that user are not known to the server — that is the cost of offline
  verification, and the reason the access TTL is 15 minutes.
- `ApiClient` renews transparently on a 401 and replays the request, sharing one
  in-flight refresh across concurrent calls so a screen firing six requests does
  not rotate six times and trip reuse detection.

The gateway fails **open** if Redis is unreachable. Failing closed would lock
every user out of the product over a cache outage; failing open narrows the
exposure to tokens revoked during that outage, which live at most one access
TTL.

### Media URLs

`/api/media/**` is public at the gateway and has to stay that way — `<img>` and
`<video>` cannot send an Authorization header. Access control is therefore in
the URL: each carries an expiry and an HMAC over `(filename, expiry)`, keyed by
material derived from `MESSAGE_ENCRYPTION_KEY` but domain-separated from it.

URLs are signed when a message is **serialised**, not when it is uploaded, so
the database keeps the bare path and every client that reads a message gets a
URL that currently works. Clients echo the signed URL back when sending;
`MediaUrlSigner.canonical` strips it before storage, so a row never carries a
baked-in expiry.

### Known gaps

- **A signed media URL is not bound to a viewer.** Anyone holding an unexpired
  one can fetch it, exactly as with an S3 presigned URL. Closing that means
  giving up plain `<img src>` for authenticated fetches into blob URLs.
- **No end-to-end encryption.** Adding it (e.g. the Signal protocol) means the
  server can no longer generate reply previews or search, and requires device
  key management.
- **Media is on local disk.** Fine for one VM; multi-node needs object storage.
  `MediaStorage` is the seam to swap.
- **Only message-service publishes through the outbox.** chat-service,
  call-service and presence-service still publish inline. Presence and typing
  are ephemeral by design, but `chat.membership.changed` and call state have the
  same commit/publish gap that message-service had — bounded there by the
  membership cache TTL and by call retries respectively.

## Splitting into separate repositories

The monorepo is the source of truth. `scripts/split-repos.sh` uses
`git subtree split` to carve out `services/`, `apps/web`, `apps/mobile`,
`packages/` or `infra/` with full history:

```bash
./scripts/split-repos.sh                              # local branches
./scripts/split-repos.sh --push git@github.com:you    # and publish
```

A split repo is **not** independently buildable as-is: the apps import
`@chitchat/*` by workspace path. Making them standalone means publishing the
packages to a registry (npm or GHCR) and repointing the manifests at versioned
releases. That is the cost the monorepo currently avoids — one commit can change
a Java DTO, its TypeScript contract, and both clients together, and CI verifies
the whole thing.
