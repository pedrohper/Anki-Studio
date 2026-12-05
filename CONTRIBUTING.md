# Contributing to Anki Studio

Thank you for contributing to Anki Studio! This guide covers local setup, code conventions, adding translations or AI providers, and preparing a pull request.

## Local Setup

**Requirements:** Node.js **22.19+** and **pnpm** (`npm i -g pnpm`).

```bash
git clone https://github.com/pedrohper/Anki-Studio.git
cd Anki-Studio
pnpm install
cp .env.example .env.local
pnpm dev   # http://127.0.0.1:3000
```

Tests mock both AI providers and AnkiConnect, so you do not need an API key or a running Anki Desktop instance to run the test suite.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the Next.js dev server on `127.0.0.1:3000` |
| `pnpm build` | Builds the production bundle |
| `pnpm start` | Runs the production server on `127.0.0.1:3000` |
| `pnpm lint` | Runs Biome lint and formatting checks (`biome check .`) |
| `pnpm lint:fix` | Auto-fixes Biome lint and formatting issues |
| `pnpm typecheck` | Runs strict TypeScript checking (`tsc --noEmit`) |
| `pnpm test` | Runs Vitest unit tests (`tests/unit/`) |
| `pnpm test:watch` | Runs Vitest in watch mode |
| `pnpm test:coverage` | Runs Vitest with V8 coverage on `src/lib/**` |
| `pnpm check` | Runs `pnpm lint && pnpm typecheck && pnpm test` |
| `pnpm test:e2e` | Runs Playwright E2E tests (`tests/e2e/`); run `pnpm build` first |

> First time running E2E locally? Install Chromium once with `pnpm exec playwright install chromium`.

## Code Conventions

- **Formatting & linting:** Managed by **Biome** (`biome.json`: 2 spaces, 120-character line width, auto-organized imports, recommended Next.js and React rules). Run `pnpm lint:fix` before committing.
- **TypeScript:** `strict: true` (`tsconfig.json`). Use the `@/*` alias for imports from `src/`. Avoid `any` unless strictly necessary and documented with a Biome ignore comment.
- **Validation (Zod v4):** Put shared request/response/storage schemas in `src/lib/schemas/`. Validate every API request body, AI JSON output, storage payload, and imported file.
- **Server-only boundaries:** Put server-exclusive logic in `src/lib/server/` and start those files with `import "server-only";` (except modules imported directly by `src/proxy.ts`). Vitest aliases `server-only` to an empty module (`tests/support/empty.ts`) so server units remain easy to test.
- **Comments & commit messages:** Code comments and commit messages in this repository are written in **Portuguese** following **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `build:`, `style:`). Please preserve this convention in code comments and commits. User-facing English docs (`README.md`, `docs/TUTORIAL.md`, `docs/ARCHITECTURE.md`, `docs/SELF_HOSTING.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`) stay in English.
- **Security:** Never log API keys, PINs, cookies, or user study material. Keep provider URLs on the closed allowlist and sanitize any AI-generated HTML.

## Adding a UI String

Anki Studio uses Brazilian Portuguese source strings as i18n keys (`src/lib/i18n/`).

1. Wrap the string in `t("...")` inside React components (`const t = useT();` from `@/components/app/common/i18n-provider`) or `tc("...")` outside React (from `@/lib/i18n/client`). Use `{name}` for variables:
   ```ts
   t("Criar {n} abas", { n: count })
   ```
2. Add the exact Portuguese key and its translation to **every** dictionary file:
   - `src/lib/i18n/en.ts`
   - `src/lib/i18n/es.ts`
   - `src/lib/i18n/fr.ts`
   - `src/lib/i18n/de.ts`
3. Keep all `{var}` placeholder names identical across every dictionary.
4. Run `pnpm test`. `tests/unit/i18n.test.ts` scans all `.ts`/`.tsx` files in `src/` and **fails** if any `t()`/`tc()` literal is missing from `en.ts`, if `es`/`fr`/`de` is missing any key present in `en.ts`, or if placeholder names diverge.

## Adding a New Language

1. Copy `src/lib/i18n/en.ts` to `src/lib/i18n/<code>.ts` (for example, `it.ts`), export the dictionary constant (e.g. `IT`), and translate every value while keeping `{var}` placeholders unchanged.
2. Register the new locale in `src/lib/i18n/core.ts`:
   - Import the dictionary and add its code to `LOCALES`
   - Add it to `DICTIONARIES`
   - Add its native display name to `LOCALE_NAMES`
   - Add its HTML/locale tags to `HTML_LANG` and `OG_LOCALE`
   - Add its English name to `LLM_LANGUAGE` (used in `llmLanguageDirective`)
3. Add the dictionary to `OTHERS` in `tests/unit/i18n.test.ts`.
4. Run `pnpm check` to verify complete coverage and matching placeholders.

## Adding an AI Provider

All AI providers use the OpenAI-compatible Chat Completions client (`src/lib/server/llm.ts`). To add a new provider:

1. **Register the provider** in `src/lib/llm/providers.ts`:
   - Add its ID to `PROVIDER_IDS`
   - Add a `ProviderInfo` entry to `PROVIDERS` (`name`, `tagline`, `baseURL`, `defaultModel`, `keyUrl`, `envKey`, `keyCheck`, `bestFor`, `costTier`, `costPer100`, `priceDetail`, `pricingUrl`, and optional `freeTier` / `localOnly` / `keyless`)
2. **Wire server environment configuration** in `src/lib/server/env.ts`:
   - Add the optional `*_API_KEY` field to `envSchema`
   - Map it in `serverKeyFor()`
   - Document the variable in `.env.example` and `docs/SELF_HOSTING.md`
3. **Add model pricing (optional)** in `src/lib/llm/prices.ts` so the usage panel can estimate USD cost for the provider's default model.
4. **Handle API quirks (if any)** in `src/lib/server/llm.ts` (`buildChatParams`, `createWithFallbacks`, or `checkLlmKey`).
5. **Translate new UI strings** (`tagline`, `bestFor`, `costPer100`, `priceDetail`, `freeTier`) in `src/lib/i18n/{en,es,fr,de}.ts`.
6. **Add unit tests** in `tests/unit/providers-review.test.ts` and run `pnpm check`.

## Pull Request Checklist

Before opening a pull request, make sure:

- [ ] `pnpm check` passes (`biome check`, `tsc --noEmit`, and all Vitest tests)
- [ ] `pnpm build && pnpm test:e2e` passes if you changed UI flows, routing, or security behavior
- [ ] Any new or modified UI strings are added to `en.ts`, `es.ts`, `fr.ts`, and `de.ts`
- [ ] No API keys, `.env.local` files, PINs, or personal data are committed (CI runs Gitleaks)
- [ ] Documentation is updated if you changed environment variables, scripts, or deployment behavior
- [ ] Commit messages follow Conventional Commits
