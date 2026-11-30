# Market research: AI flashcard tools and Anki

> Checked on **2026-11-30** unless a line says otherwise. Prices change often. Where an official page could not be read, the figure comes from a third-party page and is marked **(unverified)**.
> BRL conversions use **US$ 1 = R$ 5.80**, which is close to the mid-November 2026 closes (R$ 5.65 on 13 Nov and R$ 5.87 on 18 Nov, per [O Povo](https://mais.opovo.com.br/jornal/economia/2026/11/13/dolar-vai-a-rs-565-e-atinge-maior-nivel-desde-junho-de-2025.html) and [Brasil 61](https://brasil61.com/n/dolar-fecha-em-alta-de-1-45-e-chega-a-r-5-87-bras2617492)). None of the competitors below publish BRL prices on their pricing pages, so every BRL figure is a conversion, not a local price.

## TL;DR

- The market splits into **closed study apps that replace Anki** (Quizlet, Knowt, StudyFetch, Gizmo, RemNote) and **generators that feed Anki** (AnkiDecks, Jungle/Wisdolia, add-ons, Obsidian plugins). Anki Studio belongs to the second group, and it is the only tool found that also **reads your Anki review history back** (weak spots from lapses) and **deduplicates against the target deck**.
- The closest paid competitor is **AnkiDecks** (anki-decks.com). It offers a free tier of 4 deck generations a month, Pro at US$ 7.99/month (US$ 5/month on annual billing) and Ultimate at US$ 20/month, with .apkg export on every plan and an "AI review feedback" quota. Its existence shows that people pay for "AI → Anki", and its prices give a ceiling.
- The real default competitor is **free**: ChatGPT, Claude or Gemini plus a CSV import, or NotebookLM flashcards plus a Chrome extension that pushes them to Anki.
- The Anki community's main objection is **accuracy**, not AI as such. A known write-up found subtle errors in about 3 of 100 AI cards, and a second model **missed** a planted error. "You review every card" and "a second model flags problems" are the right message, but they must not be sold as a guarantee.
- Anki Studio's biggest gap is **setup friction**: an API key, the AnkiConnect add-on, a `webCorsOriginList` edit and, on Chrome, a local-network permission prompt. Every hosted competitor needs only a sign-up.

---

## 1. Competitor landscape

### 1.1 Summary table

| Product | What it is | Free tier | Paid (USD) | ≈ BRL / month | Anki integration |
| --- | --- | --- | --- | --- | --- |
| **AnkiDecks** | Web generator: PDF, video and text to .apkg | 4 deck generations/mo, 10-page docs, 20 AI review feedbacks/mo | Pro **$7.99/mo** or **$5/mo** billed yearly ($60). Ultimate **$20/mo** or **$12/mo** yearly ($144) | Pro R$ 46 (monthly) / R$ 29 (annual) | **.apkg export on every plan**. No AnkiConnect found |
| **Jungle AI** (formerly Wisdolia) | Web and iOS generator of flashcards and MCQs | ~10 generations/mo, 30 pages/doc **(unverified)** | Several tiers reported between $4 and $12/mo **(unverified; official page renders no prices)** | — | Anki export reported by directories **(unverified)** |
| **Quizlet** | Mass-market study sets with AI features | Yes, with ads and limits | Plus **$7.99/mo** or **$35.99/yr**. Plus Unlimited **$44.99/yr** **(unverified; official page blocked)** | R$ 46 / R$ 17 (annual) | None advertised |
| **Knowt** | Notes and flashcards, AI summaries, Quizlet-style | Basic: unlimited sets, no AI summarizers | Ultra **$7.99/mo** billed yearly ($95.99) or **$24.99/mo** monthly | R$ 46 (annual) / R$ 145 (monthly) | Not mentioned on the pricing page |
| **RemNote** | Notes plus SRS, an Anki replacement | 250 AI credits/mo, 3 annotated PDFs | Pro **$8/mo** ($96/yr, 1,000 AI credits). Pro with AI **$18/mo** ($216/yr, 20,000 credits) | R$ 46 / R$ 104 | Imports from Anki (mentioned on site). It replaces Anki rather than feeding it |
| **Mochi** | Markdown SRS app with AI completion | 5,000 AI tokens/mo, local only | Pro **$5/mo** (billed yearly; "saves $12 a year"), 500,000 AI tokens/mo | R$ 29 | "Import and export" listed. Anki not named on the pricing page |
| **Gizmo** | Gamified AI quiz app ("lives") | Free with daily limits **(unverified)** | "Unlimited" plan, weekly or yearly. **Price not found** | — | **Imports** Anki decks (App Store listing) |
| **StudyFetch** | AI tutor, notes and flashcards | Yes | Premium **$19.99/mo**, $96/yr per the App Store **(unverified; official page 404)** | R$ 116 | None found |
| **NotebookLM** (Google) | Source-grounded AI notebook | Free | — | — | No native Anki export. CSV download per a third-party guide. Several Chrome extensions push the cards to Anki via AnkiConnect |
| **Anki-GPT** (add-on 853364085) | Explanations and follow-ups beside cards during review | 75 hosted answers, no key and no sign-up | Plus **$3/mo** or **$24/yr**. Pro **$8/mo** or **$59/yr** (20,000 answers) | R$ 17 / R$ 46 | Native add-on. It **explains** cards rather than generating them |
| **Ankinator, ObsidianKi, AutoAnki** | Open-source plugins and scripts, BYOK | Free | — | — | AnkiConnect. Ankinator supports OpenAI, OpenRouter, Groq, DeepSeek, Mistral and local models |
| **ChatGPT / Claude / Gemini + CSV** | Do-it-yourself | Free tiers | $20-ish chat subscriptions | — | Manual CSV import |
| **Anki Studio** | BYOK web app, open source (MIT) | Everything, you pay the AI provider directly (~$0.75 per 100 materials) | — (this research proposes one) | — | **AnkiConnect direct + .apkg**, subdeck routing, dedupe, lapse analysis |

Other generators found only in listicles and **not verified**: Deckbase ($5.99/mo per [Capterra](https://www.capterra.com/p/10042236/Deckbase/)), Flashcard Maker ($9.99/mo), StudyCards AI ($9.99/mo) and MedAnkiGen. They all show the same pattern: a free tier plus **$5–$10/month**, with Anki export as a feature.

### 1.2 Notes per competitor

**AnkiDecks.** This is the direct competitor: "upload material → Anki deck".
- *Target:* students who already use Anki, many of them in medicine (it has image occlusion quotas).
- *Strengths:* no setup and no key. It does image occlusion, which Anki Studio lacks, exports .apkg on the free plan and has clear monthly quotas.
- *Weaknesses:* quotas are counted in "deck generations", so a long PDF burns them fast. It has no direct AnkiConnect push, no per-subject prompt that improves with use, no read-back of your Anki history and no way to bring your own key. It is closed source.
- *Lesson for us:* quota units should be easy to understand. Its "AI review feedback" quota shows that a reviewer pass is something people pay for.

**Jungle AI (Wisdolia).** wisdolia.com redirects to jungleai.com, and the pricing page renders no prices without JavaScript, so its tiers are **unverified**. Directories report a ~10-generations free tier and Anki export. It started as a browser extension that turns any page into Q&A, so it competes with our quick capture.

**Quizlet.** It is the mass-market default and has the strongest brand among high-school students. It is not an Anki tool. There are conflicting reports that the Q-Chat tutor was retired in 2025. People leave it for Anki to get real spaced repetition, so it is not our target, but its prices anchor student expectations (about $36/yr).

**Knowt.** It is a free Quizlet alternative with AI summaries locked behind Ultra. The gap between monthly ($24.99) and annual ($7.99/mo) billing is aggressive, and it shows how hard student apps push annual plans.

**RemNote.** It asks you to **leave Anki**. Its "AI credits" vocabulary (250, 1,000 or 20,000 per month) is the pattern we recommend copying, and its $8 and $18 tiers bracket what a heavy student pays.

**Mochi.** It is the cheapest serious SRS subscription ($5/mo) and meters AI in tokens. Token counts are hard for students to read, so we should use "materials" instead.

**Gizmo.** It is gamified, mobile-first and imports Anki decks *into* Gizmo. It targets teenagers more than Anki power users.

**StudyFetch.** It is the most expensive of the group (≈ $20/mo) and is an "AI tutor" product. It is not relevant to the Anki audience except as a price anchor.

**NotebookLM.** This is a strategic threat because it is free, made by Google, grounded in your sources and has an ecosystem of "NotebookLM → Anki" Chrome extensions. Our answer has to be the things NotebookLM does not do: review before sending, tab prompts, dedupe against the deck, lapse analysis and i+1 language cards.

**Anki add-ons and BYOK open source.** Anki-GPT shows that the community accepts a **small hosted subscription ($3/mo)** with a **no-key free trial** (75 answers). The open-source BYOK tools (Ankinator and others) target technical users and have no polished UI, no onboarding and no reviewer.

### 1.3 Sources (checked 2026-11-30)

- AnkiDecks pricing, official: https://anki-decks.com/payment/pricing/
- RemNote pricing, official: https://www.remnote.com/pricing
- Knowt plans, official: https://knowt.com/plans
- Mochi pricing, official: https://mochi.cards/pricing/
- Quizlet: the official https://quizlet.com/upgrade returned **HTTP 403**. Figures come from [Zemith](https://www.zemith.com/en/learn/quizlet-pricing) and [Brighterly](https://brighterly.com/blog/quizlet-cost) (third party; Zemith is a competitor).
- StudyFetch: the official /pricing returned **404**. Figures come from [Zemith](https://www.zemith.com/en/learn/studyfetch-pricing) and [App Pricing Lab](https://apppricinglab.com/iap/apple/6663574866).
- Jungle AI: https://jungleai.com (no prices rendered) and [Frontdesk Review](https://frontdeskreview.com/software/ai-study-tools/jungle-ai/) (third party).
- Gizmo: https://gizmo.ai (no prices) and the [App Store listing](https://apps.apple.com/app/id1610516671).
- NotebookLM → Anki: [nlmtools guide](https://www.nlmtools.com/blog/notebooklm-export-quiz) and Chrome extensions such as [Study Cycle Bridge](https://chromewebstore.google.com/detail/study-cycle-bridge-notebo/hibpfanlbdndbmicmlkddjchcbccolho).
- Anki-GPT: [AnkiWeb forum thread by the developer](https://forums.ankiweb.net/t/anki-gpt-explanations-and-follow-up-questions-beside-your-cards/71364) (Oct 2026).
- Open-source BYOK: [Ankinator](https://community.obsidian.md/plugins/ankinator), [AutoAnki](https://github.com/jqhoogland/autoanki), [ObsidianKi](https://github.com/ccmdi/obsidianki).

---

## 2. How the Anki community feels about AI cards

**Method and limits.** Reddit (r/Anki) **could not be read**. Both direct fetches and domain-restricted search were blocked for this research agent. The evidence below comes from the AnkiWeb forums and a widely shared blog post. **Before posting on r/Anki, read the subreddit rules and sidebar yourself**, because the self-promotion rules could not be verified here.

### 2.1 What we found

| Source | Date | Signal |
| --- | --- | --- |
| [AnkiWeb forum: "Anki AI card generators"](https://forums.ankiweb.net/t/anki-ai-card-generators/67940) | Dec 2025 | The poster tried ChatGPT and found that tweaking prompts and fixing formatting took **almost as long as writing cards by hand**. They called the results "pretty mid". The thread got only 4 replies and closed with no clear winner. |
| [De Novo: "AI-generated Anki cards are not to be trusted"](https://denovo.substack.com/p/ai-generated-anki-cards-are-not-to) | Jun 2025 | 100 biology cards from Claude had **2 clear errors plus 1 subtle reversed fact**. **Gemini 2.5 Pro used as a checker missed the planted error and flagged a correct card.** The author's conclusion: use AI only for material you already half-know. A commenter replied that human-made cards have errors too. |
| [Anki-GPT developer thread](https://forums.ankiweb.net/t/anki-gpt-explanations-and-follow-up-questions-beside-your-cards/71364) | Oct 2026 | A successful add-on presents "**nothing changes until you click Apply**, and Undo reverts" as a headline feature. It also spells out what data it sends, including "don't send patient details". |

### 2.2 Common objections, and how Anki Studio answers them

| Objection | Where it comes from | Anki Studio's answer | Residual risk |
| --- | --- | --- | --- |
| "AI cards contain subtle errors." | The De Novo post and general LLM experience | Every card is reviewed before sending. A second model from a different provider flags errors. The server rules require the cards to be faithful to the material. | **The second model can miss errors** (De Novo's checker did). Copy must say "flags likely problems", never "verified". |
| "Making the cards *is* the learning." | A long-standing SRS principle ([SuperMemo's 20 rules](https://www.supermemo.com/en/blog/twenty-rules-of-formulating-knowledge) is the classic text; background reference, not re-fetched) | Reviewing, editing and discarding are active work. The tab prompt learns your style. | Some purists will never accept AI cards. Don't try to convert them. Target people who skip Anki because writing cards takes too long. |
| "It takes as long as doing it by hand." | AnkiWeb forum, Dec 2025 | Per-tab prompts end the prompt-tweaking loop. Server rules fix formatting. Dedupe avoids repeated cards. | First-run setup is long (see the UX audit). |
| "Too many low-value cards / card bloat." | Typical Anki concern (not found verbatim in the fetched pages) | You review and select before anything is sent. "Coverage" summary. | Default card counts should stay conservative. |
| "Privacy: my notes go to a company." | Anki-GPT's own disclosure | No account, data stays in the browser, BYOK, Ollama for fully local use. | The hosted Pro tier changes this story. It needs a clear data policy (see [pricing.md](pricing.md)). |
| "Another subscription." | Inferred from the ~$3–$8 price points that do sell | Free and open source forever with BYOK. Paying is optional and only for convenience. | — |

---

## 3. Anki Studio's differentiators and gaps

### 3.1 Differentiators (verified in the code and docs)

1. **Review gate plus second-model review.** No competitor found combines an explicit review step, a reviewer model from a different provider and per-card "apply fix / ignore". AnkiDecks sells an "AI review feedback" quota, but its review UI was not inspected for this research.
2. **It writes into the user's real Anki.** AnkiConnect push, subdeck routing, skipping existing cards, and dedupe **against the deck's current content** before generating.
3. **It reads Anki back.** Weak spots groups the cards you lapse on most and generates reinforcement cards from a new angle. No competitor found does this.
4. **Tabs that learn.** Each subject has its own AI-written prompt, and the app suggests improvements from your edits and discards. You see the diff before accepting.
5. **Language mode.** i+1 sentences, false-friend warnings and TTS (free Edge voices or paid providers).
6. **Open source (MIT), BYOK, no account.** The cost is transparent (~$0.75 per 100 materials) and Ollama allows fully offline use. This is uncommon among polished apps and matches the values of r/Anki and the open-source community.
7. **Five UI languages** (EN, PT, ES, FR, DE). Most competitors are English-first.

### 3.2 Gaps

| Gap | Who has it | Severity |
| --- | --- | --- |
| Setup: API key, AnkiConnect install, CORS config, Chrome local-network prompt | Hosted competitors need only a sign-up | **High.** This is the main drop-off risk |
| No "no key needed" option | AnkiDecks, Jungle, Anki-GPT (75 free answers) | **High** for non-technical students |
| Data lives in one browser (no sync between devices) | Every hosted app | Medium |
| No image occlusion or image cards | AnkiDecks (image occlusion quota) | Medium for medical students |
| Scanned PDFs (no OCR) | Several hosted tools | Medium |
| YouTube transcripts fail on cloud hosts | — | Medium on the public demo |
| Needs Anki Desktop for direct send (otherwise .apkg) | Same for every Anki tool | Low, inherent to Anki |
| TTS uses Microsoft Edge's unofficial read-aloud endpoint (`msedge-tts`) | — | **Fine for personal and self-hosted use. A risk for a paid hosted service** (see pricing.md) |

---

## 4. Positioning

**For** students and lifelong learners who already trust Anki but don't have time to write good cards,
**Anki Studio** is an open-source AI card studio
**that** turns any PDF, link, video or word list into cards **you review before they reach your deck**, with a second AI checking the first and each subject's prompt getting better as you use it.
**Unlike** AnkiDecks-style generators that hand you a finished deck, or apps like RemNote and Quizlet that ask you to leave Anki,
**Anki Studio** works *inside* your Anki workflow. It sends to your real decks, skips cards you already have and reads your lapses to find your weak spots. It's free and open source when you bring your own key, with an optional hosted plan when you don't want to set one up.

**One-liner:** *"AI drafts the cards. You stay the editor. Anki stays your home."*

**Messaging rules derived from the research**

- Lead with **control and quality**, not volume. Avoid "1,000 cards in seconds". That phrasing triggers the r/Anki "card bloat" and "AI slop" reflex.
- Say "a second model **flags likely errors**". Never say "verified" or "error-free".
- Put **open source, BYOK and no account** in the first screen of any r/Anki post.
- Treat the paid tier as **convenience** ("no key, no setup"), never as a paywall on features the community expects to be free.
