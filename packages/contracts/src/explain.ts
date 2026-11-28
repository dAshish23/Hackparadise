/**
 * "Explain with Gemini": the request the review screen sends to turn one measurement into a
 * plain-language explanation, and the text that comes back. The API asks Gemini server-side with
 * its own key; nothing here carries run-private data, only the measurement's public definition.
 */
import { z } from "zod";

export const explainLangSchema = z.enum(["en", "hi"]);
export type ExplainLang = z.infer<typeof explainLangSchema>;

export const explainRequestSchema = z.object({
  /** The measurement's name, e.g. "BV/TV, tibial IIOC". */
  name: z.string().min(1).max(200),
  /** The measured value as shown, e.g. "23.4". Empty when a value isn't reported. */
  value: z.string().max(100),
  /** Its unit as written, e.g. "%", "mm". Empty for a plain number. */
  unit: z.string().max(40),
  /** The catalog's one-line definition of what it is, when there is one. */
  description: z.string().max(2000).optional(),
  /** The language to reply in. */
  lang: explainLangSchema,
});
export type ExplainRequest = z.infer<typeof explainRequestSchema>;

export const explainResponseSchema = z.object({ text: z.string() });
export type ExplainResponse = z.infer<typeof explainResponseSchema>;
