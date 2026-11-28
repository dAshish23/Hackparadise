/**
 * The on-screen word for one scanned knee, in every case a sentence needs: "sample", the mouse-OA
 * workflow's noun (agent-model design, review.md "Naming"). Every on-screen text that names one
 * goes through this; it moves into the workflow's definition when a second workflow names its
 * input differently. Code, routes and the API call it an "input"; "run" stays one go of the AI.
 *
 * The word also carries the UI language (English or Hindi) for the hackathon demo. `INPUT_WORD` is
 * read once at module load, so `setLang` reloads the page to re-read it; a React context would
 * avoid the reload but is more than a demo toggle needs.
 */
export type Lang = "en" | "hi";

const WORDS: Record<Lang, { one: string; many: string; One: string; Many: string }> = {
  en: { one: "sample", many: "samples", One: "Sample", Many: "Samples" },
  hi: { one: "नमूना", many: "नमूने", One: "नमूना", Many: "नमूने" },
} as const;

const STORAGE_KEY = "voluma.lang";

function readLang(): Lang {
  if (typeof localStorage === "undefined") return "en";
  return localStorage.getItem(STORAGE_KEY) === "hi" ? "hi" : "en";
}

let lang: Lang = readLang();

export const getLang = (): Lang => lang;

/** Persist the choice and reload so every `INPUT_WORD` reader picks up the new language. */
export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, next);
  if (typeof window !== "undefined") window.location.reload();
}

/** The input noun in the current language. Keep the shape so every call site stays unchanged. */
export const INPUT_WORD = WORDS[lang];
