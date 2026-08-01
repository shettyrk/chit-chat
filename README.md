# Chit Chat

Real-time messaging with voice and video calling. Spring Boot microservices,
NATS, MySQL and Redis on the backend; React and React Native clients sharing a
typed TypeScript core.

## Layout

```
chit-chat/
├── apps/
│   ├── web/                 React 18 + Vite + TypeScript
│   └── mobile/              Expo / React Native + TypeScript
├── packages/
│   ├── shared-types/        Wire contracts mirrored from the Java DTOs
│   ├── api-client/          Typed REST client + reconnecting STOMP client
│   └── call-sdk/            WebRTC mesh session and call state machine
├── services/
│   ├── platform-common/     Shared NATS, JWT, crypto and caching primitives
│   ├── api-gateway/         JWT verification, routing, OTP rate limiting
│   ├── user-service/        OTP auth, profiles, contacts, blocking
│   ├── chat-service/        Conversations and membership
│   ├── message-service/     Messages, media, and the single STOMP endpoint
│   ├── call-service/        WebRTC signaling, call lifecycle, TURN credentials
│   ├── presence-service/    Online state and typing indicators
│   └── notification-service Push fan-out for offline users
├── infra/
│   ├── docker/              One parameterised Dockerfile for all services
│   ├── caddy/               TLS-terminating reverse proxy
│   └── coturn/              STUN/TURN reference configuration
├── docs/
└── scripts/
```

The web and mobile apps share `packages/*` rather than duplicating client
logic. `scripts/split-repos.sh` can carve any part out into its own repository
with history intact — see [docs/architecture.md](docs/architecture.md).

## Run it

```bash
docker compose up -d --build
```

| What | Where |
| --- | --- |
| Web app | http://localhost:3000 |
| API gateway | http://localhost:8080 |
| Swagger (user / chat / message / presence / call) | :8081 :8082 :8083 :8084 :8086 `/swagger-ui.html` |

Development sets `OTP_RETURN_CODE=true`, so the login code comes back in the API
response and is shown in the UI instead of being sent by SMS.

### Working on the clients

```bash
npm install                  # once, at the repo root
npm run build:packages       # shared packages must be built before either app
npm run dev:web              # http://localhost:5173, proxying to :8080
npm run dev:mobile           # Expo dev client
```

The mobile app needs a **custom dev client**, not Expo Go —
`react-native-webrtc` contains native code:

```bash
cd apps/mobile
npx expo prebuild --clean
npx expo run:android      # or run:ios
```

On a physical device, point it at your machine:
`EXPO_PUBLIC_API_BASE_URL=http://192.168.x.x:8080`.

## Calling

Peer-to-peer WebRTC. The server never touches media — it authorizes
participants, tracks call state, and relays SDP and ICE between peers.

```
Caller ──POST /api/calls──▶ call-service ──NATS──▶ message-service ──STOMP──▶ Callee
                                (call.signal.{userId})    (/topic/calls/{userId})

Caller ◀════════════ media, direct P2P (SRTP) ════════════▶ Callee
                              ↕ when no direct path exists
                         coturn TURN relay
```

Clients hold **one** WebSocket. Call signaling rides the same STOMP connection
as chat, presence and typing.

Group calls use a full mesh, so each participant connects to every other one.
Cost grows quadratically, which is why `CALL_MAX_PARTICIPANTS` defaults to 4.
Beyond that an SFU is the right answer — see [docs/calling.md](docs/calling.md).

**TURN is not optional in production.** Roughly 10–20% of connections sit behind
symmetric NAT and cannot establish a direct path; without a relay those calls
fail. `TURN_SECRET`, `TURN_REALM` and `TURN_EXTERNAL_IP` are all required, and
`scripts/validate-prod-env.sh` refuses to deploy without them.

## Tests

```bash
mvn verify                       # backend: JUnit 5, Testcontainers where needed
npx vitest run --root packages   # shared TypeScript packages
npm run typecheck                # web and mobile
```

## Database

Schema is owned by Flyway; Hibernate runs with `ddl-auto=validate` and refuses
to start if an entity and the schema disagree. Each service owns its own tables
and its own `flyway_history_*` table inside the shared database.

## Deploying

See [DEPLOYMENT.md](DEPLOYMENT.md). In short:

```bash
cp .env.example .env      # fill in real values
./scripts/validate-prod-env.sh .env
./scripts/deploy-oracle.sh
```

Production publishes only Caddy (80/443) and coturn (3478 plus the relay port
range). Everything else stays on the private Docker network.

## Docs

- [docs/architecture.md](docs/architecture.md) — service boundaries, data flow, known trade-offs
- [docs/calling.md](docs/calling.md) — the WebRTC signaling protocol end to end
- [DEPLOYMENT.md](DEPLOYMENT.md) — hosting, TLS, firewall rules, backups
