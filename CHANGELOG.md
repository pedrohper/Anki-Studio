# Changelog

All notable changes to Anki Studio are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - unreleased

First public open-source release of Anki Studio as a Next.js 16 + React 19 + TypeScript web application (replacing the earlier Python/Tkinter prototype).

### Added

- **Custom study tabs & two-layer prompts:** Create tabs per subject with custom goals, default decks/subdecks, card types (Basic and Cloze), and features (audio, i+1 vocabulary, formulas, code). The AI writes each tab's prompt, keeps version history, and suggests prompt improvements based on cards you edit or discard. Tabs can be exported and imported as JSON.
- **Multi-provider AI support (BYOK):** DeepSeek, OpenAI, Google Gemini, OpenRouter, Groq, Mistral, and local Ollama through a single OpenAI-compatible client with automatic parameter fallbacks, zero-cost key verification, dynamic model listing, per-tab model overrides, and monthly token/cost tracking.
- **Second-model card reviewer:** Optional second model reviews generated cards against the source material, returning `ok`, `fix`, or `remove` verdicts with one-click or batch apply.
- **Multi-source material ingestion:** Paste text, drop PDF/TXT/MD files (parsed locally in the browser with `unpdf`), fetch web articles, pull YouTube transcripts, or enter word lists. Long materials are split by paragraph and processed in parallel without silent truncation.
- **AnkiConnect & offline `.apkg` export:** Bulk-send reviewed cards to Anki Desktop via AnkiConnect (direct CORS or private-mode local proxy) with dynamic Basic/Cloze note-type resolution, pre-generation awareness of existing deck cards, duplicate skipping, and optional automatic AnkiWeb sync. Export `.apkg` packages built server-side with `sql.js` + `fflate` and stable IDs when Anki Desktop is unavailable.
- **Turn existing decks into tabs:** Sample existing Anki decks and subdecks so the AI creates matching tabs and prompts automatically.
- **Home dashboard, quick capture & gamification:** Daily due counts by deck, 30-day review chart, study streak, quick capture with automatic tab routing, and XP/levels/achievements.
- **Weak spots diagnosis:** Pulls most-lapsed cards from Anki, groups them by theme, explains common mistakes, and generates reinforcement cards from new angles.
- **Language learning (i+1) & TTS audio:** Known-vocabulary tracking for i+1 example sentences plus per-tab voice selection, audio preview, and automatic fallback across free Edge neural voices, Google Cloud, OpenAI, and ElevenLabs.
- **Recoverable review drafts:** Saves one in-progress review draft per tab so edits survive refreshes and tab switches.
- **Multilingual interface:** Full UI in English, Portuguese (Brazil), Spanish, French, and German (`en`, `pt`, `es`, `fr`, `de`), following browser language or Settings preference, with AI explanations matching the UI language.
- **PWA & Android Share Target:** Installable Progressive Web App with `/compartilhar` Web Share Target for sharing text, links, and PDFs from Android straight into quick capture.
- **Private homelab mode:** `ANKI_STUDIO_MODE=private` with host-provisioned PIN (`scripts/configurar-pin.mjs`), shared on-disk persistence (`data/estudio/*.json`) across desktop and phone, optional Cloudflare Tunnel / ngrok remote access, and Web Push daily study reminders.
- **Deployment & tooling:** Multi-stage `Dockerfile`, hardened `compose.yml`, PM2 `ecosystem.config.cjs`, Windows `executar.bat` launcher, Python-to-Studio migration script (`scripts/migrar-do-python.py`), Vitest unit test suite, Playwright E2E test suite, and GitHub Actions CI (Gitleaks, `pnpm audit`, Biome, TypeScript, build, and E2E).

### Security

- **Strict deployment mode separation:** `public` (default) enforces BYOK + IndexedDB, forces local flags (`ALLOW_SERVER_KEY`, `OLLAMA_ENABLED`, `ANKI_PROXY_ENABLED`) off, and returns `404` for private-only routes. Invalid mode or missing/unreadable `private` configuration fails closed with `503`.
- **Session-only API keys by default:** Browser keys live in `sessionStorage` unless the user opts into persistence; only the active provider's key is sent per request, and server logs never contain keys or study content.
- **Defense-in-depth HTML sanitization & CSP:** Server-side `sanitize-html` allowlist plus client-side `DOMPurify`, backed by per-request cryptographic CSP nonces in `src/proxy.ts` and strict security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`).
- **SSRF hardening:** URL fetcher validates all IPv4/IPv6 records against private/reserved/embedded ranges, pins the resolved IP on the outbound socket, re-validates redirects, and limits size and timeout; Web Push reminders enforce an endpoint allowlist and `publicOnlyLookup`.
- **Opaque PIN sessions & abuse controls:** `scrypt`-hashed PINs, 256-bit opaque session cookies (`HttpOnly`, `SameSite=Lax`, SHA-256 stored on disk with `0600` permissions), 30-day absolute / 14-day idle expiration, generation-based revocation on PIN rotation, PIN brute-force lockouts, same-origin checks on private mutations, sliding-window rate limiting, and allowlisted AnkiConnect proxy actions.
