# Deployment

This project is easiest to host as one Docker Compose stack because the backend is several long-running services plus MySQL, Redis, and NATS.

## Free Hosting Recommendation

Use Oracle Cloud Free Tier for the backend and bundled web frontend. Oracle lists Always Free compute, block volume, networking, load balancer, object storage, and related services. A single Always Free VM can run this repo with `docker-compose.prod.yml`.

You can also host only the static React frontend on Vercel or Cloudflare Pages for free, but the backend still needs a VM or paid container host because it needs persistent MySQL, Redis, NATS, and WebSocket services.

## Hosting Options And 500-User Sizing

Recommended starting options:

| Use case | Good fit | Why |
| --- | --- | --- |
| Free demo or MVP | Oracle Cloud Always Free VM | Can run Docker Compose, database, Redis, NATS, coturn, web, and backend together. Capacity can be limited by regional availability. |
| Low-cost paid production | One VPS from DigitalOcean, Hetzner, Vultr, Linode/Akamai, or similar | Simple Docker deployment, predictable monthly cost, full control over ports and persistent volumes. |
| Managed app hosting | Render, Fly.io, Railway, or similar | Easier deploys, logs, and TLS, but this app has many services, so costs rise faster than a single VPS. |
| Static web only | Vercel, Cloudflare Pages, Netlify | Good for the React web app only. Backend still needs a separate host. |

For around 500 registered users with light to moderate usage, start with:

- `4 vCPU`
- `8 GB RAM`
- `80-100 GB SSD`
- Ubuntu LTS
- Docker Compose
- weekly VM snapshots or database backups

That is the practical minimum for this repo because it runs several Spring Boot JVMs plus MySQL, Redis, NATS, Nginx, and Caddy on the same machine.

If "500 users" means 500 users online at the same time with active WebSocket connections, use:

- `4-8 vCPU`
- `16 GB RAM`
- `100+ GB SSD`
- managed MySQL or a separate database VM
- object storage for media uploads

For a small demo, `2 vCPU` and `4 GB RAM` can work, but expect less headroom and occasional memory pressure during builds or traffic spikes.

Scale-up path:

1. Move media files from local disk to object storage.
2. Move MySQL to a managed database or separate VM.
3. Keep Redis and NATS private.
4. Run 2+ instances of gateway/message/presence services behind a load balancer.
5. Add monitoring for CPU, memory, disk, JVM heap, database connections, and WebSocket count.

## Files Added For Deployment

- `.env.example`: production environment template.
- `docker-compose.prod.yml`: production stack with only Caddy exposed publicly, health checks, persistent volumes, log rotation, and registry image support.
- `infra/caddy/Caddyfile`: reverse proxy in front of the web container (Nginx). If `PUBLIC_DOMAIN` is a real public domain, Caddy automatically requests HTTPS certificates.
- `scripts/validate-prod-env.sh`: fails fast when required production settings are missing or unsafe.
- `scripts/deploy-oracle.sh`: repeatable Oracle VM deploy script.
- `scripts/backup-mysql.sh`: MySQL dump helper for pre-deploy backups.
- `.github/workflows/ci.yml`: CI validation for backend, web, mobile, Docker builds, and Compose config.
- `.github/workflows/deploy-oracle.yml`: manual CI/CD deploy path for Oracle VM.

## CI/CD Modes

You can deploy in either mode:

| Mode | Use when | How |
| --- | --- | --- |
| Build on Oracle VM | You upload or clone the repo directly on the server | Keep `DEPLOY_BUILD_ON_SERVER=true` in `.env`, then run `./scripts/deploy-oracle.sh`. |
| Build in GitHub Actions | You want repeatable CI-built images and faster server updates | Run the manual `Deploy To Oracle` workflow. It pushes images to GHCR and runs the server deploy script with `DEPLOY_BUILD_ON_SERVER=false`. |

GitHub deploy secrets:

```text
ORACLE_HOST=<vm-public-ip-or-hostname>
ORACLE_USER=<ssh-user>
ORACLE_SSH_KEY=<private-key-with-access-to-the-vm>
ORACLE_APP_DIR=/opt/chit-chat
```

For private GHCR packages, add this to the server `.env`:

```env
REGISTRY_SERVER=ghcr.io
REGISTRY_USERNAME=<github-username>
REGISTRY_TOKEN=<token-with-read-packages>
```

## Deploy Full App Free On Oracle Cloud

1. Create an Oracle Cloud Free Tier account.
2. Create an Always Free Ubuntu VM. Ampere A1 is preferred if available; an AMD Always Free VM also works for small demos.
3. Open inbound ports `80` and `443` in the VM subnet security list. Do not expose `3306`, `6379`, `4222`, `8080`, or service ports publicly.
4. SSH into the VM and install Docker:

```bash
sudo apt update
sudo apt install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
docker compose version
```

5. Clone the repo and create production env values:

```bash
git clone <your-repo-url> chit-chat
cd chit-chat
cp .env.example .env
openssl rand -base64 32
```

6. Edit `.env`:

```env
MYSQL_ROOT_PASSWORD=<long random password>
JWT_SECRET=<at least 32 random characters>
OTP_RETURN_CODE=false
PHONE_DEFAULT_COUNTRY_CODE=+91
```

7. For a free HTTPS-capable hostname, use your VM public IP with `sslip.io`:

