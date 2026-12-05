# Anki Studio v1 cross-review

Reviewed `62c9e7b` (i18n), `14d6228` (English README and tutorial), and the public routes and their shared server code at `14d6228`. The deployment assumption is public mode on Vercel with browser storage, browser-to-AnkiConnect delivery, and a visitor-provided provider key. **Test-confirmed** means an added unit test demonstrates the issue. **Code-confirmed** means the current behavior follows directly from the checked-in control flow. **Suspected** means the consequence depends on a browser, provider, deployment, or workload that was not exercised.

## Critical

No critical findings identified.

## High

### H1. New generation replaces an active review

**Test-confirmed at the draft gate.** [use-review-drafts.ts:388](../../src/hooks/use-review-drafts.ts#L388), [tab-workspace.tsx:176](../../src/components/app/tabs/tab-workspace.tsx#L176), [tab-workspace.tsx:380](../../src/components/app/tabs/tab-workspace.tsx#L380). A learner edits a generated batch, then submits more source material in the same study tab. An active review leaves the generation gate open. Success writes a new review under the same tab ID and carries over only pending delivery records. The old edits and reviewer decisions disappear from both the workspace and its saved draft. The hook test confirms that an active edited batch leaves the gate open.

Guard active drafts with undelivered work and offer an explicit, scoped replace action. Check the current draft at completion as well so an edit made while generation is running receives the same protection.

```ts
const unfinished = review?.items.some(
  ({ status }) => status === "pending" || status === "failed",
) ?? false;
const generationBlocked = existingGenerationBlock || unfinished;
```

### H2. Public rate limits are local to a function instance

**Code-confirmed scope.** [rate-limit.ts:14](../../src/lib/server/rate-limit.ts#L14), [rate-limit.ts:71](../../src/lib/server/rate-limit.ts#L71), [deployment.ts:160](../../src/lib/server/deployment.ts#L160), [guard.ts:14](../../src/lib/server/guard.ts#L14). With only `ANKI_STUDIO_MODE=public` set, extraction, voice synthesis, and model discovery share one network quota on each instance with no per-client bucket. One busy client can consume the allowance other visitors need. Concurrent instances and cold starts each have their own allowance, so the in-memory global counter cannot enforce a deployment-wide budget. The new unit test confirms the shared bucket behavior when no proxy identity is configured.

Use a rate limit at Vercel's firewall with its platform IP counting key, and keep the local counter as a per-instance safeguard. For an application-side client bucket behind direct Vercel ingress, use the platform's documented overwritten header. Verify that any additional trusted proxy overwrites the chosen header along every ingress path. Arbitrary header names are currently accepted by the app's opt-in configuration, which makes provenance depend on the operator. [Vercel request headers](https://vercel.com/docs/headers/request-headers#x-forwarded-for), [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

```dotenv
ANKI_STUDIO_MODE=public
ANKI_STUDIO_TRUSTED_IP_HEADER=x-forwarded-for
```

## Medium

### M1. YouTube extraction uses a separate outbound fetch policy

**Code-confirmed policy gap.** [extract/route.ts:12](../../src/app/api/extract/route.ts#L12), [extract.ts:47](../../src/lib/server/extract.ts#L47), [ssrf.ts:271](../../src/lib/server/ssrf.ts#L271). Generic extraction validates all resolved addresses, pins the connection, revalidates redirects, and caps decoded bytes. The YouTube route passes a video ID to `youtube-transcript-plus`. The installed dependency makes subsequent requests using caption URLs returned by the upstream player. Its default fetch and response reads lack the route's destination and byte restrictions. Slow caption retrieval can consume the function budget across several attempts. Reaching a disallowed destination depends on an unexpected upstream response and was not verified. Generic extraction also awaits DNS outside the abortable HTTP request, and Cheerio builds and walks a full tree before the result is clipped.

Apply one deadline to the complete extraction, including DNS and all language attempts. Use the dependency's three fetch hooks with an exact HTTPS host allowlist, public address pinning, a denied-by-default redirect policy, and bounded response reads. Bound the text traversal as well as the downloaded bytes.

```ts
const signal = AbortSignal.timeout(EXTRACTION_DEADLINE_MS);
const boundedFetch = (params: FetchParams) =>
  fetchApprovedYoutubeResponse(params, { signal, maxBytes: MAX_CAPTION_BYTES });
await fetchTranscript(videoId, {
  signal, videoDetails: true, retries: 0,
  videoFetch: boundedFetch, playerFetch: boundedFetch, transcriptFetch: boundedFetch,
});
```

### M2. Export limits miss expanded work and the hosted payload cap

**Code-confirmed limits. Suspected instance saturation.** [apkg/route.ts:14](../../src/app/api/apkg/route.ts#L14), [api.ts:94](../../src/lib/schemas/api.ts#L94), [apkg.ts:242](../../src/lib/server/apkg.ts#L242), [apkg.ts:268](../../src/lib/server/apkg.ts#L268), [errors.ts:49](../../src/lib/server/errors.ts#L49). Export accepts JSON and produces an archive, with no untrusted ZIP extraction step. The request is bounded by total body bytes, per-field limits, media counts and decoded media bytes. Export work also depends on the number of generated SQLite card rows because each distinct cloze creates a row. SQLite export, ZIP compression, and the response copy run synchronously and can overlap in memory. A normal audio-rich export can exceed Vercel's default 4.5 MB envelope even when it fits the app's 8 MiB request limit. The platform separately documents a beta opt-in for larger request bodies. No resource exhaustion threshold was measured. The new unit tests cover the streamed JSON byte cap and media-reference integrity. [Vercel function limits](https://vercel.com/docs/functions/limitations), [Vercel payload error](https://vercel.com/docs/errors/function_payload_too_large)

Count expanded rows and budget encoded and decoded media before allocating the SQLite database. Batch exports against the deployed request and response budgets and reuse the existing retry UI. Set schema-sized body caps on small JSON routes such as [check-key/route.ts:13](../../src/app/api/check-key/route.ts#L13) and [extract/route.ts:13](../../src/app/api/extract/route.ts#L13), which currently inherit the 4 MiB default.

```ts
const rows = cards.reduce(
  (total, card) => total + (card.type === "cloze" ? clozeNumbers(card.front).length : 1),
  0,
);
if (rows > MAX_EXPORT_ROWS) {
  throw new ApiError(413, "Divida a exportação em lotes menores.", "too_many_export_rows");
}
```

### M3. Provider diagnostics can cross the request boundary

**Code-confirmed forwarding. Suspected credential exposure.** [llm.ts:282](../../src/lib/server/llm.ts#L282), [errors.ts:16](../../src/lib/server/errors.ts#L16), [tts.ts:24](../../src/lib/server/tts.ts#L24), [tts.ts:125](../../src/lib/server/tts.ts#L125). If a provider includes part of submitted material in a 400 response, the app forwards the first 200 characters of the provider error to the browser. Unexpected TTS errors can reach server logs as raw messages or objects. Secret exposure depends on what upstream services and libraries include in errors. The ordinary invalid-key branches and generic API fallback use fixed messages. Credentialed TTS fetches should also reject redirects, since provider-specific key headers need explicit handling at origin boundaries.

```ts
return new ApiError(400, `${name} recusou o pedido.`, "llm_bad_request");
// For provider calls, record a fixed event name, provider ID and status.
const response = await fetch(url, { ...options, redirect: "error" });
```

### M4. Language changes reload while local work is still live

**Code-confirmed lifecycle.** [settings-dialog.tsx:99](../../src/components/app/settings/settings-dialog.tsx#L99), [client.ts:24](../../src/lib/i18n/client.ts#L24), [use-review-drafts.ts:150](../../src/hooks/use-review-drafts.ts#L150), [material-input.tsx:50](../../src/components/app/cards/material-input.tsx#L50). Changing language reloads the entire document. Pasted material and loaded source text live in component state and are lost on reload. Edits queued during the 250 ms autosave window can also disappear, and an in-flight generation result may never reach the workspace. No reload timing test was added.

Apply the locale to the live provider and document, then persist the preference for the next server render. Keep the workspace mounted across the update. A reload-based implementation needs to await the draft queue, preserve material, and account for active requests.

```ts
saveLocaleCookie(nextLocale);
setLocale(nextLocale);
document.documentElement.lang = HTML_LANG[nextLocale];
document.documentElement.dataset.locale = nextLocale;
```

### M5. Async review and delivery are keyed to old card snapshots

**Code-confirmed state mismatch.** [tab-workspace.tsx:114](../../src/components/app/tabs/tab-workspace.tsx#L114), [tab-workspace.tsx:125](../../src/components/app/tabs/tab-workspace.tsx#L125), [review.ts:72](../../src/lib/review.ts#L72), [plan-review.tsx:175](../../src/components/app/cards/plan-review.tsx#L175), [card-item.tsx:37](../../src/components/app/cards/card-item.tsx#L37). If a learner corrects an answer while the reviewer is running, the old result still attaches to that card. Applying its full replacement can overwrite the correction. Similarly, changing an included card during audio generation can result in Anki receiving the old text and the UI marking the newer text sent. The send callback matches by ID and the edit control stays enabled until the status changes.

Track the submitted content revision for each card and discard stale suggestions. For deliveries, either lock the submitted card revisions until completion or show that an older revision was sent and leave the newer revision editable.

```ts
const snapshot = submittedById.get(item.card.id);
if (snapshot?.revision !== item.revision) return item;
return { ...item, review: reviewById.get(item.card.id), reviewResolved: undefined };
```

### M6. Backup omits review drafts

**Test-confirmed.** [backup.ts:17](../../src/lib/client/backup.ts#L17), [storage.ts:42](../../src/lib/schemas/storage.ts#L42), [TUTORIAL.md:132](../TUTORIAL.md#L132). A user follows the migration instructions, restores the backup in a new browser, and loses in-progress review edits and any pending delivery records. The regression test round-trips the real backup functions across two isolated IndexedDB instances.

Add a backward-compatible optional field, export saved drafts, and import them after their tabs. Preserve existing in-progress drafts on conflict and present the conflicting imported drafts for recovery.

```ts
reviewDrafts: z.array(reviewDraftSchema).default([]),
// After importing tabs, import each draft with a transactional conflict check.
```

### M7. Template matching changes text

**Test-confirmed overlap.** [core.ts:69](../../src/lib/i18n/core.ts#L69), [en.ts:231](../../src/lib/i18n/en.ts#L231), [plan-review.tsx:284](../../src/components/app/cards/plan-review.tsx#L284), [toast.ts:10](../../src/lib/client/toast.ts#L10). The first matching template wins. The generic deck-import template consumes the no-AI qualifier as part of the deck name when given assembled text. The import dialog already uses explicit variables, so the test exercises the generic translator directly. The delivery and toast paths also translate opaque provider or model strings, so a warning such as `3 erros` can become `3 lapses` outside the study statistics context. Client API adaptation and the toast wrapper can translate the same message twice.

Regex literals are escaped and compiled once. Current templates have a fixed number of captures, so exponential backtracking was not established. Multiple wildcard captures can generate substantial backtracking on a long non-matching string and each miss scans the template list. Browser-side latency was not measured. Also restrict dictionary and interpolation lookups to own properties to keep inherited values out of the translation contract.

Use typed message IDs and variables at producer boundaries and render raw user and model text verbatim. For legacy assembled messages, bound input length, match only known error templates, and prefer more specific templates over broad ones.

```ts
const own = (dictionary: Record<string, string>, key: string) =>
  Object.hasOwn(dictionary, key) ? dictionary[key] : undefined;
const message = catalog[locale][error.messageId];
return message ? interpolate(message, error.vars) : error.fallback;
```

### M8. Edited card styles cross into Anki under a wider policy

**Code-confirmed policy difference. Suspected downstream impact.** [sanitize.ts:51](../../src/lib/server/sanitize.ts#L51), [card-html.tsx:37](../../src/components/app/cards/card-html.tsx#L37), [plan-review.tsx:35](../../src/components/app/cards/plan-review.tsx#L35), [security-headers.ts:79](../../src/lib/server/security-headers.ts#L79). AI output and APKG fields pass through the server's tag, attribute and CSS allowlists. Edited HTML sent directly to Anki allows a general inline style attribute under DOMPurify, so edited formatting can introduce outbound resource references in a renderer whose policy permits them. Script execution was not established. The browser uses a fresh nonce, disallows inline script attributes, blocks frames and objects, and limits image origins. The CSP unit test confirms that the renderer and response receive the same policy. The browser CSP allows connections on every localhost port for AnkiConnect compatibility, which is wider than the default integration needs.

Share a narrow style policy across preview and both delivery paths. Keep the localhost connection allowance scoped to the actual integration origin where deployment and custom-port support permit.

```ts
const clean = DOMPurify.sanitize(html, {
  ...PURIFY_CONFIG,
  ALLOWED_ATTR: ["class", "colspan"],
  ALLOW_DATA_ATTR: false,
});
```

## Low

### L1. Language weights are ignored

**Test-confirmed.** [core.ts:52](../../src/lib/i18n/core.ts#L52). Without a saved cookie, a browser or gateway can send a less-preferred supported locale earlier in the header than a more-preferred one. The less-preferred locale wins today, even when its quality is zero. A valid cookie correctly takes precedence. [RFC 9110 quality values and Accept-Language](https://www.rfc-editor.org/rfc/rfc9110.html#section-12.5.4)

```ts
if (isLocale(cookieValue)) return cookieValue;
const supported = parseLanguageRanges(acceptLanguage).filter(
  ({ base, q }) => isLocale(base) && q > 0,
);
supported.sort((left, right) => right.q - left.q);
return supported.find(({ base }) => isLocale(base))?.base ?? DEFAULT_LOCALE;
```

### L2. API locale parsing can fail on an invalid preference

**Code-confirmed.** [server.ts:4](../../src/lib/i18n/server.ts#L4), [layout.tsx:11](../../src/app/layout.tsx#L11), [llm.ts:67](../../src/lib/server/llm.ts#L67), [apkg/route.ts:55](../../src/app/api/apkg/route.ts#L55). A malformed locale preference from a client can make URI decoding throw and turn a generation request or export into a generic 500. The layout uses the framework cookie parser and has its own locale extraction path. Normalize both paths and treat unparsable preference values as absent.

```ts
try {
  return decodeURIComponent(value);
} catch {
  return undefined;
}
```

### L3. Render-time client fallbacks can differ from the layout locale

**Suspected hydration regression if used in SSR-rendered content.** [layout.tsx:43](../../src/app/layout.tsx#L43), [i18n-provider.tsx:6](../../src/components/app/common/i18n-provider.tsx#L6), [client.ts:7](../../src/lib/i18n/client.ts#L7), [card-html.tsx:59](../../src/components/app/cards/card-html.tsx#L59). The layout passes the resolved locale into the provider and sets both HTML attributes, so ordinary localized SSR has a shared source. A component rendering with `tc()` outside that context would use Portuguese on the server and the HTML locale on the client. Rendering a card preview in initial SSR would likewise start with empty server HTML and populated client HTML. Existing review data loads on the client. The global error boundary is intentionally independent of the provider and uses fixed English and Portuguese copy.

```tsx
const t = useT(); // Shared server/client locale during initial render.
return <p>{t("Histórico")}</p>;
```

### L4. The LLM directive applies more broadly than needed

**Code-confirmed scope. Suspected output-quality impact.** [core.ts:115](../../src/lib/i18n/core.ts#L115), [llm.ts:184](../../src/lib/server/llm.ts#L184), [prompts/review.ts:22](../../src/lib/server/prompts/review.ts#L22). The language comes from a fixed enum, which keeps arbitrary cookie or header content out of the system prompt. The same directive is sent for each non-Portuguese call and each retry. This adds a fixed amount of input text per call, including calls for routing and classification. A reviewer asked for English explanations and French card suggestions receives both the broad human-readable text instruction and the card-language exception. No provider behavior or token cost was measured. Specify the output fields that use the UI locale inside each relevant prompt.

```ts
const languageRule =
  `Write summary and issues in ${uiLanguage}. Keep suggestion.front and suggestion.back in ${cardLanguage}.`;
```

### L5. Privacy docs omit the hosted relay and some request contents

**Code-confirmed documentation mismatch.** [README.md:57](../../README.md#L57), [TUTORIAL.md:117](../TUTORIAL.md#L117), [client/api.ts:77](../../src/lib/client/api.ts#L77), [api.ts:18](../../src/lib/schemas/api.ts#L18), [tab-workspace.tsx:151](../../src/components/app/tabs/tab-workspace.tsx#L151). The README says the key only goes to the provider, and the tutorial says only source material and APKG card content leave the computer. The browser sends the key to the Anki Studio API for forwarding, and optional features send context, deck and card samples, or text for speech. A user deciding whether to paste sensitive notes or deck content could miss those transfers.

```md
On the hosted site, Anki Studio's API receives your provider key for each
request and forwards it to the selected provider. Generation and review send
the study content and any relevant context or deck samples. Voice synthesis
sends the text to the selected speech service. APKG export sends the selected
cards and media to Anki Studio to build the download.
```

---

## Status after consolidation (2026-11-30)

| Finding | Status |
| --- | --- |
| H1 New generation replaces an active review | **Fixed.** `hasUnsentReview` in the draft snapshot. Manual generation asks for confirmation, and material sent from Home or Weak spots waits ("paused") instead of replacing the review. A full block was rejected because there is no "finish review" action, so it would trap the user. |
| H2 Rate limits local to an instance | **Partly addressed** in `v1/core-prod` (pluggable store and IP header handling). **Action:** enable a Vercel WAF rate-limit rule at deploy time. |
| M1 YouTube fetch policy | Backlog |
| M2 Export limits vs. hosted payload cap | Backlog. Batch exports above about 4 MB. |
| M3 Provider diagnostics forwarded | **Fixed.** Fixed message for provider 400 errors. |
| M4 Language change reloads the page | **Fixed.** Live switch through the provider. The cookie keeps the choice for the next server render. |
| M5 Async review and delivery keyed to old snapshots | Backlog |
| M6 Backup omits review drafts | **Fixed.** Optional `reviewDrafts` in the backup. A draft already open in the browser wins on conflict. |
| M7 Template matching changes text | **Fixed.** Most specific template first, own-property lookups and a 600-character input cap. |
| M8 Edited card styles policy | Backlog |
| L1 Language weights ignored | **Fixed.** |
| L2 Invalid locale cookie | **Fixed.** |
| L3 Render-time fallbacks | No change needed (no SSR use of `tc()`). |
| L4 LLM directive scope | Backlog |
| L5 Privacy docs | **Fixed** in README, TUTORIAL and the UI copy (the key passes through the API, which doesn't store it). |

Every `it.fails` regression test is now a normal passing test.
