# UX/UI audit: Anki Studio

> Audited on **2026-11-30** from `docs/screenshots/en/*.png` and a read-only pass over `src/components/app/**`.
> **On the design references:** both the Mobbin and Refero lookups failed because each requires a paid subscription. The patterns cited below (Duolingo, Linear, Notion, Quizlet, RemNote, Cursor) come from public product knowledge, not from screen-level research. Treat them as directions, not specs.

## TL;DR: top 5 fixes

| # | Fix | Priority | Main files |
| --- | --- | --- | --- |
| 1 | **Show value before asking for a key.** Ship a sample tab with ready-made sample cards and ask for the AI key at the moment of the first **Generate** | P0 | `onboarding/onboarding.tsx`, `onboarding/step-key.tsx`, `studio.tsx`, new `lib/shared/sample-plan.ts` |
| 2 | **Stop losing the key every session.** Ask "Remember on this device?" inline in onboarding, and when a returning user has no key, show a one-field re-entry card instead of a Settings alert | P0 | `onboarding/step-key.tsx`, `llm/key-field.tsx`, `studio.tsx`, `lib/client/settings.ts` |
| 3 | **Make Anki a just-in-time step with .apkg as an equal path.** Warn about the Chrome local-network prompt *before* polling starts | P0 | `onboarding/step-anki.tsx`, `anki/anki-setup-guide.tsx`, `cards/plan-review.tsx` |
| 4 | **Re-order Home around the main action.** Capture or generate first, then due today, with gamification below. Add a real empty state when there are no tabs | P0 | `home/home-view.tsx`, `home/quick-capture.tsx`, `game/level-card.tsx` |
| 5 | **Speed up review.** Add a sticky "Send N to Anki" bar, keyboard shortcuts and a cost or credit estimate before Generate | P1 | `cards/plan-review.tsx`, `cards/card-item.tsx`, `cards/material-input.tsx` |

---

## 1. First run and onboarding (biggest drop-off risk)

**What happens today (5 steps: Welcome → Your AI → Connect Anki → Your data → First tab)**

