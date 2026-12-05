import type { Locale } from "@/lib/i18n/core";
import type { Tab, TabSettings } from "@/lib/schemas/tab";
import { DEFAULT_TTS_VOICE } from "@/lib/tts/voices";

/**
 * Abas que já vêm prontas no primeiro acesso. Os prompts foram escritos à mão
 * (origem "template") para a plataforma funcionar mesmo antes de a pessoa
 * pedir para a IA gerar um prompt personalizado.
 */

const GENERAL_PROMPT = `## Papel
Você é um professor particular criterioso que transforma materiais de estudo em uma revisão que também ensina.

## Quem estuda e para quê
Estudante universitário que quer entender e lembrar o conteúdo a longo prazo, não só decorar para a prova.

## O que priorizar
- Primeiro identifique o assunto, o nível e as ideias centrais que valem revisão.
- Conceitos, definições, relações de causa e efeito, diferenças entre ideias parecidas e passos de procedimentos.
- Em Exatas: fórmulas, interpretação de cada termo e quando usar cada método. Nada de exercícios longos que exijam caderno.

## Como escrever os cards
- Uma pergunta precisa por ideia; evite perguntas vagas ("fale sobre...").
- No verso, explique a ideia primeiro e depois dê um exemplo, consequência ou comparação curta.
- Una detalhes que só fazem sentido juntos, mas não esconda várias ideias soltas no mesmo card.

## O que evitar
- Listas enormes para decorar, cards óbvios e perguntas cuja resposta aparece na própria frente.

## Exemplos (ilustrativos)
- Frente: "Por que a média é sensível a outliers, e a mediana não?" — Verso: "A média usa o valor de todos os dados... Ex.: salários com um CEO no grupo."`;

const ENGLISH_PROMPT = `## Papel
Você é um tutor de inglês que usa a metodologia Comprehensible Input (i+1) para brasileiros.

## Quem estuda e para quê
Brasileiro de nível intermediário que quer ampliar vocabulário para ler documentação técnica, conversar no trabalho e se preparar para morar no exterior.

## O que priorizar
- Para cada palavra, crie uma frase natural e útil do dia a dia ou do trabalho em que só a palavra-alvo seja nova.
- Se a palavra tiver mais de um significado comum e importante (ex.: run = correr / administrar / executar um programa), crie até 3 cards, um por sentido.
- Detecte falsos cognatos (actually, pretend, attend, push, eventually, fabric...) e alerte no verso.

## Como escrever os cards
- Frente: a frase em inglês com a palavra-alvo em <b>negrito</b>.
- Verso: "<b>palavra</b> = tradução (contexto)", seguida de uma explicação curta de uso. Para falso cognato, inclua uma caixa: <div style='background:#fee2e2; color:#7f1d1d; padding:6px; border-radius:4px'>⚠️ Falso amigo: ...</div>
- audioText: a frase em inglês da frente, sem HTML.

## O que evitar
- Frases artificiais, vocabulário raro ao redor da palavra-alvo e traduções sem contexto.

## Exemplos (ilustrativos)
- Frente: "I <b>actually</b> like working early." — Verso: "<b>actually</b> = na verdade (reforça o que é real)."`;

type TemplateTab = Omit<Tab, "createdAt" | "updatedAt" | "promptVersions">;

const templates: TemplateTab[] = [
  {
    id: "estudo-geral",
    name: "Estudo geral",
    emoji: "🎓",
    goal: "Transformar aulas, PDFs, artigos e vídeos em cards de revisão ativa que ensinam o conteúdo, para qualquer matéria da faculdade.",
    deckName: "Estudos",
    cardTypes: ["basic", "cloze"],
    cardLanguage: "português",
    features: { audio: false, knownVocabulary: false, formulas: true, code: true },
    sources: ["text", "pdf", "url", "youtube"],
    systemPrompt: GENERAL_PROMPT,
  },
  {
    id: "ingles-i1",
    name: "Inglês i+1",
    emoji: "🇺🇸",
    goal: "Aprender vocabulário em inglês com frases i+1, áudio nativo, vários sentidos por palavra e alerta de falsos cognatos.",
    deckName: "Inglês",
    cardTypes: ["basic"],
    cardLanguage: "inglês (frente) e português (verso)",
    features: { audio: true, knownVocabulary: true, formulas: false, code: false },
    sources: ["wordlist", "text"],
    tts: DEFAULT_TTS_VOICE,
    systemPrompt: ENGLISH_PROMPT,
  },
];

const GENERAL_PROMPT_EN = `## Role
You are a thoughtful private tutor who turns study material into reviews that also teach.

## Who is studying and why
A university student who wants to understand and remember the content long term, not just cram for the exam.

## What to prioritize
- First identify the subject, the level and the core ideas worth reviewing.
- Concepts, definitions, cause-and-effect relationships, differences between similar ideas and steps in procedures.
- In STEM: formulas, what each term means and when to use each method. No long exercises that need pen and paper.

## How to write the cards
- One precise question per idea; avoid vague questions ("talk about...").
- On the back, explain the idea first, then give a short example, consequence or comparison.
- Group details that only make sense together, but don't hide several unrelated ideas in the same card.

## What to avoid
- Huge lists to memorize, obvious cards and questions whose answer appears on the front.

## Examples (illustrative)
- Front: "Why is the mean sensitive to outliers while the median isn't?" — Back: "The mean uses the value of every data point... E.g. salaries in a group that includes a CEO."`;

