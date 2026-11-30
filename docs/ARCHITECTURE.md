# Anki Studio Architecture

> 🇧🇷 Português: [ARQUITETURA.md](ARQUITETURA.md)

Technical overview of Anki Studio's structure, request flow, deployment modes, storage, security model, i18n design, and test suite.

## Folder Map

```text
src/
├── proxy.ts                     # Next.js 16 request gate (mode check, CSP nonce, PIN auth, origin/size checks)
├── instrumentation.ts           # Server startup hook (health log, tunnel resume & reminder scheduler in private mode)
├── app/                         # Next.js 16 App Router (pages, metadata, Route Handlers)
│   ├── layout.tsx               # Root layout: resolves locale cookie/Accept-Language, reads CSP nonce
│   ├── providers.tsx            # I18nProvider, ThemeProvider (with nonce), TanStack Query, Sonner
│   ├── entrar/                  # PIN login screen (private mode)
│   ├── compartilhar/            # PWA Android Web Share Target
│   ├── manifest.ts              # Installable PWA manifest
│   ├── robots.ts / sitemap.ts   # SEO metadata
│   ├── error.tsx / global-error.tsx / not-found.tsx
│   └── api/                     # Node.js Route Handlers (Zod-validated)
│       ├── health/              # GET /api/health (public liveness/readiness check)
│       ├── config/              # GET /api/config (advertises server capabilities without secrets)
│       ├── generate/            # POST: card generation (two-layer prompts, chunking)
│       ├── review/              # POST: second-model card review (ok/fix/remove verdicts)
│       ├── route/               # POST: quick-capture automatic tab routing
│       ├── deck-analysis/       # POST: turn Anki deck samples into tab goals/prompts
│       ├── weak-spots/          # POST: group lapsed cards into themes & study tips
│       ├── tab-prompt/          # POST: draft a tab's system prompt from its settings
│       ├── refine/              # POST: suggest prompt improvements from user edits/discards
│       ├── check-key/           # POST: validate AI key without spending credit
│       ├── models/              # POST: list available chat models for a provider
│       ├── extract/             # POST: SSRF-safe web page & YouTube transcript extraction
│       ├── tts/                 # POST: MP3 synthesis (Edge, Google Cloud, OpenAI, ElevenLabs)
│       ├── apkg/                # POST: offline .apkg builder (sql.js WASM + fflate)
│       ├── anki/                # POST: allowlisted AnkiConnect proxy (private mode only)
│       ├── store/               # POST: shared on-disk data store (private mode only)
│       ├── auth/{login,logout}/ # PIN session login/logout (private mode only)
│       ├── access/              # PIN rotation & Cloudflare/ngrok tunnel control (private mode only)
│       ├── network/             # LAN IP addresses for phone QR code (private mode only)
│       └── reminder/            # Web Push daily reminders & device subscriptions (private mode only)
├── components/
│   ├── ui/                      # shadcn/ui + Base UI primitives
│   └── app/                     # Domain UI components
│       ├── studio.tsx           # Main app shell & navigation
│       ├── anki/                # AnkiConnect status, CORS guide, deck import
│       ├── cards/               # Material inputs, review list, sanitized HTML preview, TTS
│       ├── tabs/                # Tab workspace, editor, prompt versions, history
│       ├── settings/            # General, AI/TTS keys, usage panel, remote access, reminders
│       ├── weak-spots/          # Lapsed card analysis & reinforcement generator
│       ├── home/                # Dashboard, due counts, 30-day chart, quick capture
│       ├── game/                # XP, levels, achievements
│       ├── llm/                 # Provider & model pickers
│       ├── onboarding/          # Guided first-run setup
│       └── common/              # I18nProvider, theme toggle, QR code, PWA registration
├── hooks/                       # TanStack Query hooks & studio/draft/game state
└── lib/
    ├── client/                  # Browser-only modules (IndexedDB/store adapter, AnkiConnect, settings, backup, PDF)
    ├── server/                  # Server-only modules (`import "server-only"`, LLM, prompts, SSRF, auth, apkg, TTS)
    ├── schemas/                 # Shared Zod v4 contracts (API payloads, cards, tabs, drafts, storage)
    ├── shared/                  # Pure isomorphic helpers (cloze, decks, stats, context search, text, usage)
    ├── i18n/                    # Lightweight dictionary-based i18n (core, client, server, en/es/fr/de)
    ├── llm/                     # Closed provider registry (`providers.ts`) & token pricing (`prices.ts`)
    └── tts/                     # Voice catalog & fallback order (`voices.ts`)
scripts/                         # Host CLIs (PIN setup, LAN address, brand images, Python migration)
tests/
├── unit/                        # Vitest unit & route tests (24 files)
├── e2e/                         # Playwright end-to-end tests with mocked AI & AnkiConnect
└── support/                     # Test setup, factories, `server-only` shim
```