- **Welcome** (`step-welcome.tsx`) asks for a name and lists 3 features. There is no value yet, and the name field is the first input the user sees. The `onboarding-welcome.png` screenshot was also taken during the fade-in animation, so the README shows an almost blank page (see §9).
- **Your AI** (`step-key.tsx`) is a long screen: a combo suggestion, a grid of 6 providers, a provider detail card with prices per million tokens, the key field, a model field and the reviewer toggle with a second model picker. A student who has never heard of an "API key" has to leave the app, create an account at DeepSeek, **add credit** (DeepSeek is prepaid), make a key and come back. The page shows prices in "per million tokens", which means nothing to the target user.
- **Keys are session-only by default** (`lib/client/settings.ts` keeps them in `sessionStorage` unless "Remember keys" is on in Settings, and the tutorial confirms this). A user who finishes onboarding, closes the browser and comes back the next day sees "Configure your AI" and has to find and paste the key again. This is a silent **day-2 retention killer**.
- **Connect Anki** (`step-anki.tsx` + `anki-setup-guide.tsx`) has 6 numbered steps with nicely drawn mock windows. That is good, but step 6 (editing `webCorsOriginList` in AnkiConnect's JSON config) is the hardest step and comes last. The step also **starts polling AnkiConnect every 3 s as soon as it opens**. On Chrome 142+, requests to localhost from a public site trigger a **local-network-access permission prompt** ([UIUC KB](https://help.uillinois.edu/TDClient/37/uic/KB/PrintArticle?ID=2993), [Localtonet](https://localtonet.com/blog/chrome-local-network-access-apis-websockets)). The polling may make that prompt appear before the user has read the explanation, and if they click "Block", every later attempt fails silently. **(Hypothesis: verify in Chrome on the hosted demo.)**
- **Your data** (backup import and vocabulary) is irrelevant for a brand-new user.
- **First tab** comes last, so the user does 4 steps before seeing anything the product actually does.

**Recommended changes**

| ID | Change | Files | Expected impact |
| --- | --- | --- | --- |
| O1 (P0) | **Value first.** Cut onboarding to **Welcome (choose a path) → First tab (template or Anki decks) → done**. Open the tab with a **pre-filled sample material and a pre-generated sample review**. That is static JSON, so it costs nothing and needs no key. The user can click around the review UI (apply a fix, uncheck a card) before any setup. Ask for the key the first time they click **Generate** on their own material. This follows Duolingo's "do a lesson before you sign up" and Notion's template-first empty state. | `onboarding/onboarding.tsx` (STEPS), `onboarding/step-tab.tsx`, `studio.tsx`, `tabs/tab-workspace.tsx`, new `src/lib/shared/sample-plan.ts` | Time to the first moment of value drops from ~5+ minutes (key + Anki) to under 30 s. This is the largest expected lift in activation. |
| O2 (P0) | **Key step for non-developers.** Default to the **recommended combo** (already in `RECOMMENDED_COMBO`), collapse the provider grid under "Choose another provider", hide per-million-token prices behind "Details", and show only "≈ $0.75 per 100 materials (≈ 1 cent each)". Add a 3-step mini guide for DeepSeek ("Create account → add $2 → copy key"), and mention the Gemini and Groq free tiers as "Try without paying". | `onboarding/step-key.tsx`, `llm/provider-facts.tsx`, `llm/key-field.tsx` | Fewer people give up at the key step and fewer pick the wrong provider. |
| O3 (P0) | **Remember the key.** Put a "Remember on this device" checkbox under the key field, with one line of explanation (on by default on a personal device, off with a "shared computer?" hint). When a key is missing on a return visit, show an **inline one-field card** ("Paste your DeepSeek key to continue", with a Test button) at the top of the workspace instead of the generic alert that opens Settings. | `llm/key-field.tsx`, `onboarding/step-key.tsx`, `studio.tsx` (the `!hasAi` Alert), `lib/client/settings.ts` | Removes the day-2 drop-off. |
| O4 (P0) | **Anki just in time.** Remove Anki from first-run onboarding. Show the setup the first time the user clicks **Send to Anki**, in a sheet with two equal choices: **"Connect Anki (2 min, one time)"** or **"Download .apkg instead"**. Inside the guide, **move the CORS step up** and show a callout *before* polling starts: "Chrome will ask to allow access to devices on your local network. Click **Allow**." Only start the 3 s polling after the user clicks "I've installed it, check now". | `onboarding/step-anki.tsx`, `anki/anki-setup-guide.tsx` (`LiveCheck`), `cards/plan-review.tsx`, `anki/anki-connect-dialog.tsx` | Fewer blocked local-network prompts, and nobody gets stuck on an optional step. |
| O5 (P1) | **Copy-paste the whole AnkiConnect config.** Instead of "replace the `webCorsOriginList` line", give the full default config JSON with the origin already filled in and one Copy button ("Select all in the Config window, paste, Save"). Editing one line inside JSON is where non-technical users break the file. | `anki/anki-setup-guide.tsx` | Fewer broken configs. |
| O6 (P1) | **Move "Your data" out of first run** into Settings → General and into the empty state for returning users ("Moving from another browser? Import a backup"). | `onboarding/onboarding.tsx`, `onboarding/step-data.tsx`, `home/home-view.tsx` | One step fewer. |
| O7 (P2) | Ask for the name later, inline on Home. The greeting link already exists in `home-view.tsx`. | `onboarding/step-welcome.tsx` | Less friction on the first screen. |

---

## 2. Home: information hierarchy

**Today (`home-view.tsx`, `home.png`):** greeting, due count, "Open Anki" → *What did you learn today?* (only **if tabs exist**) → **Level card plus 3 achievement cards** → 3 stat tiles → "deck without a tab" banner → 30-day chart plus due-by-deck → weak spots → "Create tabs" button (**only when there are no tabs, at the very bottom**).

**Problems**
1. **Gamification takes the best screen space.** The level card and achievements fill the whole second fold on desktop. The app's job is to make cards, but the main action is one dashed box among many.
2. **Empty state:** with zero tabs, quick capture is hidden and the only CTA is a button at the bottom of a page full of "–" tiles. A new user who skipped onboarding gets a dashboard with nothing to do.
3. **Mixed data sources with the same visual weight.** Reviews today, Streak and the chart come **from Anki**. Cards created, Level and achievements come **from the app**. "Streak 30 days" next to "Cards created 0" is confusing.
4. **"Due today, by deck"** repeats the header line ("62 flashcards to review today").

**Recommended changes**

| ID | Change | Files | Impact |
| --- | --- | --- | --- |
| H1 (P0) | New order: **(1)** capture box as the hero, with an inline tab picker when there are tabs and a short template list when there are none. **(2)** "Due today" as a single compact row with per-deck chips and Study buttons. **(3)** Weak spots teaser. **(4)** Progress: a level and streak strip, with achievements moved to their own page (already in the sidebar). Linear's home puts "what needs you" first. Duolingo puts the next lesson first and the stats on a side panel. | `home/home-view.tsx`, `game/level-card.tsx` | The main action is visible above the fold. |
| H2 (P0) | **Empty state with no tabs:** 3 template cards ("General study", "Language i+1", "From my Anki decks"), each starting the sample flow from O1. Never render "–" tiles. Hide the stat tiles until Anki is connected or a first card exists. | `home/home-view.tsx`, `onboarding/step-tab.tsx` (reuse its options) | Clear first action. |
| H3 (P1) | Label the sources: a small "from Anki" / "from Anki Studio" caption, or group them as "Your Anki today" and "Your progress here". | `home/home-view.tsx` | Fewer contradictory-looking numbers. |
| H4 (P2) | Rename *What did you learn today?* → keep it, but add the routing explanation as a subtle hint ("We'll pick the right tab"). The `Ctrl+Enter` shortcut already exists. Show it as a hint. | `home/quick-capture.tsx` | Discoverability. |

---

## 3. Generate → review → send

**Today:** the material input has four mode buttons (Text / PDF / Link / YouTube) → Generate → a toast "N cards ready" → a "Draft saved" bar → a plan card (title, level chips, "routing 94%", coverage, destination deck, the card list) → footer with **Download .apkg** and **Send N to Anki** at the end of the list. The reviewer summary appears as a green card above the list, and each card gets an "Apply fix / Ignore" box (`reviewer.png`). The core of this flow is strong. The per-card fix diff is the product's best moment.

**Problems**
- With 15–30 cards the **Send** button is far below the fold, especially on mobile.
- There are **no keyboard shortcuts**. Reviewing 30 cards takes many precise mouse clicks on 24 px icon buttons (`size="icon-xs"` in `card-item.tsx`).
- **Nothing is estimated before Generate.** A 100-page PDF can be split into up to 8 parts (`MAX_PARTS`) and the user doesn't know the cost or time. With paid credits this becomes essential.
- **Jargon:** "routing 94%", "0 in library", "Coverage:". The "Draft saved" bar is a full-width card for a passive state.
- **Four source modes** make the user classify their own input, while Home's quick capture already accepts "text or link or PDF" in one box.
- Tab deletion uses `window.confirm` (`tab-workspace.tsx`), which doesn't match the visual style and can't be translated reliably.

**Recommended changes**

| ID | Change | Files | Impact |
| --- | --- | --- | --- |
| R1 (P1) | **Sticky action bar** at the bottom of the review: "12 of 15 selected · Apply all fixes · Download .apkg · **Send 12 to Anki**". | `cards/plan-review.tsx` | Fewer scroll trips. Mobile becomes usable. |
| R2 (P1) | **Keyboard-first review** (the Linear pattern): `J/K` to move, `X` to include or exclude, `E` to edit, `A`/`I` to apply or ignore a fix, `⌘/Ctrl+Enter` to send, `?` for a cheat sheet. Show a visible focus ring on the current card. | `cards/plan-review.tsx`, `cards/card-item.tsx` | Reviewing becomes faster than writing cards, which is the community's main complaint (see market.md §2). |
| R3 (P1) | **Estimate before Generate:** "≈ 3 parts · ≈ 2¢ with DeepSeek + Groq", or "uses 3 credits" on the hosted plan. Use `splitMaterial` to count the parts. | `cards/material-input.tsx`, `lib/shared/text.ts` (read-only use) | Trust, and it prepares for paid credits. |
| R4 (P1) | **One smart input.** A single textarea that detects URLs (YouTube vs page) and accepts dropped files, with the explicit mode as an advanced option. Reuse the logic from quick capture. | `cards/material-input.tsx`, `home/quick-capture.tsx` | Fewer decisions. |
| R5 (P1) | **Staged progress:** "Reading… → Writing cards (part 2 of 3) → Second model reviewing…", instead of a spinner and a toast. | `tabs/tab-workspace.tsx`, `cards/plan-review.tsx` | Long PDFs feel less like a hang. |
| R6 (P2) | Copy: "routing 94%" → "Matched to this tab" (show the % in a tooltip). "0 in library" → "No past materials yet". Turn "Draft saved" into an inline status next to the plan title. | `cards/plan-review.tsx`, `tabs/tab-workspace.tsx`, `cards/review-draft-controls.tsx` | Clarity. |
| R7 (P2) | Replace `window.confirm` with the shadcn `AlertDialog` (destructive style). | `tabs/tab-workspace.tsx` | Consistency and a11y. |

---

## 4. Empty and edge states

| State | Today | Recommendation | Files |
| --- | --- | --- | --- |
| No tabs | A dashed box saying "No tabs yet" plus a button (in the workspace), or a button at the bottom of Home | Templates plus the sample flow (H2/O1) | `studio.tsx`, `home/home-view.tsx` |
| No AI key | A generic Alert at the top of *every* view with "Configure" → Settings dialog | Inline key card in context (O3). Hide the alert on Home and Weak spots until the user tries an AI action | `studio.tsx` |
| Anki not connected | An amber banner on Home plus "–" tiles plus "Connect Anki to see the chart" | One banner only, and hide the dependent tiles instead of showing "–" | `home/home-view.tsx` |
| Weak spots with no lapses or no Anki | — (not captured) | Explain why ("you need about 2 weeks of reviews") and link to the guide | `weak-spots/weak-spots-view.tsx` |
| Generation error | A toast with the server message | An inline error in the material card with Retry and, for key errors, "Check your key" | `cards/material-input.tsx`, `tabs/tab-workspace.tsx` |

---

## 5. Mobile (`mobile.png`)

| ID | Issue | Fix | Files |
| --- | --- | --- | --- |
| M1 (P1) | The tab header puts "Tab prompt" and "⋯" **beside** the title, which squeezes the name and goal into a column about 130 px wide ("General / study" wraps word by word) | Stack the actions under the text below `sm`, or move "Tab prompt" into the ⋯ menu on mobile | `tabs/tab-workspace.tsx` (header) |
| M2 (P1) | The horizontal tab strip cuts off ("New ta…") with no scroll affordance, and Home, Weak spots and Achievements sit in a separate strip | Add a bottom navigation bar on mobile (Home · Tabs · Weak spots · Settings) with the tab list in a sheet, as Quizlet and Duolingo do. At minimum, add edge fades | `studio.tsx` (nav) |
| M3 (P1) | 24 px icon buttons (`icon-xs`) for listen, show and edit are below the 44 px touch-target guideline | Use bigger hit areas on coarse pointers (`pointer-coarse:size-11`) | `cards/card-item.tsx` |
| M4 (P1) | Send is at the end of a long list | Sticky bottom bar (R1), respecting `env(safe-area-inset-bottom)` | `cards/plan-review.tsx` |
| M5 (P2) | Anki Desktop can't be reached from a phone, so mobile users always need .apkg or the PC proxy | On mobile, make "Download .apkg" the primary button and "Send to Anki" secondary unless the proxy is connected | `cards/plan-review.tsx` |

---

## 6. Accessibility

Good things already in place: the onboarding is a labelled `role="dialog"` with focus moved to each step's heading. Status boxes use `aria-live`. The provider cards are a `radiogroup`. Animations respect `motion-reduce` and `disableForReducedMotion`. The chart offers "Show as table". Icon buttons have `aria-label`s.

| ID | Issue | Fix | Files |
| --- | --- | --- | --- |
| A1 (P1) | `text-[10px]` badges ("ready", "free tier") and small chart labels (7 places) | Minimum 12 px (`text-xs`) | `onboarding/step-key.tsx`, `home/reviews-chart.tsx`, `game/*`, `settings/settings-dialog.tsx`, `tabs/tab-workspace.tsx` |
| A2 (P1) | `window.confirm` for destructive actions | `AlertDialog` (R7) | `tabs/tab-workspace.tsx` |
| A3 (P1) | Confetti and an achievement toast fire **while a modal is open** (`new-tab.png` shows "5 achievements unlocked" over the New tab dialog). The toast steals attention and its live region interrupts screen readers mid-form | Award retroactive achievements silently on first run, and queue celebrations until no dialog is open | `game/game-watcher.tsx` |
| A4 (P2) | The primary button's disabled state (light purple, "Send to the right tab") says nothing about *why* it is disabled | Add helper text ("Paste something first") or keep the button enabled and validate on click | `home/quick-capture.tsx` |
| A5 (P2) | The review list has no keyboard model | R2, plus `aria-keyshortcuts` | `cards/plan-review.tsx` |
| A6 (P2) | The pulsing "click here" targets in the Anki guide rely on color plus motion | Already `aria-hidden` mock windows, fine. Make sure the text steps carry all the information (they do) | — |

---

## 7. Visual consistency

| ID | Observation | Recommendation | Files |
| --- | --- | --- | --- |
| V1 (P2) | **Emoji and Lucide icons mixed** inside badges (📦 deck, 🗂️ library) next to Lucide icons everywhere else | Keep emoji only for user-chosen tab icons and use Lucide in system UI | `tabs/tab-workspace.tsx` |
| V2 (P2) | Many accent colors in one viewport: indigo primary, violet gradient, amber (warnings, weak spots, Anki "looking"), emerald (success), orange (weak-spots icon), plus multicolor confetti | Define semantic tokens (`--success`, `--warning`, `--attention`) and use amber only for warnings. Weak spots can use the primary color | `app/globals.css`, `home/home-view.tsx`, `weak-spots/weak-spots-view.tsx` |
| V3 (P2) | Container styles vary: a dashed box (quick capture), solid cards, tinted banners, and the "Draft saved" pill as a full-width card | One card style plus one banner style. Use a dashed border only for drop zones | `home/quick-capture.tsx`, `cards/review-draft-controls.tsx` |
| V4 (P2) | Badge variants are inconsistent for the same kind of info (outline for deck and library, secondary for card types) | One variant for metadata and one for status | `tabs/tab-workspace.tsx` |

---

## 8. Copy

| Where | Today | Suggested |
| --- | --- | --- |
| Pricing unit | "per 100 materials" | Define it once: "a material = up to ~18,000 characters, about a lecture of a few pages" |
| Key step | "Each material costs a few cents" | "About 1 cent per material with the recommended setup" (that matches $0.75/100) |
| Reviewer | "flags errors and confusing questions" | Keep it. **Never** "verifies" or "guarantees" (see market.md §2: a second model can miss errors) |
| Plan chip | "routing 94%" | "Matched to this tab" |
| Badge | "0 in library" | "No past materials yet" |
| Button | "Tab prompt" | "AI instructions" (it says what it is) |
| Onboarding | "Skip setup" (top right, always visible) | Keep it, but land skippers on the sample flow, not an empty dashboard |

---

## 9. Docs and screenshot hygiene (quick wins)

- `docs/screenshots/en/onboarding-welcome.png` was captured mid-animation (`animate-in fade-in` on the step container). Wait for the animation to end, or disable animations with `reducedMotion: "reduce"` in `tests/e2e/readme-screenshots-en.spec.ts`, then regenerate.
- `new-tab.png` shows confetti and an achievements toast over the dialog. Regenerate after A3, or with the game watcher disabled.

---

## 10. UX for the paid tier

### 10.1 Principles

1. **BYOK always shown as an equal, free alternative.** The open-source community will judge the product on this (market.md §2).
2. **Never interrupt a task in progress.** No upgrade prompts in the middle of a review, and nothing that blocks sending cards that were already generated.
3. **Show credits as "materials", never as tokens.**

### 10.2 Where the upgrade prompts appear

| Moment | Pattern | Files |
| --- | --- | --- |
| **Onboarding path choice** (new first screen) | Two large cards: **"Easiest: use Anki Studio credits (30 free materials, sign in with Google)"** and **"Free forever: bring your own AI key (≈ 1¢ per material)"**. This is the "use our plan or your own API key" pattern popularised by AI dev tools such as Cursor | `onboarding/onboarding.tsx`, new `onboarding/step-path.tsx` |
| **Credit meter** | A small pill in the header next to the Anki status ("Credits 182") that appears only for hosted users. Clicking it opens Plan & credits. RemNote shows AI credits in settings the same way | `studio.tsx` header, new `billing/credit-pill.tsx` |
| **Low credits (≤ 20%)** | A quiet inline note under the Generate button: "18 materials left this month · Get more". No modal | `cards/material-input.tsx` |
| **Out of credits** | An inline card in place of Generate, with three options: **Top up (250 for $5)**, **Upgrade to Pro**, **Use your own key (free)**. The material stays in the draft | `cards/material-input.tsx`, `home/quick-capture.tsx` |
| **Premium models** | In the model picker, premium models show "2 credits per material" | `llm/model-picker.tsx` |
| **Settings** | A new "Plan & credits" tab: plan, renewal date, usage chart (reuse `usage-panel.tsx`) and "Manage billing" (Paddle customer portal) | `settings/settings-dialog.tsx`, `settings/usage-panel.tsx` |
| **Never** | Not on Home, not in the review, not during the Anki setup | — |

### 10.3 Pricing page structure (`/pricing`)

1. **Hero:** "Free and open source. Pay only if you don't want to manage an AI key."
2. **Billing toggle:** **Annual** (default, "save 33%") / Monthly. Currency follows the visitor's locale (BRL for Brazil, with Pix shown), via Paddle's localized prices.
3. **Three columns:** **Open source** ($0, your key, self-host) · **Pro** (highlighted, $48/yr · $6/mo) · **Pro Plus** ($96/yr · $12/mo). Each column has the same feature list, with only credits, sync and TTS differing.
4. **"What's a credit?"** with three concrete examples: "a 6-page lecture = 1", "a 20-page PDF chapter (≈ 50,000 characters) ≈ 3", "a list of up to 40 words (the per-request maximum) = 1". **Verify the 20-page example against `splitMaterial` before publishing.**
5. **Trust row:** open source (MIT) · cancel anytime · data stays in your browser unless you turn on sync · Pix accepted.
6. **FAQ:** reuse the landing FAQ (see [landing.md](landing.md)).
7. **Footer CTA:** "Prefer your own key? Start free" next to the main CTA.

### 10.4 The "no key needed" onboarding path

1. **Path choice** → "Use credits" → **Google sign-in**, one tap, with no card required.
2. **First tab:** pick a template, or "From my Anki decks" (only offered if Anki is already detected, without polling).
3. **The tab opens with the sample material pre-filled.** The user clicks **Generate**, which uses 1 of 30 credits, sees the staged progress (R5), then the review with the reviewer's suggestions.
4. **Send:** the just-in-time Anki sheet (O4) offers **Connect Anki** or **Download .apkg**.
5. **After the first successful send:** one celebration (the right moment for confetti), then a quiet "29 free materials left" pill. The first upgrade mention comes only at ≤ 20% of credits left.
