# Anki Studio tutorial

This guide goes from zero to your first batch of reviewed cards in Anki and takes about 5 minutes. After that, it covers the features that make the cards better over time.

**What you need:**

- **Anki Desktop** on Windows, macOS or Linux ([download](https://apps.ankiweb.net)). AnkiWeb and the phone apps can't receive cards directly, but you can still import an `.apkg` file into them.
- **An AI key** from one provider. The app links straight to each provider's key page, and a few cents covers dozens of materials. You can also start on a free tier: [Gemini](https://aistudio.google.com/apikey) and [Groq](https://console.groq.com/keys) both have one.

---

## 1. Open the app and follow the setup guide

When you first open Anki Studio, a setup guide appears. You can skip any step and come back later from **Settings → General → Open the setup guide**.

![Welcome step](screenshots/en/onboarding-welcome.png)

## 2. Choose your AI and paste your key

Pick a provider. Each card shows what it's good at and roughly what 100 materials cost.

- **Not sure which to pick?** Click **Use this combo**. **DeepSeek** generates the cards and **Groq** reviews them, for about $0.75 per 100 materials.
- Click **Get a key**, create the key on the provider's site, paste it here and click **Test**. The test **doesn't spend credit**. DeepSeek and OpenRouter also show your balance.
- Leave **Review cards with a second model** on. A second model checks each card and suggests fixes. It is the cheapest way to catch errors.

![Choose your AI](screenshots/en/onboarding-ai.png)

> 🔒 Your key is stored **only in this browser**. Each request passes it through Anki Studio's API to the provider, and the server never stores or logs it. By default the key lasts only for the browser session. To keep it between sessions, turn on **Remember keys in this browser** in Settings.

## 3. Connect Anki (one time only)

Anki Studio talks to Anki through the free **AnkiConnect** add-on.

1. In Anki, go to **Tools → Add-ons → Get Add-ons…**
2. Paste the code **`2055492159`** and click **OK**.
3. **Close Anki completely and open it again.** The add-on only starts after a restart.

If you're using the hosted website, rather than running the app on your own computer, there's one more step. AnkiConnect has to trust the site:

4. Go to **Tools → Add-ons**, select **AnkiConnect** and click **Config**.
5. Replace the `webCorsOriginList` line with the one the app shows you. It already has the right address and a copy button. It looks like this:

   ```json
   "webCorsOriginList": ["http://localhost", "https://your-anki-studio-address"]
   ```

6. Save and restart Anki. If Chrome asks whether the site may access devices on your local network, click **Allow**.

The status box turns green on its own as soon as Anki answers.

![Anki setup guide](screenshots/en/anki-setup.png)

> **No Anki on this computer?** Skip this step. Every review has a **Download .apkg** button, and you can import that file into any Anki app, including AnkiDroid and AnkiMobile.

## 4. Pick your first tab

Each **tab** is a study space with its own goal, deck and AI instructions. There are three ways to start:

- **Use a ready-made tab**: *General study* for any course, or a vocabulary tab for language learning.
- **Turn your Anki decks into tabs.** The AI reads a sample of each deck and writes a matching prompt. Subdecks become destinations inside the tab.
- **Create your own.** Describe the goal in plain words. The more specific it is, the better the prompt the AI writes.

![Creating a tab](screenshots/en/new-tab.png)

## 5. Generate, review and send

Open a tab and add material in any of these ways:

| Source | How |
| --- | --- |
| Text | Paste notes, a summary or a transcript. |
| PDF / TXT / MD | Drop the file. It's read in your browser and never uploaded. Scanned PDFs without selectable text won't work. |
| Link | Paste an article URL and click **Fetch**. |
| YouTube | Paste the video URL. The app pulls the transcript. |
| Word list | One word per line, for language tabs. |

Click **Generate cards**. In a few seconds you'll see a plan with the subject, level, suggested deck and the cards.

![Reviewing generated cards](screenshots/en/review-light.png)

For each card you can:

- **Edit** it. Simple HTML works, and cloze cards use `{{c1::answer}}`.
- **Uncheck** it so it isn't sent.
- **Listen** to it, if the tab has audio turned on.
- **Apply or ignore** the reviewer's suggestion. You can also apply all fixes at once.

![A second model reviewing the cards](screenshots/en/reviewer.png)

Then click **Send to Anki**. Cards that already exist in the deck are skipped. If **Sync with AnkiWeb after sending** is on, the cards reach your phone a few seconds later.

> 💡 **Shortcut:** the **Home** screen has a *What did you learn today?* box. Paste anything there and the AI picks the right tab and generates the cards.

## 6. Let your tabs get better over time

- **Tab prompt.** The **Tab prompt** button shows the instructions the AI follows. You can edit them, ask the AI to rewrite them, or restore an older version.
- **Learning from your edits.** After you've edited or discarded enough cards in a tab, a banner offers to **suggest an improvement**. The AI studies your changes and proposes a better prompt, and you see the old and new versions side by side. Nothing changes until you accept.
- **Context library.** Materials you've already used in a tab help the AI connect new material to old material.

## 7. Weak spots

Open **Weak spots** and click **Analyze my mistakes**. The app reads the cards you lapse on most in Anki, groups them into themes, explains why you trip on them and suggests how to study them. From there you can **generate reinforcement cards** that come at the same idea from a different angle.

![Weak spots](screenshots/en/weak-spots.png)

## 8. On your phone

Anki Studio works in a mobile browser and can be installed as an app from the browser menu with **Install app**. On Android, the installed app also shows up in the **Share** menu, so you can share a link, text or PDF from any app straight into quick capture.

---

## FAQ and troubleshooting

**How much does it cost?**
The app is free. You pay your AI provider directly for what you use. With DeepSeek generating and Groq reviewing, that's about **$0.75 per 100 materials**. **Settings → AI → AI spending** shows an estimate per provider and month.

**What leaves my computer?**
On the hosted site, each request goes through Anki Studio's API, which forwards it and keeps nothing. That covers your key, which is passed to the provider you picked, and the material you're turning into cards, together with any context a feature needs: existing card fronts to avoid duplicates, deck samples when turning decks into tabs, and your most-lapsed cards for Weak spots. Text for audio goes to the voice service, and an `.apkg` export sends the selected cards so the server can build the file. Your tabs, history and settings stay in your browser. If you want nothing to leave your machine, [run it locally](../README.md#run-it-on-your-computer) with Ollama.

**Anki won't connect.**

- Anki Desktop must be **open**, but it can be minimized.
- Did you **restart** Anki after installing AnkiConnect?
- In **Tools → Add-ons**, AnkiConnect must be listed and enabled.
- On the hosted site, check the `webCorsOriginList` step and allow local network access if the browser asks.
- Antivirus or firewall software can block AnkiConnect's port **8765**.
- Chrome, Edge and Firefox work best. If your browser won't connect, use **Download .apkg**.

**A YouTube video won't load.**
YouTube sometimes blocks transcript requests from cloud servers. Try again later, paste the transcript as text, or run the app locally.

**Can I move my data to another browser or computer?**
Yes. Use **Settings → General → Export backup** and then **Import backup** on the other side.

**Can I change the language?**
Yes. Go to **Settings → General → Language**. The available languages are English, Español, Français, Deutsch and Português. The AI also writes its explanations in that language.

---

Found a bug or have an idea? [Open an issue](https://github.com/pedrohper/Anki-Studio/issues).
