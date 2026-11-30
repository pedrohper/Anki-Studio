# Monetization and pricing

> Checked on **2026-11-30**. The FX rate used is **US$ 1 = R$ 5.80** (see [market.md](market.md)). Anything marked **(unverified)** could not be confirmed on an official page. Nothing here is tax or legal advice, so the Brazilian tax questions at the end must go to an accountant.

## TL;DR: recommendation

1. **Keep the app 100% MIT and BYOK-free forever.** Don't close any feature (no open core).
2. **Sell hosting, not code.** Offer a hosted **Pro** plan with AI credits included (no key needed), cloud backup and sync between devices, and licensed TTS. Self-hosters keep everything for free.
3. **Tiers:** Free trial (30 credits) · **Pro US$ 6/mo or US$ 48/yr (200 credits/mo)** · **Pro Plus US$ 12/mo or US$ 96/yr (500 credits/mo)** · top-up 250 credits for US$ 5. **Brazil:** Pro **R$ 24,90/mês or R$ 199/ano**, Pro Plus **R$ 49,90/mês or R$ 449/ano**.
4. **Payments:** use **Paddle** (merchant of record) for everything, including BRL with Pix and Pix Automático. Use **GitHub Sponsors** plus a plain Pix key for donations. **Lemon Squeezy is out**: it no longer accepts sign-ups and stops processing on 31 Mar 2027. **Stripe Managed Payments is not available to sellers in Brazil.**
5. **Stack for Pro:** Vercel **Pro** (US$ 20/mo). Hobby forbids commercial use. Add Better Auth / Auth.js, Neon Postgres, Upstash Redis and Paddle webhooks. That costs **about US$ 20–35/mo** at small scale, and the break-even point is about **5–8 Pro subscribers**.

---

## 1. Real costs: unit economics

### 1.1 AI cost per material (from the app's own numbers)

The app estimates **~6,000 input + ~2,500 output tokens per material** (`src/lib/llm/providers.ts`). A material is one "part" of up to **18,000 characters** (`PART_MAX_CHARS` in `src/lib/shared/text.ts`), and one run can have at most 8 parts.

