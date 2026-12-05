<p align="center"><img src="docs/logo.svg" width="88" alt="Anki Studio logo"></p>

<h1 align="center">Anki Studio</h1>

<p align="center">
  <b>Turn PDFs, links, YouTube videos and word lists into good Anki cards. You review every card before it reaches your deck.</b><br>
  Free and open source. You bring your own AI key. No account, and nothing is stored on a server.
</p>

<p align="center">
  <a href="https://github.com/pedrohper/Anki-Studio/actions/workflows/ci.yml"><img src="https://github.com/pedrohper/Anki-Studio/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license">
  <img src="https://img.shields.io/badge/UI-English%20·%20Español%20·%20Français%20·%20Deutsch%20·%20Português-4f46e5" alt="Languages">
</p>

<p align="center">
  <a href="docs/TUTORIAL.md"><b>Step-by-step tutorial</b></a> ·
  <a href="#run-it-on-your-computer">Run locally</a> ·
  <a href="README.pt-BR.md">Leia em português</a>
</p>

![Anki Studio home screen](docs/screenshots/en/home.png)

## Why I built it

I wanted AI-made cards that I could actually trust. Most generators give you a wall of cards in one go, and you notice the bad ones weeks later in your reviews. Anki Studio works differently:

- **You review every card first.** You can edit, discard or listen to each card, then send the batch to Anki.
- **A second model checks the first one.** For example, DeepSeek writes the cards and Groq reviews them. The reviewer flags factual errors, vague questions and weak clozes, and suggests a fix. You decide whether to apply it.
- **One tab per subject, each with its own prompt.** You describe the goal in plain words, such as "tell SN1 from SN2 and predict products". The AI then writes that tab's instructions. When you keep editing or discarding cards in a tab, the AI suggests a better prompt. Nothing changes unless you accept it.
- **No duplicates.** Before generating, the AI sees the cards already in the target deck, so it fills gaps instead of repeating them.

## What it does