```env
PUBLIC_DOMAIN=chitchat.<your-public-ip>.sslip.io
CORS_ALLOWED_ORIGIN_PATTERNS=https://chitchat.<your-public-ip>.sslip.io
WEBSOCKET_ALLOWED_ORIGIN_PATTERNS=https://chitchat.<your-public-ip>.sslip.io
PUBLIC_HTTP_PORT=80
PUBLIC_HTTPS_PORT=443
```

Example: if your VM IP is `203.0.113.10`, use `chitchat.203.0.113.10.sslip.io`.

8. Validate and start the stack:

```bash
./scripts/validate-prod-env.sh .env
./scripts/deploy-oracle.sh
docker compose --env-file .env -f docker-compose.prod.yml ps
```

9. Test:

```bash
curl https://chitchat.<your-public-ip>.sslip.io/actuator/health
```

Open `https://chitchat.<your-public-ip>.sslip.io` in a browser.

10. Before future deploys, take a database backup:

```bash
./scripts/backup-mysql.sh
```

## Optional Static Frontend Hosting

If you want the React web app separately on Vercel or Cloudflare Pages:

- Project root: repository root, build command `npm run build:web`
- Build command: `npm ci && npm run build`
- Output directory: `dist`
- Environment:

```env
VITE_API_BASE_URL=https://your-backend-domain
VITE_WS_URL=https://your-backend-domain/ws
```

Then set the backend `.env` value:

```env
CORS_ALLOWED_ORIGIN_PATTERNS=https://your-frontend-domain
```

## Mobile Devices

For free testing on real phones:

1. Keep the backend running at `https://your-domain`.
2. Install Expo Go on Android or iOS.
3. Start the mobile app locally:

```powershell
cd mobile
npm ci
npm run start
```

4. Scan the QR code and enter:

```text
API server URL: https://your-domain
WebSocket URL: wss://your-domain/ws/websocket
```

For shareable Android/iOS builds with EAS:

```powershell
cd mobile
npx eas-cli login
$env:EXPO_PUBLIC_API_BASE_URL="https://your-domain"
$env:EXPO_PUBLIC_WS_URL="wss://your-domain/ws/websocket"
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
```

Expo currently lists a free EAS plan with monthly Android and iOS build allowance. App store publishing still requires the store accounts: Google Play has its own registration fee, and Apple Developer Program is paid. For completely free iOS testing, use Expo Go.

## Production Notes

- `OTP_RETURN_CODE=false` must be used outside local development.
- `OtpService` still needs a real SMS provider before public launch.
- Move media uploads to object storage before real traffic.
- Add push notifications, delete-account, block/report, and privacy-policy flows before app-store release.
- Plan an Expo SDK upgrade before mobile store release. The current Expo 52 dependency tree has high transitive npm audit findings that npm only resolves with a breaking Expo upgrade.
- Keep OCI firewall/security lists limited to `80`, `443`, and SSH from your IP only.
- Run `./scripts/backup-mysql.sh` before deploys until MySQL is moved to managed backups.
- Use a real domain for `PUBLIC_DOMAIN`, `CORS_ALLOWED_ORIGIN_PATTERNS`, and `WEBSOCKET_ALLOWED_ORIGIN_PATTERNS`; do not use wildcard origins in production.
- The Docker stack now authenticates REST with JWT at the gateway and authenticates STOMP WebSocket connects with the same JWT.


## Ports and firewall

Only these need to be reachable from the internet:

| Port | Protocol | Why |
| --- | --- | --- |
| 80 | TCP | HTTP, redirected to HTTPS by Caddy |
| 443 | TCP | HTTPS and the WebSocket upgrade |
| 3478 | UDP + TCP | STUN/TURN control |
| 49160–49200 | UDP | TURN media relay (`TURN_MIN_PORT`–`TURN_MAX_PORT`) |

On Oracle Cloud this means **both** the subnet security list and the instance's
own `iptables`. Oracle images ship with a restrictive default `INPUT` chain, so
opening the security list alone is not enough:

```bash
sudo iptables -I INPUT -p udp --dport 3478 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 3478 -j ACCEPT
sudo iptables -I INPUT -p udp --dport 49160:49200 -j ACCEPT
sudo netfilter-persistent save
```

Forgetting the relay port range is the most common cause of calls that connect
and then go silent: signaling succeeds over 443, ICE picks a relay candidate,
and the media never arrives.

## Calling checklist

Before the first production call:

1. `TURN_EXTERNAL_IP` is the VM's **public** IP, not the private NIC address.
2. `TURN_REALM` resolves to that IP — clients dial `turn:<TURN_REALM>:3478`.
3. `TURN_SECRET` is identical for coturn and call-service. It is, if both read
   the same `.env`.
4. The site is served over **HTTPS**. Browsers block `getUserMedia` on an
   insecure origin, so calling is unavailable over plain HTTP.
5. Verify the relay works with Trickle ICE
   (<https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/>),
   using credentials from `GET /api/calls/ice-servers`. A `relay` candidate must
   appear. If only `srflx` shows, TURN is not reachable.

```bash
# Confirm coturn is listening and authenticating
docker compose -f docker-compose.prod.yml logs coturn | tail -50
```

## Mobile release

`react-native-webrtc` contains native code, so the app cannot run in Expo Go and
needs a development or production build:

```bash
cd apps/mobile
npx expo prebuild --clean
eas build --platform android --profile production
eas build --platform ios --profile production
```

Before submitting, replace `ios.bundleIdentifier` and `android.package` in
`apps/mobile/app.json` with real reverse-DNS identifiers, and complete the store
privacy forms for phone number, contacts, messages, media, camera, microphone
and diagnostics.
