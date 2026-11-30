import type { Locale } from "@/lib/i18n/core";
import { applyReviewResponse, createReview, type ReviewState } from "@/lib/review";
import type { ReviewResponse } from "@/lib/schemas/api";
import type { StudyPlan } from "@/lib/schemas/card";

/**
 * Revisão de exemplo, pronta e estática: mostra o produto funcionando antes de
 * a pessoa configurar qualquer chave de IA. Não chama a API, não custa nada e
 * não vai para o Anki. O conteúdo é escrito à mão em português e inglês; os
 * outros idiomas da interface usam o inglês.
 */

export type SampleKind = "general" | "vocab";

export interface SampleContent {
  /** Rótulo da "fonte" do material de exemplo. */
  sourceLabel: string;
  /** Material que "gerou" os cards, mostrado para a pessoa entender de onde vieram. */
  material: string;
  plan: StudyPlan;
  reviewer: ReviewResponse;
}

const basePlan = {
  deckName: "",
  suggestedDeckName: "",
  confidence: 0.95,
  warnings: [],
  parts: 1,
} satisfies Partial<StudyPlan>;

const PT_GENERAL: SampleContent = {
  sourceLabel: "Exemplo · aula de Biologia",
  material:
    "A fotossíntese acontece nos cloroplastos. Na fase clara, a luz quebra a água e libera oxigênio, produzindo ATP e NADPH. Na fase escura (ciclo de Calvin), o CO₂ é fixado com a energia do ATP e do NADPH para formar glicose. O oxigênio que respiramos vem da água, não do CO₂.",
  plan: {
    ...basePlan,
    subject: "Fotossíntese",
    level: "ensino médio",
    routingReason: "Exemplo: o material é de Biologia.",
    studyNote: "A luz vira energia química (ATP e NADPH) e essa energia transforma CO₂ em glicose.",
    coverageSummary: "Onde acontece, as duas fases e de onde vem o oxigênio.",
    tags: ["biologia", "exemplo"],
    generator: "Exemplo",
    cards: [
      {
        id: "sample-pt-1",
        type: "basic",
        front: "Em qual organela acontece a fotossíntese?",
        back: "Nos <b>cloroplastos</b>.",
      },
      {
        id: "sample-pt-2",
        type: "basic",
        front: "De onde vem o oxigênio liberado na fotossíntese?",
        back: "Da <b>quebra da água</b> na fase clara, e não do CO₂.",
      },
      {
        id: "sample-pt-3",
        type: "cloze",
        front: "No {{c1::ciclo de Calvin}}, o CO₂ é fixado para formar glicose.",
        back: "",
      },
      {
        id: "sample-pt-4",
        type: "basic",
        front: "Fotossíntese é importante?",
        back: "Sim.",
      },
    ],
  },
  reviewer: {
    reviewer: "Revisor de exemplo",
    summary: "Bons cards no geral; um pode ensinar mais e outro é vago demais para valer a revisão.",
    reviews: [
      { id: "sample-pt-1", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-pt-2", verdict: "ok", issues: [], suggestion: null },
      {
        id: "sample-pt-3",
        verdict: "fix",
        issues: ["A lacuna não diz de onde vem a energia; vale incluir ATP e NADPH."],
        suggestion: {
          front: "No ciclo de Calvin, o CO₂ é fixado com a energia do {{c1::ATP e do NADPH}} para formar glicose.",
          back: "",
        },
      },
      {
        id: "sample-pt-4",
        verdict: "remove",
        issues: ["Pergunta vaga, com resposta óbvia: não treina nada."],
        suggestion: null,
      },
    ],
  },
};

const EN_GENERAL: SampleContent = {
  sourceLabel: "Sample · Biology class",
  material:
    "Photosynthesis happens in the chloroplasts. In the light reactions, light splits water and releases oxygen, producing ATP and NADPH. In the Calvin cycle, CO₂ is fixed using the energy from ATP and NADPH to build glucose. The oxygen we breathe comes from water, not from CO₂.",
  plan: {
    ...basePlan,
    subject: "Photosynthesis",
    level: "high school",
    routingReason: "Sample: the material is about Biology.",
    studyNote: "Light becomes chemical energy (ATP and NADPH), and that energy turns CO₂ into glucose.",
    coverageSummary: "Where it happens, the two stages and where the oxygen comes from.",
    tags: ["biology", "sample"],
    generator: "Sample",
    cards: [
      {
        id: "sample-en-1",
        type: "basic",
        front: "In which organelle does photosynthesis happen?",
        back: "In the <b>chloroplasts</b>.",
      },
      {
        id: "sample-en-2",
        type: "basic",
        front: "Where does the oxygen released by photosynthesis come from?",
        back: "From <b>splitting water</b> in the light reactions, not from CO₂.",
      },
      {
        id: "sample-en-3",
        type: "cloze",
        front: "In the {{c1::Calvin cycle}}, CO₂ is fixed to build glucose.",
        back: "",
      },
      {
        id: "sample-en-4",
        type: "basic",
        front: "Is photosynthesis important?",
        back: "Yes.",
      },
    ],
  },
  reviewer: {
    reviewer: "Sample reviewer",
    summary: "Good cards overall; one could teach more and another is too vague to be worth reviewing.",
    reviews: [
      { id: "sample-en-1", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-en-2", verdict: "ok", issues: [], suggestion: null },
      {
        id: "sample-en-3",
        verdict: "fix",
        issues: ["The blank doesn't say where the energy comes from; ATP and NADPH are worth including."],
        suggestion: {
          front: "In the Calvin cycle, CO₂ is fixed using energy from {{c1::ATP and NADPH}} to build glucose.",
          back: "",
        },
      },
      {
        id: "sample-en-4",
        verdict: "remove",
        issues: ["Vague question with an obvious answer: it doesn't train anything."],
        suggestion: null,
      },
    ],
  },
};

const PT_VOCAB: SampleContent = {
  sourceLabel: "Exemplo · palavras novas",
  material: "actually, pretend, deadline, eventually",
  plan: {
    ...basePlan,
    subject: "Vocabulário em inglês",
    level: "intermediário",
    routingReason: "Exemplo: são palavras em inglês.",
    studyNote: "Três dessas palavras são falsos cognatos: parecem português, mas não são.",
    coverageSummary: "4 palavras, com frase de contexto e alerta de falso cognato.",
    tags: ["inglês", "exemplo"],
    generator: "Exemplo",
    cards: [
      {
        id: "sample-ptv-1",
        type: "basic",
        front: "I <b>actually</b> like working early.",
        back: "<b>actually</b> = na verdade (falso cognato: não é “atualmente”).",
      },
      {
        id: "sample-ptv-2",
        type: "basic",
        front: "She <b>pretends</b> to be asleep.",
        back: "<b>pretend</b> = fingir (falso cognato: não é “pretender”).",
      },
      {
        id: "sample-ptv-3",
        type: "basic",
        front: "The <b>deadline</b> is on Friday.",
        back: "<b>deadline</b> = prazo final.",
      },
      {
        id: "sample-ptv-4",
        type: "basic",
        front: "<b>eventually</b>",
        back: "eventualmente",
      },
    ],
  },
  reviewer: {
    reviewer: "Revisor de exemplo",
    summary: "Boas frases; um card traduz errado um falso cognato e merece correção.",
    reviews: [
      { id: "sample-ptv-1", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-ptv-2", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-ptv-3", verdict: "ok", issues: [], suggestion: null },
      {
        id: "sample-ptv-4",
        verdict: "fix",
        issues: ["“eventually” é falso cognato: significa “no fim das contas”, não “eventualmente”. Falta frase."],
        suggestion: {
          front: "We <b>eventually</b> found the bug.",
          back: "<b>eventually</b> = no fim das contas, finalmente (falso cognato: não é “eventualmente”).",
        },
      },
    ],
  },
};

const EN_VOCAB: SampleContent = {
  sourceLabel: "Sample · new words",
  material: "embarazada, éxito, librería, constipado",
  plan: {
    ...basePlan,
    subject: "Spanish vocabulary",
    level: "intermediate",
    routingReason: "Sample: these are Spanish words.",
    studyNote: "All four are false friends: they look like English words but mean something else.",
    coverageSummary: "4 words, each with a context sentence and a false-friend warning.",
    tags: ["spanish", "sample"],
    generator: "Sample",
    cards: [
      {
        id: "sample-env-1",
        type: "basic",
        front: "Estoy <b>embarazada</b> de tres meses.",
        back: "<b>embarazada</b> = pregnant (false friend: not “embarrassed”).",
      },
      {
        id: "sample-env-2",
        type: "basic",
        front: "La fiesta fue un <b>éxito</b>.",
        back: "<b>éxito</b> = success (false friend: not “exit”).",
      },
      {
        id: "sample-env-3",
        type: "basic",
        front: "Compré el libro en una <b>librería</b>.",
        back: "<b>librería</b> = bookshop (a library is “biblioteca”).",
      },
      {
        id: "sample-env-4",
        type: "basic",
        front: "<b>constipado</b>",
        back: "constipated",
      },
    ],
  },
  reviewer: {
    reviewer: "Sample reviewer",
    summary: "Good sentences; one card translates a false friend wrongly and needs a fix.",
    reviews: [
      { id: "sample-env-1", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-env-2", verdict: "ok", issues: [], suggestion: null },
      { id: "sample-env-3", verdict: "ok", issues: [], suggestion: null },
      {
        id: "sample-env-4",
        verdict: "fix",
        issues: ["“constipado” is a false friend: it means having a cold. The card also needs a sentence."],
        suggestion: {
          front: "No puedo ir hoy, estoy <b>constipado</b>.",
          back: "<b>constipado</b> = to have a cold (false friend: not “constipated”).",
        },
      },
    ],
  },
};

const SAMPLES: Record<"pt" | "en", Record<SampleKind, SampleContent>> = {
  pt: { general: PT_GENERAL, vocab: PT_VOCAB },
  en: { general: EN_GENERAL, vocab: EN_VOCAB },
};

/**
 * Conteúdo de exemplo no idioma da interface. Fora do português e do inglês,
 * usa o exemplo geral em inglês (o de vocabulário em inglês ensina espanhol,
 * que não faz sentido para quem tem a interface em espanhol).
 */
export function sampleContent(locale: Locale, kind: SampleKind): SampleContent {
  if (locale === "pt") return SAMPLES.pt[kind];
  if (locale === "en") return SAMPLES.en[kind];
  return SAMPLES.en.general;
}

/** Aba de vocabulário (palavras novas) ou de estudo geral. */
export function sampleKindFor(tab: { features: { knownVocabulary: boolean } }): SampleKind {
  return tab.features.knownVocabulary ? "vocab" : "general";
}

/** Revisão pronta para a tela de revisão, já com as sugestões do revisor de exemplo. */
export function buildSampleReview(locale: Locale, kind: SampleKind, deckName: string): ReviewState {
  const content = sampleContent(locale, kind);
  const review = createReview(content.plan, {
    sourceLabel: content.sourceLabel,
    mode: "material",
    words: [],
    fallbackDeck: deckName,
    material: content.material,
  });
  return applyReviewResponse(review, content.reviewer);
}
