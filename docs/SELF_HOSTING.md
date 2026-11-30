# Self-Hosting & Deployment Guide

> 🇧🇷 Português: [IMPLANTACAO.md](IMPLANTACAO.md)

Anki Studio supports three deployment profiles controlled by `ANKI_STUDIO_MODE`:

- **`public` (default):** Open website, bring-your-own-key (BYOK) in the browser, study data stored in IndexedDB. Best for trying the app locally or hosting a public instance (e.g. Vercel).
- **`hosted`** adds sign-in, Pro subscriptions, and AI credits to the public deployment. Study data stays in the browser and AnkiConnect runs from the browser.
- **`private`:** Single-user homelab or personal PC deployment, locked behind a host-provisioned PIN, with shared on-disk storage (`data/estudio/*.json`), optional server-side AI keys, Ollama, local AnkiConnect proxy, and Web Push reminders.

---

## Local Run (Node.js)

**Requirements:** Node.js **22.19+** and **pnpm** (`npm i -g pnpm`).

```bash
git clone https://github.com/pedrohper/Anki-Studio.git
cd Anki-Studio
pnpm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
pnpm build && pnpm start     # http://127.0.0.1:3000
```

For development with hot reload, run `pnpm dev` instead of `pnpm build && pnpm start`.

By default `.env.example` sets `ANKI_STUDIO_MODE=public`. In this mode, enter your AI keys in **Settings** and connect to Anki Desktop directly via AnkiConnect (`2055492159`). To enable server-side keys (`ALLOW_SERVER_KEY`), Ollama (`OLLAMA_ENABLED`), shared disk storage (`SHARED_DATA`), or the local AnkiConnect proxy (`ANKI_PROXY_ENABLED`), switch to [Private Homelab with PIN](#private-homelab-with-pin).

### Windows Quick Start (`executar.bat`)

Double-click **`executar.bat`** in the repository root. It checks for Node.js 22.19+, installs `pnpm` if missing, runs `pnpm install --prefer-offline`, builds `.next` on the first run, starts the server on `http://localhost:3000`, and opens your browser.

After pulling code updates, rebuild with:

```bat
executar.bat --rebuild
```

### Process Manager (PM2)

A ready-to-use PM2 configuration is included in `ecosystem.config.cjs` (runs `next start -H 127.0.0.1 -p 3001` with `max_memory_restart: "512M"`):

```bash
pnpm build
pm2 start ecosystem.config.cjs
```

---

## Hosted mode (Pro)

Set `ANKI_STUDIO_MODE=hosted` and fill in the Hosted section of `.env.example` in `.env.local` or in your deployment environment. Configure these services and limits.

- PostgreSQL (`DATABASE_URL`), with Neon supported in production. Run migrations from a release job before serving traffic. If you use a pooled Neon endpoint at runtime, pass a direct connection string as `DATABASE_URL` to the migration process.
- `BETTER_AUTH_URL` set to the canonical site origin and `BETTER_AUTH_SECRET` set to a random secret of at least 32 characters. Register `<BETTER_AUTH_URL>/api/account/auth/callback/google` with Google and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Configure a verified Resend sender with `EMAIL_FROM` and `RESEND_API_KEY`. In development you can leave both Google credentials blank, and omit the Resend key to read magic links from the local server console.
- A Paddle Billing account with `PADDLE_ENV` set to `sandbox` or `production`. Set `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, and the four distinct price IDs `PADDLE_PRICE_PRO_MONTH_USD`, `PADDLE_PRICE_PRO_YEAR_USD`, `PADDLE_PRICE_PRO_MONTH_BRL`, and `PADDLE_PRICE_PRO_YEAR_BRL`. Create recurring prices matching [the app's plan catalog](../src/lib/billing/plans.ts), without a Paddle trial or automatic currency conversion for these checkouts. Set a default payment page that initializes Paddle.js for the same environment. The client-side Paddle token belongs in the checkout UI.
- A server key for every provider listed in `HOSTED_MODELS`. The default uses `DEEPSEEK_API_KEY` and `DEEPSEEK_MODEL`. To offer additional models, use comma-separated `provider/model` entries and configure their corresponding keys. Use `HOSTED_PREMIUM_MODELS` for models that cost two credits per material.
- `HOSTED_DAILY_SPEND_LIMIT_USD` for the estimated spend breaker. The per-account limits default to 10 calls per UTC minute and 150 per UTC day. Override them with `HOSTED_USER_PER_MINUTE` and `HOSTED_USER_PER_DAY`.

Apply the migration before starting the dev server.

```bash
node --env-file=.env.local node_modules/prisma/build/index.js migrate deploy
pnpm dev
```

Create a Paddle notification destination pointing to `<public HTTPS origin>/api/billing/webhook`. To receive sandbox webhooks locally, forward HTTPS traffic to the dev server with a tunnel and use its origin for `BETTER_AUTH_URL` and checkout. Subscribe to `transaction.completed`, `transaction.canceled`, `subscription.created`, `subscription.updated`, `subscription.canceled`, `subscription.past_due`, `subscription.activated`, `subscription.trialing`, `subscription.paused`, and `subscription.resumed`. Copy the destination's signing secret. The [Paddle Sandbox guide](https://developer.paddle.com/sdks/sandbox/) and [default payment link setup](https://developer.paddle.com/build/transactions/default-payment-link/) cover the dashboard setup.

Sign in with a verified email and check that `GET /api/account` shows 30 trial credits. Start Pro checkout and use a [Paddle sandbox test card](https://developer.paddle.com/build/checkout/build-overlay-checkout/#take-a-test-payment). After webhook delivery, refresh the account and verify a 120-credit Pro grant. Replay the completed payment in the Paddle dashboard, then open the customer portal and schedule cancellation. Verify that replay leaves the balance alone and that the account reports the scheduled cancellation. For API-only checkout testing, call `POST /api/billing/checkout` from the signed-in site origin with `{"plan":"pro","interval":"month","currency":"USD"}`, then open the returned transaction with Paddle.js.

Pro credits expire each month, including on yearly subscriptions. Yearly allowances refresh on the first account request or hosted AI call in each paid month. The spend breaker counts reported token usage and may exceed its threshold by the cost of in-flight calls. Set separate provider budget limits or use prepaid balances where available. BYOK stays available when hosted credits pause. Account and billing endpoints return 503 if required settings are absent and log the variable names.

---

## Docker & Docker Compose

### Standalone Container (Public Mode)

The `Dockerfile` builds a minimal Next.js `standalone` image running as a non-root `app` user with a built-in `/api/health` healthcheck:

```bash
docker build -t anki-studio .
docker run -p 127.0.0.1:3000:3000 anki-studio
```

### Hardened Docker Compose

`compose.yml` runs the container with:

- Loopback-only port publishing (`127.0.0.1:${ANKI_STUDIO_PORT:-3001}:3000`)
- Read-only root filesystem with `tmpfs` mounts for `/tmp` (64 MiB) and `/app/.next/cache` (32 MiB)
- All Linux capabilities dropped (`cap_drop: ALL`) and `no-new-privileges:true`
- Resource limits (`pids_limit: 256`, `mem_limit: 768m`)
- Bind mount of `${ANKI_STUDIO_DATA_PATH:-./data}` to `/app/data` (`create_host_path: false`)

Prepare the data directory first, then start:

```bash
install -d -m 700 data
docker compose up -d --build
```

The numeric `ANKI_STUDIO_UID` / `ANKI_STUDIO_GID` (default `1000:1000`) must have read/write permission on the host `data` folder. Run under a dedicated service user and never mount the Docker socket into the container.

---

## Vercel Public Deploy

1. Import the repository into Vercel (Next.js is auto-detected; pnpm is pinned via `packageManager`).
2. Configure environment variables:
   - `ANKI_STUDIO_MODE=public`
   - `NEXT_PUBLIC_SITE_URL=https://your-domain.example` (used for Open Graph link previews and `sitemap.xml`)
   - Optionally `RATE_LIMIT_PER_MINUTE` and `ANKI_STUDIO_TRUSTED_IP_HEADER` (only if a trusted edge proxy overwrites that header; also apply edge rate limits/WAF at the platform level)
3. Deploy over HTTPS on a dedicated origin. Keep the public deployment isolated from any private homelab data.

**Notes for cloud/Vercel deploys:**

- When `VERCEL` is set, private-only API routes (`/api/access`, `/api/anki`, `/api/network`, `/api/reminder`, `/api/store`, `/api/auth`) always return `404` and local startup hooks are skipped.
- Visitors enter their own AI/TTS keys in Settings. Keys are stored in `sessionStorage` by default (cleared when the tab closes) unless the user turns on **Remember keys in this browser**.
- Remind users to export a backup before clearing browser storage or changing origins.
- YouTube frequently blocks transcript requests from datacenter IPs; pasting transcripts or running locally avoids this.
- `.apkg` exports accept up to **8 MiB** per request and **5 MiB** of decoded media. Split larger exports into smaller batches.

---

## Private Homelab with PIN

Use `private` mode to run Anki Studio on your own PC or homelab server with shared storage across desktop and phone, optional server-stored API keys, Ollama, local AnkiConnect proxy, and Web Push reminders.

### 1. Provision the Data Directory and PIN on the Host

```bash
install -d -m 700 data
node scripts/configurar-pin.mjs
```

- The CLI prompts interactively (no echo) for a **6 to 12 digit** PIN and writes `data/acesso.json` (`0600`) with an `scrypt` hash and random generation secret.
- On upgrades, preserve your existing `data/acesso.json`.
- Useful CLI flags:
  - `node scripts/configurar-pin.mjs --status` — check whether a PIN is configured (prints no secrets)
  - `node scripts/configurar-pin.mjs --remover` — remove the PIN (the app closes with `503` until a new PIN is created)
- Initial PIN creation and PIN removal are **host-only** (not exposed over HTTP). You can rotate an existing PIN from Settings while authenticated; rotating invalidates all active sessions on other devices.

### 2. Configure `.env.local`

Create `.env.local` with restricted permissions (`chmod 600 .env.local`):

```dotenv
ANKI_STUDIO_MODE=private
ANKI_STUDIO_ORIGIN=https://anki.example.net
SHARED_DATA=true

# Enable only the local features you actually need:
ALLOW_SERVER_KEY=false
OLLAMA_ENABLED=false
ANKI_PROXY_ENABLED=false
```

### 3. Put Behind a Dedicated HTTPS Reverse Proxy

- Serve Anki Studio on its own hostname and restrict access at the HTTPS reverse proxy (e.g. Caddy, Nginx, Traefik, or Tailscale Serve).
- Configure the proxy to forward to `http://127.0.0.1:3001` (Compose/PM2 default) and **overwrite** forwarded client-IP headers if you plan to set `ANKI_STUDIO_TRUSTED_IP_HEADER`.
- Start with `docker compose up -d --build` (or `pnpm build && pm2 start ecosystem.config.cjs`).

### 4. Verify the Deployment

1. `GET /api/health` returns `200 {"status":"ok"}`.
2. Opening `/` redirects (`307`) to `/entrar` (PIN login).
3. `GET /api/config` returns `401` before logging in.
4. Log in with your PIN from a second authorized device (e.g. phone) and verify tabs/history sync.

### Local Loopback Maintenance (Without HTTPS)

If you only run `private` mode locally on your own machine without a reverse proxy:

```dotenv
ANKI_STUDIO_MODE=private
ANKI_STUDIO_ORIGIN=http://127.0.0.1:3001
ANKI_STUDIO_LOCAL_HTTP=true
```

`ANKI_STUDIO_LOCAL_HTTP=true` permits `http://` **only** for loopback hosts (`localhost`, `127.0.0.1`, `[::1]`). To reach it from another machine without exposing plain HTTP, use SSH local port forwarding (`ssh -L 3001:127.0.0.1:3001 user@host`).

### Optional Built-In Tunnel (Cloudflare / ngrok)

Only if you opt into the app's built-in remote tunnel in `private` mode with an `https://` `ANKI_STUDIO_ORIGIN`:

1. Set `ANKI_STUDIO_TUNNEL_ENABLED=true`.
2. For Cloudflare Quick Tunnel, install `cloudflared` from an official channel (the app never downloads binaries itself). If it is not in a standard system location (`/usr/local/bin/cloudflared`, `/usr/bin/cloudflared`, `/opt/homebrew/bin/cloudflared`, `/snap/bin/cloudflared`, or `Program Files` on Windows), set `ANKI_STUDIO_CLOUDFLARED_PATH` to the absolute path of the root/admin-owned binary outside `data/`.
3. For a fixed URL via **ngrok**, configure your ngrok authtoken and optional free static domain in **Settings → Remote access** (stored in `data/tunel.json` with `0600` permissions; never sent back to the browser).

---

## Environment Variables

### Application Variables (`.env.example`)

| Variable | Default | Mode | Description |
| --- | --- | --- | --- |
| `ANKI_STUDIO_MODE` | `public` | Both | Deployment profile: `public` or `private`. Any other value fails closed (`503`). |
| `ANKI_STUDIO_ORIGIN` | *(unset)* | `private` | Canonical HTTPS origin (`https://anki.example.net`, scheme + host + optional port). Required in production `private` mode; controls session cookie `Secure` flag and allowed mutation `Origin`. |
| `ANKI_STUDIO_LOCAL_HTTP` | `false` | `private` | Set `true` to allow `http://` loopback origins (`localhost`/`127.0.0.1`/`[::1]`) in `ANKI_STUDIO_ORIGIN`. |
| `ANKI_STUDIO_TRUSTED_IP_HEADER` | *(unset)* | Both | Opt-in header name (`cf-connecting-ip`, `x-real-ip`, `x-forwarded-for`) for per-client rate limiting and PIN lockouts. Enable **only** when a trusted edge proxy strips and overwrites this header. |
| `ANKI_STUDIO_TUNNEL_ENABLED` | `false` | `private` | Enables built-in Cloudflare/ngrok tunnel controls in Settings (requires `https://` `ANKI_STUDIO_ORIGIN`). |
| `ANKI_STUDIO_CLOUDFLARED_PATH` | *(auto-detect)* | `private` | Absolute path to an operator-installed `cloudflared` binary outside `data/`. |
| `SHARED_DATA` | `true` in `private`, disabled in `public` | `private` | Set `false` to keep study data in browser IndexedDB even in `private` mode. Ignored in `public` mode and on Vercel. |
| `DEEPSEEK_API_KEY` | *(empty)* | `private` | Server-side DeepSeek API key (used only when `ALLOW_SERVER_KEY=true`). |
| `OPENAI_API_KEY` | *(empty)* | `private` | Server-side OpenAI API key (used only when `ALLOW_SERVER_KEY=true`). |
| `GEMINI_API_KEY` | *(empty)* | `private` | Server-side Google Gemini API key (used only when `ALLOW_SERVER_KEY=true`). |
| `OPENROUTER_API_KEY` | *(empty)* | `private` | Server-side OpenRouter API key (used only when `ALLOW_SERVER_KEY=true`). |
| `GROQ_API_KEY` | *(empty)* | `private` | Server-side Groq API key (used only when `ALLOW_SERVER_KEY=true`). |
| `MISTRAL_API_KEY` | *(empty)* | `private` | Server-side Mistral API key (used only when `ALLOW_SERVER_KEY=true`). |
| `LLM_DEFAULT_PROVIDER` | `deepseek` | Both | Suggested default AI provider (`deepseek`, `openai`, `gemini`, `openrouter`, `groq`, `mistral`, `ollama`). |
| `LLM_DEFAULT_MODEL` | *(empty)* | Both | Optional suggested default model ID (empty uses the provider's built-in default). |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | Both | Base URL for DeepSeek API calls. |
| `DEEPSEEK_MODEL` | `deepseek-flash` | Both | Default DeepSeek model ID. |
| `ALLOW_SERVER_KEY` | `false` | `private` | Allows requests without an `x-llm-key` header to fall back to `*_API_KEY` server variables. Forced `false` in `public` mode. |
| `OLLAMA_ENABLED` | `false` | `private` | Enables local Ollama as a provider. Forced `false` in `public` mode. |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434/v1` | `private` | Local Ollama OpenAI-compatible API endpoint. |
| `ANKI_PROXY_ENABLED` | `false` | `private` | Enables `/api/anki` proxy to local AnkiConnect (removes CORS setup when running on the same machine as Anki). Forced `false` in `public` mode. |
| `ANKI_CONNECT_URL` | `http://127.0.0.1:8765` | `private` | Local AnkiConnect URL used by `/api/anki` and daily reminder snapshots. |
| `TTS_VOICE` | `en-US-AvaMultilingualNeural` | Both | Default Edge neural TTS voice when a request does not specify one. |
| `RATE_LIMIT_PER_MINUTE` | `20` | Both | Requests per minute per trusted client on AI routes (network/file routes allow 3×; global ceiling is 10×). |

### Runtime, Build & Docker Compose Variables

| Variable | Default | Used by | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Next.js (`layout.tsx`, `sitemap.ts`) | Public HTTPS origin for Open Graph previews and `sitemap.xml`. |
| `ANKI_STUDIO_DATA_DIR` | `./data` (`/app/data` in Docker) | Server & `configurar-pin.mjs` | Directory storing `acesso.json`, `sessoes.json`, `estudio/*.json`, `lembrete.json`, and `tunel.json`. |
| `PORT` | `3000` | Next.js / Docker / Tunnel | HTTP listen port inside the server process. |
| `BUILD_STANDALONE` | *(unset)* | `next.config.ts` / `Dockerfile` | Set to `1` during Docker builds to emit `.next/standalone`. |
| `ANKI_STUDIO_DATA_PATH` | `./data` | `compose.yml` | Host path bind-mounted to `/app/data`. |
| `ANKI_STUDIO_UID` | `1000` | `compose.yml` | Numeric UID inside the container. |
| `ANKI_STUDIO_GID` | `1000` | `compose.yml` | Numeric GID inside the container. |
| `ANKI_STUDIO_PORT` | `3001` | `compose.yml` | Loopback host port mapped to container port `3000`. |
| `ANKI_STUDIO_ENV_FILE` | `.env.local` | `compose.yml` | Path to the environment file loaded by Compose. |

---

## Backup & Restore

### Public Mode (Browser Storage)

Use **Settings → General → Export backup** to download a JSON archive of tabs, context library, history, known vocabulary, and achievements. Restore via **Import backup** on any browser or instance.

### Private Mode (On-Disk `data/` Directory)

Files inside `data/` (`acesso.json`, `estudio/*.json`, `lembrete.json`, `tunel.json`) contain sensitive credentials and study history.

**Backup:**

1. Stop the service (or take a consistent filesystem snapshot).
2. Copy `data/` with restricted permissions, **excluding `data/sessoes.json`** so old session hashes are not restored into production.
3. Back up `.env.local` separately in encrypted storage.

**Restore (verified before cutover):**

1. Extract the backup into an isolated directory with `0700` on directories and `0600` on files.
2. Start a temporary test instance pointed at the restored directory (`ANKI_STUDIO_DATA_DIR` / `ANKI_STUDIO_DATA_PATH`) on a different loopback port.
3. Verify PIN login, tabs, context library, and history on the test instance.
4. Stop the test instance, swap the restored directory into place, and resume normal traffic.

---

## Upgrading

Always back up `data/` before upgrading a `private` installation (keep `data/acesso.json` and `data/estudio/`).

- **Git + Node.js / PM2:**
  ```bash
  git pull --ff-only
  pnpm install --frozen-lockfile
  pnpm build
  pm2 restart anki-studio   # or restart pnpm start
  ```
- **Windows (`executar.bat`):**
  ```bat
  git pull --ff-only
  executar.bat --rebuild
  ```
- **Docker Compose:**
  ```bash
  git pull --ff-only
  docker compose up -d --build
  ```
- **Post-upgrade check:** Confirm `GET /api/health` returns `200 {"status":"ok"}` and review [CHANGELOG.md](../CHANGELOG.md) for any new environment variables or configuration changes.
