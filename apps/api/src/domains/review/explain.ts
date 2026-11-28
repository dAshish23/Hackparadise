/**
 * "Explain with Gemini": POST /explain turns one measurement into a plain-language explanation.
 * The explainer is a port so index.ts can supply the Gemini adapter when `GEMINI_API_KEY` is set,
 * and a keyless stand-in otherwise (so the app still runs without a key). No run-private data is
 * sent — only the measurement's public name, value and catalog definition.
 */
import { type ExplainRequest, explainRequestSchema } from "@voluma/contracts/explain";
import { Hono } from "hono";
import type { AppEnv } from "../../domain";
import { parseJson } from "../../domain";

/** Returns the explanation text for a measurement, in the requested language. */
export type Explainer = (req: ExplainRequest) => Promise<string>;

// A fast, high-capacity flash-lite model (the newest flash is often overloaded). Override with
// GEMINI_MODEL in .env if you want a different one.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
/** A slow Gemini reply aborts here rather than hanging the request. */
const GEMINI_TIMEOUT_MS = 90_000;
/** Extra attempts after the first on a 503/429, with a linear backoff between them. */
const GEMINI_MAX_RETRIES = 3;
const GEMINI_RETRY_MS = 1500;

function promptFor(req: ExplainRequest): string {
  const unit = req.unit ? ` ${req.unit}` : "";
  const measured = req.value ? `, measured at ${req.value}${unit},` : "";
  const context = req.description ? ` Definition: ${req.description}.` : "";
  const language = req.lang === "hi" ? "Hindi" : "English";
  return (
    `You are explaining a micro-CT bone measurement to a researcher studying knee osteoarthritis. ` +
    `The measurement is "${req.name}"${measured} from a rodent knee scan.${context} ` +
    `In 2 to 3 plain sentences, explain what this measurement is and what it tells us about the ` +
    `disease. Do not restate the number. Reply in ${language}.`
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gemini via its REST API; the key stays server-side. Returns a readable message on any failure.
 * A 503/429 (the model is momentarily overloaded) is retried a few times with a short backoff,
 * since those clear quickly; a timeout is not retried, so the caller never waits through stacked
 * 90 s hangs.
 */
export function geminiExplainer(apiKey: string): Explainer {
  return async (req) => {
    const body = JSON.stringify({ contents: [{ parts: [{ text: promptFor(req) }] }] });
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
          {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
            body,
            // A slow or hung reply fails fast here instead of waiting on the default socket timeout.
            signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
          },
        );
        if (res.status === 429 || res.status === 503) {
          if (attempt < GEMINI_MAX_RETRIES) {
            await sleep(GEMINI_RETRY_MS * (attempt + 1));
            continue;
          }
          return "Gemini is busy right now. Try again in a moment.";
        }
        if (res.status === 401 || res.status === 403)
          return "Gemini rejected the key. Check GEMINI_API_KEY in .env.";
        if (!res.ok) return `Gemini couldn't answer (HTTP ${res.status}). Try again.`;
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const text = data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim();
        return text || "Gemini returned no text. Try again.";
      } catch {
        return "Couldn't reach Gemini (it was slow or unreachable). Try again.";
      }
    }
  };
}

/** When no key is set: the app still runs; the button explains how to turn the feature on. */
export const noKeyExplainer: Explainer = async () =>
  "Gemini isn't configured. Set GEMINI_API_KEY in .env (see .env.example) to enable explanations.";

export function explainRoutes(explain: Explainer) {
  const app = new Hono<AppEnv>();
  app.post("/explain", async (c) => {
    const req = await parseJson(c, explainRequestSchema);
    return c.json({ text: await explain(req) });
  });
  return app;
}