| Step | Model and price per 1M tokens (in / out) | Cost per material |
| --- | --- | --- |
| Generate | DeepSeek `deepseek-flash`: **$0.30 / $1.20 at peak, half off-peak** | 6k × 0.30 + 2.5k × 1.20 → **$0.0048** at peak, $0.0024 off-peak |
| Review | Groq `openai/gpt-oss-120b`: **$0.15 / $0.60** | **≈ $0.0025** (the app's estimate is $0.25 per 100) |
| **Generate + review** | | **≈ $0.0073**, which matches the app's "$0.75 per 100" |
| Overhead | Routing (quick capture), tab-prompt writing, refine suggestions, weak-spots analysis, retries and failed runs | assume **+40%** |
| **Planning cost per credit** | | **$0.011** (worst case at peak prices) |

How these prices were checked:
- DeepSeek: the [official pricing page](https://api-docs.deepseek.com/quick_start/pricing) lists `deepseek-flash` (V4.1-Flash) at **$0.30 input (cache miss) and $1.20 output at peak**, with off-peak at half price. Peak hours are 01:00–04:00 and 06:00–10:00 UTC on weekdays. This matches `providers.ts`. Some trackers still show older V4 prices ($0.14 / $0.28) and a 2026 price increase was reported by [InfoWorld](https://www.infoworld.com/article/4209439/deepseek-raises-some-v4-prices-by-more-than-10x-as-ai-demand-strains-capacity.html), so **re-check before launch**.
- Groq: the official pricing page does not list per-model prices in a fetchable form. **$0.15 / $0.60** comes from trackers ([Morph](https://www.morphllm.com/groq-pricing), Oct 2026). Launch pricing was $0.75 output **(unverified against official)**.
- Cached input is much cheaper on DeepSeek ($0.006 at peak). The fixed server rules and the tab prompt are good candidates for prefix caching, so the real cost is probably below the planning figure.

**Premium models** (OpenAI `gpt-5-mini` at ≈ $1 per 100, Gemini at ≈ $1.40 per 100, from `providers.ts`) should **cost 2 credits** per material.

### 1.2 Other variable costs

- **TTS:** the app uses `msedge-tts`, an **unofficial** client for Microsoft Edge's read-aloud service. That is acceptable for personal or self-hosted use. **For a paid hosted service it is a terms-of-service and reliability risk.** Pro should use a licensed TTS provider (OpenAI, Google or ElevenLabs are already supported) with a character quota, or keep Edge voices as a best-effort free option and say so. TTS pricing was **not verified** in this research.
- **YouTube transcripts** often fail from cloud IPs (see the README). Don't sell this as a Pro feature until it is reliable.

### 1.3 Fixed costs at small scale (per month)

| Item | Choice | Cost |
| --- | --- | --- |
| Hosting | Vercel **Pro**, 1 seat | **$20** (includes $20 of usage credit) |
| Database | Neon Free → Launch | **$0** → typically **~$15** (Neon's own estimate for a small, intermittent DB) |
| Auth | Better Auth / Auth.js (open source, runs in your DB) | **$0** |
| Rate limiting and counters | Upstash Redis Free (500K commands/mo) → pay as you go at $0.20 per 100K | **$0–2** |
| Payments | Paddle: no monthly fee | $0 |
| **Total** | | **≈ $20–37/mo** |

---

## 2. The four models compared

| Model | How it works | Pros | Cons | Fit |
| --- | --- | --- | --- | --- |
| **(a) Donations / pay what you want** | GitHub Sponsors, Ko-fi, Pix key | Zero friction. Matches the open-source spirit. GitHub takes **0%** from personal sponsors, and Brazil is a supported region | Revenue is unpredictable and usually small. No reliable public conversion data was found, so don't plan on it | **Yes, from day 1**, as a complement |
| **(b) Hosted Pro with AI credits** | Subscription that includes AI usage, no key needed | Removes the #1 drop-off (the API key). Recurring revenue. Margin is good because generation is cheap. This is the standard pattern (RemNote "AI credits", Mochi tokens, AnkiDecks quotas) | Needs accounts, a DB, metering, abuse control, a privacy policy and Vercel Pro. You carry the AI bill | **Yes, main revenue** |
| **(c) Open core** | Some features closed or paid | Clear upgrade reason | Breaks the "free and open source" promise that drives r/Anki goodwill. Forks will re-open the features anyway. Splits the codebase | **No.** Sell *hosting* (credits, sync, licensed TTS) instead. All code stays MIT |
| **(d) One-time lifetime** | Pay once | Popular with indie buyers. Cash up front | **Incompatible with included AI credits**, because the cost is ongoing. Lifetime buyers who use it heavily end up costing you money | **No for credits.** At most a "founder" annual price that stays locked for as long as the subscription renews |

---

## 3. Recommended tiers

**One credit = one material.** A material is one part of up to 18,000 characters (about a lecture of a few pages), generated **and** reviewed by the second model. A word list of up to 40 words (`MAX_WORDS_PER_REQUEST`) also counts as 1 credit. Weak-spots analysis costs 1 credit. Routing, tab-prompt writing and refine suggestions are free but rate-limited. Premium models cost 2 credits.

| | **Open source** | **Hosted trial** | **Pro** | **Pro Plus** |
| --- | --- | --- | --- | --- |
| Who | Technical users, privacy-first users, self-hosters | Anyone trying the demo | Typical student | Medical school / heavy users |
| Price (USD) | $0 | $0 | **$6/mo** or **$48/yr** | **$12/mo** or **$96/yr** |
| Price (Brazil, BRL) | R$ 0 | R$ 0 | **R$ 24,90/mês** or **R$ 199/ano** | **R$ 49,90/mês** or **R$ 449/ano** |
| AI | Your own key, unlimited | **30 credits, one time**, no card | **200 credits/mo** | **500 credits/mo**, premium models available |
| Cloud backup and sync between devices | — (export/import file) | — | ✓ | ✓ |
| TTS | Edge voices or your own key | Edge voices | Licensed TTS quota | Larger TTS quota |
| Every app feature | ✓ | ✓ | ✓ | ✓ |

**Top-up:** 250 credits for **US$ 5 / R$ 24,90**, valid for 12 months.

**Why these numbers**
- **Competitor anchors:** Mochi Pro costs $5/mo. AnkiDecks Pro costs $5/mo annual or $7.99 monthly, for 50 deck generations. RemNote Pro is $8 and Pro with AI is $18. Quizlet Plus is about $36/yr. **$6/mo or $48/yr** sits at the low end and offers far more generations than AnkiDecks Pro.
- **200 credits** is about 6–7 materials a day, which is more than a typical student uses. It also keeps the worst case profitable (see §4).
- **Brazil pricing** is about **28% below US prices** after conversion (R$ 24,90 ≈ US$ 4.29). Further discounts are limited by Paddle's fixed fee of US$ 0.50 per transaction (see §4.2). For reference, Spotify Premium Individual is listed at R$ 23,90 on an undated official Spotify page, and Super Duolingo Individual is reported at R$ 14,99 **(third party)**.
- **Annual plans are the default choice on the pricing page.** The fixed fee is paid once instead of 12 times, and student apps push annual plans hard (Knowt charges $7.99/mo annual vs $24.99 monthly).

---

## 4. Margins

The assumptions are a Paddle fee of **5% + US$ 0.50** per transaction, AI at **$0.011 per credit**, and fixed costs left out. "Typical" assumes subscribers use **35%** of their credits. **That 35% is a guess. Measure real usage on the demo before committing.**

### 4.1 USD prices

| Plan | Price | Paddle fee | Net | AI cost, worst case (100% used) | Margin, worst case | AI cost, typical (35%) | Margin, typical |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pro monthly | $6.00 | $0.80 | $5.20 | $2.20 | **$3.00 (50%)** | $0.77 | **$4.43 (74%)** |
| Pro annual | $48.00 | $2.90 | $45.10 | $26.40 | **$18.70 (39%)** | $9.24 | **$35.86 (75%)** |
| Pro Plus monthly | $12.00 | $1.10 | $10.90 | $5.50 | **$5.40 (45%)** | $1.93 | **$8.97 (75%)** |
| Pro Plus annual | $96.00 | $5.30 | $90.70 | $66.00 | **$24.70 (26%)** | $23.10 | **$67.60 (70%)** |
| Top-up 250 | $5.00 | $0.75 | $4.25 | $2.75 | **$1.50 (30%)** | — | — |
| Trial (cost per sign-up) | $0 | — | — | $0.33 | −$0.33 | — | — |

### 4.2 BRL prices, through Paddle

| Plan | Price | ≈ USD | Net after Paddle | AI cost, worst case | Margin, worst case | Margin, typical |
| --- | --- | --- | --- | --- | --- | --- |
| Pro monthly | R$ 24,90 | $4.29 | $3.58 | $2.20 | **$1.38 (32%)** | $2.81 (66%) |
| Pro annual | R$ 199 | $34.31 | $32.09 | $26.40 | **$5.69 (17%)** | $22.85 (67%) |
| Pro Plus monthly | R$ 49,90 | $8.60 | $7.67 | $5.50 | **$2.17 (25%)** | $5.74 (67%) |
| Pro Plus annual | R$ 449 | $77.41 | $73.04 | $66.00 | **$7.04 (9%)** | $49.94 (65%) |

**Why Brazil can't go lower through Paddle:** on R$ 19,90/mês the fixed US$ 0.50 fee alone is about 15% of the price, and the annual plan would lose money if a subscriber used every credit. If Brazilian volume grows, see §5.3 (AbacatePay Pix at a flat R$ 0,80) for how to reach **R$ 19,90 / R$ 159**.

### 4.3 Break-even

Fixed costs of about $20–37/mo, divided by a typical Pro monthly margin of about $4.43, gives **≈ 5–8 paying subscribers**.

---

## 5. Payment providers for a solo developer in Brazil selling worldwide

### 5.1 Comparison

| Provider | Fees (official unless marked) | Pix | Merchant of record (handles VAT and sales tax) | Payout to Brazil | Verdict |
| --- | --- | --- | --- | --- | --- |
| **Paddle** | **5% + US$ 0.50** per checkout transaction, no monthly fee. "Under $10" → contact for custom pricing | **Yes:** Pix for one-time payments and **Pix Automático** for subscriptions, when the price is in BRL and the buyer's address is in Brazil | **Yes** | Brazil is **not** on Paddle's unsupported-countries list. Payout threshold is **$100 or more**, through **Payoneer (USD)** or a bank wire. Some countries pay a **$15 SWIFT fee** | **Recommended.** One integration covers global cards, VAT and Pix |
| **Stripe (Brazilian account)** | Cards **3,99% + R$ 0,39**, international cards **+2%**, **Pix 1,19%**, Billing **0,7%** | Yes | **No.** You handle VAT and sales tax abroad. **Stripe Managed Payments (MoR) does not list Brazil as an eligible seller country** | Native BRL | Good for Brazil-only. Bad for global tax compliance |
| **Lemon Squeezy** | 5% + 50¢ | — | Yes | — | **Ruled out.** "No longer accepting new sign-ups", and it stops processing on **31 Mar 2027** while users move to Stripe Managed Payments |
| **Mercado Pago** | Pix **0,99%**, credit card **4,98%** (instant) to **3,99%** (paid in 30 days), from the payment-link page. The Checkout Pro fee page returned 403 | Yes, and subscriptions accept Pix, boleto and card | No | Native BRL | Brazil-only alternative. Higher Pix fee than AbacatePay |
| **AbacatePay** | **Pix R$ 0,80 flat**. Card **3,5% + R$ 0,60** (paid in 30 days) or 5,42% + R$ 0,60 (next day). Subscriptions cost the same. No monthly fee | Yes | No | Native BRL. **Requires a CNPJ ("MEI serve")** | **Best for Brazil Pix** once you have a CNPJ |
| **GitHub Sponsors** | **0%** for sponsorships from personal accounts. Up to 6% from organizations | No | n/a (donations) | **Brazil is a supported region** | **Donations, day 1** |
| **Ko-fi** | 0% on donations (free plan). 5% on shop and memberships, removed by Gold at **$12/mo**. Stripe or PayPal processing applies on top **(official pages blocked; from Ko-fi help snippets and reviews)** | No | No | Through PayPal or Stripe | Optional tip jar |
| **Polar.sh** | 4% + 40¢ (MoR) **(third-party summary of the official page)** | Not found | Yes | Through Stripe Connect Express. **Brazil not verified** | Plan B if Paddle rejects the account |
| **Dodo Payments** | Transaction fee **not found**. $1 per refund, $30 per dispute | Yes (BRL) | Yes | Not verified | Plan C |

### 5.2 Recommendation

1. **Day 1 (launch):** a **GitHub Sponsors** button plus a **Pix key / QR code** for Brazilians, both in the app footer and the README. Optionally add Ko-fi. Collecting nothing through the app keeps the Vercel situation simple (see §6).
2. **Pro launch:** use **Paddle**. It handles global VAT and US sales tax, takes cards and Pix (including Pix Automático for subscriptions), refunds and chargebacks. Before integrating, **apply and confirm** that Paddle approves a solo seller in Brazil with an open-source product. That approval was **not verified**, and Paddle reviews every seller. Paddle wants a live site with pricing, terms and a refund policy. If Paddle says no, try Polar.sh, then Dodo.
3. **Later, optional:** if many customers are Brazilian, open a **CNPJ** and move Brazilian customers to **AbacatePay Pix** (R$ 0,80 flat). That makes **R$ 19,90 / R$ 159** viable. The catch is that you then become the seller, so you issue invoices (NFS-e) and pay Brazilian taxes on those sales directly.

### 5.3 Brazilian tax and business questions for an accountant (not verified here)

- Whether a **MEI** can legally cover this activity is disputed. Software development is reported as **not** on the MEI activity list ([Agilize](https://agilize.com.br/artigos/desenvolvedor-pj-receber-exterior)), while other guides say MEIs can export services. **Ask an accountant before opening the CNPJ.**
- Payouts from Paddle (a foreign company) are foreign income and must come in through an institution authorized for foreign exchange.
- Paddle's Brazil page says a **CNPJ is needed only if you sell *without* a merchant of record**. Your own income tax on payouts still applies.

---

## 6. Vercel plan

- **Hobby terms (section 4):** "You shall only use the Services under a Hobby plan for your **personal or non-commercial use**." The terms do **not define** "commercial" and say nothing specific about donations or ads. Source: [vercel.com/legal/terms](https://vercel.com/legal/terms).
- **Practical reading:**
  - A free, open-source, BYOK demo with no payment flow is the closest to "non-commercial". Keep it on Hobby only while that is true. Put donation links on GitHub rather than relying on the app, or ask Vercel support if unsure.
  - **The moment the hosted Pro plan takes money, move to Vercel Pro: $20/mo per developer seat**, which includes $20 of usage credit and 1 TB of data transfer. Hobby also cannot buy extra usage beyond its caps.
- **Limits that matter:** Hobby includes 1M function invocations, 4 h of active CPU and 100 GB of data transfer per month. Function max duration is **300 s** on Hobby and up to 800 s on Pro, which is enough for generation and review.

## 7. Auth and database for the hosted Pro tier

| Option | Free tier | Paid | Notes |
| --- | --- | --- | --- |
| **Better Auth / Auth.js + Neon Postgres** (recommended) | Auth: free and open source. Auth.js is "now part of Better Auth". Neon Free: 100 projects, 100 CU-hours per project per month, 1 GB per project, **no pausing for inactivity** | Neon Launch: pay as you go ($0.106/CU-hour, $0.35/GB-month), **≈ $15/mo** typical | Matches your standard stack (Postgres + Prisma). No vendor lock-in. Self-hosters can run the same code |
| **Supabase** (auth + DB in one) | 50,000 MAU, 500 MB DB, 2 projects. **Free projects pause after 1 week of inactivity** | Pro **from $25/mo** (100K MAU, 8 GB) | Fastest to build, but the pausing is risky for a production Pro tier, so you would need the $25 plan |
| **Clerk** (auth only) + Neon | 50,000 monthly retained users per app | Pro **$25/mo** ($20 annual) | Best ready-made auth UI. Adds a vendor and $25/mo once you need Pro features |
| **Upstash Redis** (rate limiting and credit counters) | 500K commands/mo | $0.20 per 100K | Use it alongside any of the above |

**Minimum data model:** `users`, `accounts/sessions` (from the auth library), `subscriptions` (filled by Paddle webhooks), `credit_ledger` (one row per reserve, settle or refund), and `user_backups` (an encrypted JSON blob of the IndexedDB export for sync).

## 8. Abuse controls (hosted credits)

1. **Sign-in required** for hosted credits (Google sign-in or an email magic link). One trial per verified email. Block disposable email domains.
2. **Reserve, then settle:** reserve the credits in the `credit_ledger` **before** calling the model, then settle against the real token count the provider returns. The app already records token usage for the spending panel.
3. **Hard caps:** monthly credits (no rollover except top-ups), keep the existing **8 parts × 18,000 characters** per run, and set per-user rate limits in Upstash (for example 10 generations a minute and 150 a day). These replace the per-IP `RATE_LIMIT_PER_MINUTE=20`.
4. **Spend circuit breaker:** keep a daily global AI-spend counter. Above a threshold, hosted generation pauses and BYOK keeps working. Use prepaid balances where providers offer them (DeepSeek's balance check is already in the app) and set budget alerts in each provider dashboard.
5. **Server keys only for authenticated, metered requests.** Today `ALLOW_SERVER_KEY` exists only in the `private` profile. A new `hosted` mode must never let an anonymous request reach a server key.
6. **Fair-use terms:** no reselling, no automated bulk use, and trial credits can be revoked for abuse. Paddle handles refunds and chargebacks.
7. **Privacy:** hosted generation sends material to DeepSeek (China) and Groq (US). The Pro plan needs a clear data-processing page, and it should offer an EU option (Mistral, already supported) for users who care about LGPD or GDPR.

---

## 9. Decisions the owner must make

1. **Go or no-go on a hosted Pro tier** (accounts, DB, metering) versus staying donation-only. The hosted tier is the only way to remove the API-key step for non-technical students.
2. **Pricing:** approve **US$ 6 / 48** and **US$ 12 / 96** (Pro and Pro Plus), and **R$ 24,90 / 199** and **R$ 49,90 / 449** for Brazil. Also decide whether to launch only Pro first, which is simpler.
3. **Credit size:** keep 200 and 500 credits a month, or start lower (150 and 400) until real usage is measured.
4. **Payment provider:** apply to **Paddle** now, since approval takes time, with Polar.sh as the fallback. Decide whether and when to open a **CNPJ** (talk to an accountant about MEI vs ME first).
5. **Vercel:** keep the demo on Hobby only while there is no payment flow. Budget **$20/mo for Vercel Pro** from the first paid user.
6. **Auth and DB:** Better Auth + Neon (recommended) or Supabase Pro ($25/mo).
7. **Which providers the hosted tier uses:** DeepSeek + Groq is cheapest. Decide whether to offer an EU-only path (Mistral) and how to word the privacy page.
8. **TTS on the hosted tier:** replace the unofficial Edge voices with a licensed provider, or label them "best effort".
9. **Trial size:** 30 one-time credits (recommended) or a small monthly free allowance, which is better for retention but costs more and invites more abuse.
10. **Donations:** GitHub Sponsors plus a Pix key on day 1. Decide whether to add Ko-fi.