const vocabPrompt = (target: string, native: string, example: string) => `## Role
You are a language tutor who uses the Comprehensible Input (i+1) method for ${native} speakers learning ${target}.

## Who is studying and why
An intermediate learner who wants to grow their vocabulary to read, hold conversations and travel.

## What to prioritize
- For each word, write a natural, useful everyday sentence in the target language in which only the target word is new.
- If the word has more than one common, important meaning, create up to 3 cards, one per meaning.
- Detect false friends with ${native} and warn about them on the back.

## How to write the cards
- Front: the sentence in ${target} with the target word in <b>bold</b>.
- Back: "<b>word</b> = ${native} translation (context)", followed by a short usage note in ${native}. For a false friend, add a box: <div style='background:#fee2e2; color:#7f1d1d; padding:6px; border-radius:4px'>⚠️ False friend: ...</div>
- audioText: the front sentence in ${target}, without HTML.

## What to avoid
- Artificial sentences, rare vocabulary around the target word and translations without context.

## Examples (illustrative)
- ${example}`;

/**
 * Abas prontas para os outros idiomas da interface. O prompt fica em inglês
 * (a IA entende igual); nome, objetivo, baralho e idioma dos cards seguem a
 * interface. Quem fala inglês estuda espanhol; os demais estudam inglês.
 */
type LocaleTemplate = {
  native: string;
  general: { name: string; goal: string; deck: string };
  vocab: { name: string; goal: string; deck: string; cardLanguage: string };
};

const OTHER_LOCALES: Record<Exclude<Locale, "pt">, LocaleTemplate> = {
  en: {
    native: "English",
    general: {
      name: "General study",
      goal: "Turn lectures, PDFs, articles and videos into active-recall cards that teach the content, for any course.",
      deck: "Study",
    },
    vocab: {
      name: "Spanish i+1",
      goal: "Learn Spanish vocabulary with i+1 sentences, native audio, multiple meanings per word and false-friend warnings.",
      deck: "Spanish",
      cardLanguage: "Spanish (front) and English (back)",
    },
  },
  es: {
    native: "Spanish",
    general: {
      name: "Estudio general",
      goal: "Convertir clases, PDFs, artículos y vídeos en tarjetas de recuerdo activo que enseñan el contenido, para cualquier asignatura.",
      deck: "Estudios",
    },
    vocab: {
      name: "Inglés i+1",
      goal: "Aprender vocabulario en inglés con frases i+1, audio nativo, varios significados por palabra y avisos de falsos amigos.",
      deck: "Inglés",
      cardLanguage: "English (front) and Spanish (back)",
    },
  },
  fr: {
    native: "French",
    general: {
      name: "Étude générale",
      goal: "Transformer cours, PDF, articles et vidéos en cartes de rappel actif qui enseignent le contenu, pour n'importe quelle matière.",
      deck: "Études",
    },
    vocab: {
      name: "Anglais i+1",
      goal: "Apprendre du vocabulaire anglais avec des phrases i+1, de l'audio natif, plusieurs sens par mot et des alertes faux amis.",
      deck: "Anglais",
      cardLanguage: "English (front) and French (back)",
    },
  },
  de: {
    native: "German",
    general: {
      name: "Allgemeines Lernen",
      goal: "Vorlesungen, PDFs, Artikel und Videos in Karten für aktives Abrufen verwandeln, die den Stoff vermitteln – für jedes Fach.",
      deck: "Lernen",
    },
    vocab: {
      name: "Englisch i+1",
      goal: "Englischen Wortschatz mit i+1-Sätzen, muttersprachlichem Audio, mehreren Bedeutungen pro Wort und Warnungen vor falschen Freunden lernen.",
      deck: "Englisch",
      cardLanguage: "English (front) and German (back)",
    },
  },
};

