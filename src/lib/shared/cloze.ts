import { stripHtml } from "./text";

const CLOZE_PATTERN = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

/** Verdadeiro quando o texto tem pelo menos uma lacuna {{c1::...}}. */
export function hasCloze(text: string): boolean {
  return clozeNumbers(text).length > 0;
}

/** Números de lacuna usados no texto (c1, c2...), em ordem crescente. */
export function clozeNumbers(text: string): number[] {
  const numbers = new Set<number>();
  for (const [, number, answer] of text.matchAll(CLOZE_PATTERN)) {
    const n = Number(number);
    if (Number.isSafeInteger(n) && n > 0 && stripHtml(answer ?? "")) numbers.add(n);
  }
  return [...numbers].sort((a, b) => a - b);
}

/** Troca as lacunas por marcações visíveis na prévia. */
export function renderClozePreview(text: string, reveal: boolean): string {
  return text.replace(CLOZE_PATTERN, (_m, _n, answer: string, hint?: string) =>
    reveal ? `<mark class="cloze">${answer}</mark>` : `<mark class="cloze">[${hint ? hint : "..."}]</mark>`,
  );
}