| | |
| --- | --- |
| **Any source** | Pasted text, PDF/TXT/MD files (read in your browser), web pages, YouTube transcripts and word lists. Long material is split into parts, and nothing is silently cut. |
| **Straight to Anki** | Sends cards in bulk through [AnkiConnect](https://ankiweb.net/shared/info/2055492159) and skips cards that already exist. Anki not open? Download an `.apkg` instead. |
| **Your decks become tabs** | Reads your existing decks and turns each one into a tab. Subdecks become destinations, and the AI picks the right one for each material. |
| **Weak spots** | Pulls the cards you lapse on most, groups them by theme, explains why you trip on them and generates reinforcement cards from a new angle. |
| **Language learning (i+1)** | Builds sentences where only the new word is unknown, gives several meanings per word, warns about false friends and adds native audio (free Edge voices, or Google, OpenAI and ElevenLabs). |
| **Pick your AI** | DeepSeek, OpenAI, Gemini, OpenRouter (hundreds of models, Claude included), Groq, Mistral or Ollama on your own machine. Set a default model and override it per tab. |
| **Know what it costs** | Shows spending per provider and month, from the tokens the AI reports. A typical setup costs about **$0.75 per 100 materials**. |
| **Phone friendly** | Installable as an app (PWA). On Android, the **Share** menu sends text, links or PDFs straight to quick capture. |

<table>
  <tr>
    <td><img src="docs/screenshots/en/reviewer.png" alt="A second model reviewing the cards"></td>
    <td><img src="docs/screenshots/en/weak-spots.png" alt="Weak spots grouped by theme"></td>
  </tr>
  <tr>
    <td align="center"><sub>A second model reviews each card. You apply or ignore each fix.</sub></td>
    <td align="center"><sub>Your most-lapsed cards, grouped into themes.</sub></td>
  </tr>
</table>

## Privacy

- **There is no account and no database.** Tabs, history and settings live in your browser (IndexedDB), and you can export a backup file.
- **Your AI key is stored only in your browser.** For each request, the browser sends the key for the provider in use to Anki Studio's API, which forwards it to that provider and discards it. The server never stores or logs keys. If you want the key to go straight from your machine to the provider, [run it locally](#run-it-on-your-computer).
- **PDFs are read locally.** The text is extracted in your browser.
- **What passes through the server:** the material you turn into cards, plus any context the feature needs (existing card fronts from the target deck to avoid duplicates, deck samples when turning decks into tabs, your most-lapsed cards for Weak spots). Text for speech goes to the voice service, and an `.apkg` export sends the selected cards and audio so the server can build the file. None of it is stored. If you want nothing to leave your machine, run it locally with Ollama.

## Getting started

The full walkthrough is in **[docs/TUTORIAL.md](docs/TUTORIAL.md)** and takes about 5 minutes. In short:

1. Open Anki Studio. The setup guide asks for an AI key and checks that it works without spending credit.
2. Install **AnkiConnect** in Anki Desktop (Tools → Add-ons → Get Add-ons → code `2055492159`) and restart Anki. The app turns green when it can see Anki.
3. Paste some notes, drop a PDF or paste a link. Review the cards and click **Send to Anki**.

> **Which AI should I pick?** If you're not sure, generate with **DeepSeek** and review with **Groq**. That's good quality, reviews in seconds and roughly $0.75 per 100 materials. Gemini and Groq both have free tiers if you just want to try it.

## Run it on your computer

Requirements: **Node.js 22.19+** and **pnpm** (`npm i -g pnpm`).

```bash
git clone https://github.com/pedrohper/Anki-Studio.git
cd Anki-Studio
pnpm install
cp .env.example .env.local
pnpm build && pnpm start      # http://localhost:3000
```

On Windows you can double-click **`executar.bat`**. It installs what's missing, builds the app and opens your browser.

Running locally also unlocks a few extras: you can keep your keys in `.env.local`, use **Ollama** for fully offline generation, and enable the local AnkiConnect proxy (`ANKI_PROXY_ENABLED=true`), which removes the CORS step. For a private, PIN-protected deployment you can reach from your phone, see [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md) (in Portuguese).

**Docker:**

```bash
docker build -t anki-studio .
docker run -p 127.0.0.1:3000:3000 anki-studio
```

> YouTube transcripts may fail on cloud servers, because YouTube often blocks data-center IPs. They work fine when you run the app on your own computer.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI]
    IDB[(IndexedDB<br/>tabs, history,<br/>vocabulary)]
    PDF[PDF read locally]
  end
  subgraph "Next.js API (stateless)"
    GEN[generate / review / route]
    EX[extract links & YouTube]
    TTS[text-to-speech]
    APKG[.apkg builder]
  end
  UI <--> IDB
  PDF --> UI
  UI -- "your key, per request" --> GEN --> LLM[(AI provider)]
  UI --> EX
  UI --> TTS
  UI --> APKG
  UI -- AnkiConnect --> ANKI[(Anki Desktop)]
```

- **Two-layer prompts.** Each tab's editable prompt runs on top of fixed server rules: JSON format, allowed HTML, faithfulness to the material and protection against instructions hidden inside the material.
- **Validated end to end.** Zod checks every request, every AI response, what goes into IndexedDB and every imported file. AI HTML is sanitized on the server and again in the browser.
- **SSRF-safe link fetching.** Internal IPs are blocked, the resolved IP is pinned and every redirect is re-checked.
- **`.apkg` without Anki.** The app builds the collection with SQLite in WebAssembly and uses stable IDs, so re-importing doesn't create duplicates.

**Stack:** Next.js 16 · React 19 · TypeScript (strict) · Zod · TanStack Query · Tailwind CSS 4 + shadcn/ui · Vitest · Playwright · Biome.

## Languages

The interface is available in **English, Español, Français, Deutsch and Português**. The app follows your browser language, and you can change it in Settings. The AI writes its explanations in the language you choose, while each tab keeps its own card language.

To add a language, copy `src/lib/i18n/en.ts`, translate the values and register the new file in `src/lib/i18n/core.ts`. A test fails if any string is missing.

## Development

```bash
pnpm dev          # dev server
pnpm check        # Biome + TypeScript + Vitest
pnpm test:e2e     # Playwright (run pnpm build first)
```

The AI and AnkiConnect are mocked in tests, so running them costs nothing. Issues and pull requests are welcome.

## License

[MIT](LICENSE) © Pedro Henrique Pereira