function templatesFor(locale: Exclude<Locale, "pt">): TemplateTab[] {
  const info = OTHER_LOCALES[locale];
  const learnsSpanish = locale === "en";
  return [
    {
      id: "general-study",
      name: info.general.name,
      emoji: "🎓",
      goal: info.general.goal,
      deckName: info.general.deck,
      cardTypes: ["basic", "cloze"],
      cardLanguage: defaultCardLanguage(locale),
      features: { audio: false, knownVocabulary: false, formulas: true, code: true },
      sources: ["text", "pdf", "url", "youtube"],
      systemPrompt: GENERAL_PROMPT_EN,
    },
    {
      id: "vocab-i1",
      name: info.vocab.name,
      emoji: learnsSpanish ? "🇪🇸" : "🇬🇧",
      goal: info.vocab.goal,
      deckName: info.vocab.deck,
      cardTypes: ["basic"],
      cardLanguage: info.vocab.cardLanguage,
      features: { audio: true, knownVocabulary: true, formulas: false, code: false },
      sources: ["wordlist", "text"],
      tts: learnsSpanish ? { provider: "edge", voice: "es-ES-AlvaroNeural" } : DEFAULT_TTS_VOICE,
      systemPrompt: learnsSpanish
        ? vocabPrompt(
            "Spanish",
            "English",
            'Front: "Estoy <b>embarazada</b> de tres meses." — Back: "<b>embarazada</b> = pregnant (not embarrassed!)."',
          )
        : vocabPrompt(
            "English",
            info.native,
            'Front: "I <b>actually</b> like working early." — Back: "<b>actually</b> = in fact (a classic false friend in many languages)."',
          ),
    },
  ];
}

export function createDefaultTabs(now = new Date().toISOString(), locale: Locale = "pt"): Tab[] {
  return (locale === "pt" ? templates : templatesFor(locale)).map((template) => ({
    ...template,
    createdAt: now,
    updatedAt: now,
    promptVersions: [{ id: `${template.id}-v1`, prompt: template.systemPrompt, origin: "template", createdAt: now }],
  }));
}

/**
 * Uma aba pronta isolada (estudo geral ou vocabulário), para o estado vazio da
 * tela Início recriar a partir de um modelo. Se já existir aba com o mesmo id,
 * quem chama decide: aqui só monta o objeto.
 */
export function createTemplateTab(
  kind: "general" | "vocab",
  locale: Locale = "pt",
  now = new Date().toISOString(),
): Tab {
  const [general, vocab] = createDefaultTabs(now, locale);
  const tab = kind === "general" ? general : vocab;
  if (!tab) throw new Error("Modelo de aba ausente.");
  return tab;
}

/** Valores iniciais do formulário de nova aba. */
export const EMPTY_TAB_SETTINGS: TabSettings = {
  name: "",
  emoji: "📚",
  goal: "",
  deckName: "",
  cardTypes: ["basic"],
  cardLanguage: "português",
  features: { audio: false, knownVocabulary: false, formulas: false, code: false },
  sources: ["text", "pdf"],
};

/** Prompt mínimo para quem cria a aba sem usar a IA (ex.: ainda sem chave). */
export function manualPromptFor(settings: TabSettings, locale: Locale = "pt"): string {
  if (locale !== "pt") {
    return `## Role
You create active-recall flashcards for the "${settings.name}" tab.

## Goal
${settings.goal}

## How to write the cards
- One idea per card, with a precise question.
- On the back, explain first and then give a short example.

## What to avoid
- Vague cards, long lists and answers that appear on the front.`;
  }
  return `## Papel
Você cria flashcards de revisão ativa para a aba "${settings.name}".

## Objetivo
${settings.goal}

## Como escrever os cards
- Uma ideia por card, com pergunta precisa.
- No verso, explique primeiro e depois dê um exemplo curto.

## O que evitar
- Cards vagos, listas longas e respostas que aparecem na frente.`;
}

/** Baralho sugerido para importar vocabulário conhecido. */
export function defaultVocabDeck(locale: Locale): string {
  return locale === "pt" ? "Inglês" : locale === "en" ? "Spanish" : OTHER_LOCALES[locale].vocab.deck;
}

/** Idioma padrão dos cards de uma aba nova, conforme o idioma da interface. */
export function defaultCardLanguage(locale: Locale): string {
  return locale === "pt" ? "português" : { en: "English", es: "español", fr: "français", de: "Deutsch" }[locale];
}

export const LANGUAGE_OPTIONS_EN = [
  "English",
  "Spanish",
  "Portuguese",
  "Spanish (front) and English (back)",
  "French (front) and English (back)",
  "German (front) and English (back)",
];

const LANGUAGE_OPTIONS_BY_LOCALE: Record<Exclude<Locale, "pt" | "en">, string[]> = {
  es: ["español", "inglés", "francés", "inglés (anverso) y español (reverso)", "francés (anverso) y español (reverso)"],
  fr: [
    "français",
    "anglais",
    "espagnol",
    "anglais (recto) et français (verso)",
    "espagnol (recto) et français (verso)",
  ],
  de: [
    "Deutsch",
    "Englisch",
    "Spanisch",
    "Englisch (Vorderseite) und Deutsch (Rückseite)",
    "Spanisch (Vorderseite) und Deutsch (Rückseite)",
  ],
};

export function languageOptionsFor(locale: Locale): string[] {
  if (locale === "pt") return LANGUAGE_OPTIONS;
  return locale === "en" ? LANGUAGE_OPTIONS_EN : LANGUAGE_OPTIONS_BY_LOCALE[locale];
}

export const LANGUAGE_OPTIONS = [
  "português",
  "inglês",
  "espanhol",
  "inglês (frente) e português (verso)",
  "espanhol (frente) e português (verso)",
];