## Request Flow

```mermaid
flowchart LR
  subgraph Browser["Browser (React 19 + TanStack Query)"]
    UI["Studio UI"]
    PDF["unpdf (local PDF parsing)"]
    IDB[("IndexedDB\n(public mode)")]
    KEYS["API keys\n(sessionStorage by default)"]
  end

  subgraph Server["Next.js 16 Server (proxy.ts + Route Handlers)"]
    GATE["proxy.ts\n(mode, CSP nonce, PIN, size cap)"]
    AI["/api/generate, /api/review,\n/api/route, /api/weak-spots,\n/api/tab-prompt, /api/refine"]
    EXT["/api/extract\n(SSRF-guarded fetch & YouTube)"]
    TTS["/api/tts"]
    APKG["/api/apkg\n(sql.js + fflate)"]
    PRIV["Private-only routes\n/api/store, /api/anki,\n/api/access, /api/reminder"]
  end

  subgraph External["External & Local Services"]
    LLM[("AI Providers\n(DeepSeek, OpenAI, Gemini,\nOpenRouter, Groq, Mistral, Ollama)")]
    WEB[("Web Pages / YouTube")]
    VOICE[("Edge / Google / OpenAI /\nElevenLabs TTS")]
    ANKI[("Anki Desktop\n(AnkiConnect :8765)")]
    DISK[("data/\nacesso.json, sessoes.json,\nestudio/*.json")]
  end

  PDF --> UI
  UI <--> IDB
  KEYS -. "x-llm-key / x-tts-key\nper request" .-> UI

  UI --> GATE
  GATE --> AI --> LLM
  GATE --> EXT --> WEB
  GATE --> TTS --> VOICE
  GATE --> APKG
  GATE --> PRIV
  PRIV <--> DISK
  PRIV -. "private + ANKI_PROXY_ENABLED" .-> ANKI

  UI -- "direct CORS (public or remote)" --> ANKI
```

### Key Flows

- **AI generation & review:** The browser parses PDFs locally with `unpdf` (files are never uploaded) and posts text/metadata to `/api/generate` with the active provider's key in the `x-llm-key` header. Long materials are split by paragraph on the server and processed concurrently, then validated against Zod schemas and sanitized. A second call to `/api/review` sends the original material and generated cards to a reviewer model, which returns `ok`, `fix`, or `remove` verdicts. Usage counts travel back in the `x-llm-usage` response header.
- **Two-layer prompts:** Every generation request combines the tab's editable system prompt with fixed platform rules (`src/lib/server/prompts/generation.ts`) that enforce JSON output, allowed HTML tags, faithfulness to the source material, and prompt-injection resistance.
- **AnkiConnect:** In `public` mode (or when running on another machine), `src/lib/client/anki-connect.ts` talks directly from the browser to `http://127.0.0.1:8765` via CORS (`webCorsOriginList`). In `private` mode with `ANKI_PROXY_ENABLED=true`, requests can go through `/api/anki`, which forwards only an explicit allowlist of 18 actions and blocks file/URL parameters.
- **Offline `.apkg` export:** `/api/apkg` builds an Anki package in memory using `sql.js` (SQLite in WebAssembly) and `fflate` (ZIP) with deterministic IDs so re-importing avoids duplicates. Requests are capped at 8 MiB and decoded media at 5 MiB.

## Deployment Modes

The deployment mode is read from `ANKI_STUDIO_MODE` on every request (`src/lib/server/deployment.ts`) so `src/proxy.ts` and Route Handlers always make the same decision.

| Capability | `public` (default) | `private` | Invalid / Misconfigured |
| --- | --- | --- | --- |
| Access control | Open (no account, no login) | Host-provisioned PIN + opaque session cookie | Fail-closed (`503`) on all routes |
| API keys | Browser BYOK only (`ALLOW_SERVER_KEY` forced `false`) | Browser BYOK or optional `.env.local` keys (`ALLOW_SERVER_KEY=true`) | — |
| Study data storage | Browser IndexedDB | On-disk `data/estudio/*.json` (`SHARED_DATA` defaults on unless `false`) | — |
| Ollama & Anki proxy | Forced disabled (`OLLAMA_ENABLED=false`, `ANKI_PROXY_ENABLED=false`) | Opt-in via env vars | — |
| Local/admin routes (`/api/access`, `/api/anki`, `/api/network`, `/api/reminder`, `/api/store`, `/api/auth`) | Blocked with `404` on all HTTP methods | Enabled (requires valid session; mutations require allowed `Origin`) | `503` |
| Vercel (`VERCEL` env set) | Supported | Local/private routes still return `404` and startup hooks are skipped | — |

