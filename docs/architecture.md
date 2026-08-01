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
  what makes the services horizontally scalable.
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
| user-service | `users`, `user_saved_contacts`, `user_blocked_users`, `user_reports` |
| chat-service | `chats`, `chat_members`, `chat_admins` |
| message-service | `messages`, `message_status` |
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

### Known gaps

- **Media URLs are unauthenticated.** They contain a UUID and are therefore
  unguessable, but anyone holding the URL can fetch the file. The route is public
  because `<img>` cannot send an Authorization header. Signed, expiring URLs are
  the fix.
- **No end-to-end encryption.** Adding it (e.g. the Signal protocol) means the
  server can no longer generate reply previews or search, and requires device
  key management.
- **Media is on local disk.** Fine for one VM; multi-node needs object storage.
  `MediaStorage` is the seam to swap.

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