In production (`NODE_ENV=production`), `private` mode also requires `ANKI_STUDIO_ORIGIN` to be a valid canonical `https://` origin (or `http://` loopback only when `ANKI_STUDIO_LOCAL_HTTP=true`). If `data/acesso.json` is missing or unreadable, `private` mode never falls back to open access — it returns `503` on API routes and redirects pages to `/entrar`.

## Data Storage

Client data operations in `src/lib/client/db.ts` talk to a unified `Backend` interface that selects its target after reading `GET /api/config`:

- **IndexedDB (`public` mode, or `SHARED_DATA=false`):** Database `anki-studio` (schema v2) via `idb`, containing six stores: `tabs`, `contexts`, `history`, `feedback`, `reviewDrafts`, and `kv` (known vocabulary, tab order, achievements, caches). All data can be exported and imported as a Zod-validated JSON backup.
- **Shared disk store (`private` mode with `SHARED_DATA` enabled):** `POST /api/store` reads and writes `data/estudio/<store>.json` (`src/lib/server/data-store.ts`). Writes are serialized through an in-memory promise queue, validated against Zod schemas, written atomically via `.tmp` + `renameSync` with `0600` file permissions inside a `0700` directory, and bounded (16 MiB request cap, 32 MiB per store file, 50,000 records per store, 1 MiB per `kv` value).
- **One-time migration:** When a browser first connects to a `private` instance with shared storage, `bringLocalDataToPc()` merges existing IndexedDB records into the host (`mergeMany`), unions `knownWords`, and marks `migratedToPc` locally without deleting data from either side.
- **Settings & keys (`src/lib/client/settings.ts`):** Non-secret preferences live in `localStorage` (`anki-studio:settings`). AI keys, TTS keys, and AnkiConnect keys live in `sessionStorage` (`anki-studio:session-keys`) by default and are cleared when the tab closes; they are only persisted to `localStorage` if the user explicitly enables **Remember keys in this browser** (`rememberKey: true`).

## Security Model

| Layer | Implementation |
| --- | --- |
| **API key handling** | Keys stay in the browser (`sessionStorage` by default). Each request sends only the single key needed in `x-llm-key` or `x-tts-key`. The server never persists or logs keys, and only calls a closed list of provider URLs (`src/lib/llm/providers.ts`) — visitors cannot supply arbitrary endpoints. |
| **HTML sanitization** | Card HTML is sanitized server-side with `sanitize-html` (`src/lib/server/sanitize.ts`) using an explicit allowlist of formatting tags, safe CSS properties, and `language-*` code classes (scripts, links, images, and event attributes are discarded), then sanitized a second time in the browser with `DOMPurify` (`src/components/app/cards/card-html.tsx`) before rendering or saving edits. |
| **SSRF protection** | `src/lib/server/ssrf.ts` allows only `http`/`https` URLs without credentials, resolves all A/AAAA records, rejects private/loopback/link-local/CGNAT/multicast/reserved IPv4 and non-global or IPv4-embedded IPv6 addresses (including `::ffff:`, NAT64, 6to4), pins the connection to the approved IP via a custom `lookup` (preventing DNS rebinding) while preserving TLS SNI, re-validates every redirect (max 4 hops), and caps time (12s) and decompressed size (3 MB). Web Push reminders (`src/lib/server/reminder.ts`) additionally enforce a push-service hostname allowlist and `publicOnlyLookup`. |
| **Rate limiting** | `src/lib/server/rate-limit.ts` & `guard.ts` apply an in-memory sliding window (capped at 10,000 keys to prevent memory exhaustion). The `ai` bucket allows `RATE_LIMIT_PER_MINUTE` (default `20`) per trusted client; `network` and `files` allow 3× that rate; each category also enforces a 10× global ceiling. Client IP identification is strictly opt-in via `ANKI_STUDIO_TRUSTED_IP_HEADER` so untrusted `X-Forwarded-For` headers cannot be spoofed. |
| **CSP nonce & headers** | `src/proxy.ts` generates a 16-byte cryptographic base64 nonce per request (`src/lib/server/security-headers.ts`), sets `x-nonce` and `Content-Security-Policy` (production `script-src 'self' 'nonce-...'` without `'unsafe-inline'` or `'unsafe-eval'`, `script-src-attr 'none'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`), and `RootLayout` passes the nonce to `ThemeProvider`. `next.config.ts` adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`. |
| **PIN & sessions (`private`)** | Initial PINs (6–12 digits) are provisioned only on the host via `node scripts/configurar-pin.mjs` and stored as `scrypt` hashes with a random generation secret in `data/acesso.json` (`0600`). Login issues a 256-bit opaque random token in an `HttpOnly`, `SameSite=Lax` cookie (`anki_studio_sessao`, `Secure` when `ANKI_STUDIO_ORIGIN` is `https://`); only its SHA-256 hash is stored in `data/sessoes.json` (`0600`). Sessions expire after 30 days absolute or 14 days idle. Rotating the PIN changes the generation secret and immediately invalidates all sessions. `src/lib/server/pin-guard.ts` caps global PIN checks at 30/min and per-trusted-client attempts at 5/min with exponential lockout (15 min up to 24 h) after 10 consecutive failures. Mutating API calls require an `Origin` matching `ANKI_STUDIO_ORIGIN` (or the active server-managed tunnel). |

## Internationalization (i18n)

Anki Studio implements a zero-dependency i18n layer in `src/lib/i18n/` supporting five locales: `en` (default), `pt`, `es`, `fr`, and `de`.

- **Portuguese source strings as keys:** Every UI string is written directly in Brazilian Portuguese inside `t("...")` (React components via `useT()` from `I18nProvider`) or `tc("...")` (non-React code, reading `<html data-locale>`).
- **Dictionaries & fallback chain:** `en.ts`, `es.ts`, `fr.ts`, and `de.ts` map each Portuguese source string to its translation, preserving `{var}` placeholders. Lookup falls back from the active locale → `en` → the Portuguese key itself.
- **Locale resolution:** `resolveLocale()` checks the `anki-studio-lang` cookie first (set for 1 year with `SameSite=Lax` when changed in Settings), then parses `Accept-Language`, and defaults to `en`. `RootLayout` writes `lang` and `data-locale` on `<html>`.
- **Server error translation:** API routes return error messages in Portuguese. `src/lib/client/api.ts` translates every `error.message` in one place via `tc()`. When an error contains interpolated values (e.g., `"A conta de DeepSeek está sem saldo."`), `translate()` matches it against precompiled regex templates generated from `{var}` keys in `EN` and re-interpolates the translated string.
- **LLM output language:** `src/lib/server/llm.ts` reads the request locale via `requestLocale(request)` and appends `llmLanguageDirective(locale)` to the system prompt so explanations, summaries, review reasons, study tips, and generated tab prompts match the UI language, while the flashcards themselves follow each tab's configured `cardLanguage`.

## Testing Strategy

| Suite | Command | Scope |
| --- | --- | --- |
| **Lint & format** | `pnpm lint` | Biome (`biome.json`: 2-space indent, 120-char lines, recommended Next.js & React rules). |
| **Type checking** | `pnpm typecheck` | TypeScript (`strict: true`, `--noEmit`). |
| **Unit & route tests** | `pnpm test` | Vitest (`tests/unit/`, 24 files / 184 tests): Zod schemas, deck trees, stats, providers, review/generation logic, `.apkg` builder, `fake-indexeddb` storage, `data-store`, HTML sanitization, SSRF IP/redirect blocking, rate limits, deployment security policy, PIN/session auth, and `i18n.test.ts` (asserts every `t()`/`tc()` literal exists in all dictionaries with matching `{var}` placeholders). |
| **End-to-end tests** | `pnpm test:e2e` | Playwright (`tests/e2e/`, 48 tests against a built server in `public` mode): onboarding, home dashboard, quick capture routing, card generation/review/editing/Anki send, second-model reviewer, weak spots, review draft recovery, i18n switching, mobile layout, and security release checks. AI and AnkiConnect are mocked via `page.route` (zero API cost). |

GitHub Actions (`.github/workflows/ci.yml`) runs Gitleaks secret scanning, `pnpm audit --audit-level=high`, `biome ci`, `typecheck`, `test`, `build`, and `test:e2e` on every push to `main` and every pull request.
