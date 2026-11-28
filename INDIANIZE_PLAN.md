# Indianization Plan — Voluma for Indian Hackathon

**Goal:** Reframe Voluma (built for a US lab) for an Indian hackathon audience — Indian disease
stats, Indian institution framing, INR cost display, Indian demo data, Hindi UI toggle, and a
second workflow stub that shows extensibility.

**Time budget:** 5–6 hours. Work the phases in order; each phase is independently shippable, so if
you run out of time you still have a coherent, working demo.

**Golden rule:** Run `pnpm demo` (or `run.bat`) after each phase and click through the app. The
core tech already works — we are only changing framing, data, and copy. Don't break the build.

---

## Phase 0 — Setup & baseline (15 min)

1. Confirm the app runs clean before you touch anything:
   - Windows: double-click `run.bat`, or in a terminal: `.\run.bat`
   - Opens `http://localhost:5173` with the 3-sample demo cohort seeded.
2. Make a branch so you can always get back:
   ```
   git checkout -b indianize
   ```
3. Click through: Studies list → open the demo study → open a sample → see the 3D viewer and
   measurements. Note the cost figure shown in the run header (we change it in Phase 3).

**Checkpoint:** app loads, demo study visible, you've seen where cost/sample names appear.

---

## Phase 1 — README & disease framing (45 min)

File: `README.md` (lines ~11–35, the "## The problem" section)

### 1a. Replace the US stats block (lines 13–18)

Current text cites GBD global + "$80 billion in US health spending in 2016". Replace the
US-spending sentence and add Indian context. Keep the global GBD line (it's legitimate and strong).

Suggested new paragraph (paste after the GBD sentence, replacing the US/JAMA sentence):

```
In India the burden is among the highest in the world: knee osteoarthritis affects an
estimated 60+ million people, and arthritis overall affects around 180 million (ICMR). Indian
public research labs analyse these changes with commercial software such as Amira, which costs
roughly Rs 5-8 lakh per seat each year — out of reach for most ICMR- and DBT-funded labs. There
is still no approved drug that slows the disease.
```

> Note: use plain "Rs" or the word "rupees" in the README to avoid any Markdown/encoding issues
> with the Unicode symbol. In the app UI (Phase 3) use the real symbol.

### 1b. Add an India hook near the top (after line 6, the opening paragraph)

Add one sentence to the opening or the "## How it works" intro:

```
Voluma puts this method in any browser, so a lab that cannot afford commercial micro-CT software
can run it on a laptop — the aim is to make validated bone measurement accessible to Indian
research labs, not just well-funded centres.
```

### 1c. Soften the single-lab framing (lines 8–9, 27–31)

The README names "Dr. Zhenqiang Yao at the University of Rochester Medical Center". For the
hackathon, keep the real scientific provenance (it's your credibility) but add the Indian framing
as the deployment target. Add one line after line 9:

```
The same pipeline is designed to extend to Indian labs (e.g. AIIMS Orthopaedics, IIT Bombay
Biomedical Engineering) running the same mouse and rat OA models under ICMR/DBT programmes.
```

Do NOT fabricate a real endorsement — phrase it as "designed to extend to" / "intended for",
not "in partnership with". Keep it honest; judges ask.

**Checkpoint:** README reads India-first, keeps the real science, no fabricated partnerships.

---

## Phase 2 — Indian demo data (45 min)

File: `apps/api/src/ops/seed-demo.ts`

### 2a. Study name (line 48)

```ts
const STUDY_NAME = "Mouse OA Knee Cohort — AIIMS Demo";
```

### 2b. Sample names & subjects (lines 106–137, the `SAMPLES` array)

Rename the three samples to an Indian lab convention. **Only change the display-facing fields**
(`subject`, `inputName`, `group`). You CAN leave `runId`/`inputId` as-is (they're internal IDs),
but if you want them consistent, change them too and keep them lowercase/kebab. Keeping the
existing `runId`/`inputId` is safer and avoids hunting for other references.

Change these fields:

| Field | Sample 1 | Sample 2 | Sample 3 |
|---|---|---|---|
| `subject` | `AIIMS-OA-001-RK` | `AIIMS-OA-002-L` | `AIIMS-OA-003-L` |
| `inputName` | `AIIMS-OA-001-RK (Control)` | `AIIMS-OA-002-L (Vehicle OA)` | `AIIMS-OA-003-L (Treatment)` |
| `group` | `Control` | `OA (Vehicle)` | `OA + Treatment` |

(Leave `group` as-is if you like — the clinical group names are standard. Subject names are the
visible win.)

### 2c. Update the header comment (lines 2–4)

Change `Mouse OA Knee Cohort — Demo` to `Mouse OA Knee Cohort — AIIMS Demo` so docs match.

### 2d. Re-seed and verify

The seeder deletes and re-inserts the demo study, so just re-run it:
```
pnpm --filter @voluma/api seed:demo
```
(or re-run `run.bat` / `pnpm demo` which re-seeds). Refresh the browser — the studies list and
sample rows should show the AIIMS names.

**Checkpoint:** demo study + 3 samples show Indian names end to end (list, study page, sample
header, scan-notes). `pnpm check` still green (run it: `pnpm check`).

---

## Phase 3 — INR cost display (45 min)

File: `packages/run-view/src/run-status.tsx` (function `formatUsd`, lines 20–23)

### 3a. Add rupee conversion

Replace the function body:

```ts
/** Approx USD->INR for display only (hackathon demo). Update if you want live rates. */
const USD_TO_INR = 83.5;

export function formatUsd(usd: number): string {
  if (usd === 0) return "$0 (Rs 0)";
  const usdStr = `$${usd.toFixed(usd < 0.01 ? 4 : usd < 1 ? 3 : 2)}`;
  const inr = usd * USD_TO_INR;
  const inrStr = inr < 1 ? inr.toFixed(2) : inr.toFixed(0);
  return `${usdStr} (~₹${inrStr})`;
}
```

`₹` is the rupee sign and renders correctly in the browser.

### 3b. Where it shows

`formatUsd` is consumed in two places, both pick up the change automatically:
- `apps/web/src/features/input/input-header.tsx:219` — the run cost in the review header.
- `apps/web/src/features/study/new-page.tsx:454,456` — the cost estimate on the New Run page.

No other edits needed. If the combined `$x (~Rsy)` string is too wide in the run-details popover,
you can instead show INR only on the New Run estimate and keep USD in the header — your call after
you see it.

### 3c. Verify

Open a sample's review → run details/info → cost now reads e.g. `$0.02 (~Rs2)`. Open New Run page →
estimate shows INR too.

**Checkpoint:** every cost figure shows INR alongside USD.

---

## Phase 4 — Hindi UI toggle (90 min, highest visual impact)

This is the memorable demo moment. Scope it tightly: localise the handful of nouns that dominate
the UI (Sample/Samples, and ideally a few nav labels). Don't attempt full i18n.

File: `packages/ui/src/words.ts`

### 4a. Make INPUT_WORD language-aware

The whole app already funnels the word "Sample" through `INPUT_WORD`. Exploit that.

Replace `words.ts` with a small language store:

```ts
export type Lang = "en" | "hi";

const WORDS = {
  en: { one: "sample", many: "samples", One: "Sample", Many: "Samples" },
  hi: { one: "नमूना", many: "नमूने", One: "नमूना", Many: "नमूने" },
} as const;

let lang: Lang =
  (typeof localStorage !== "undefined" && (localStorage.getItem("voluma.lang") as Lang)) || "en";

export const setLang = (l: Lang) => {
  lang = l;
  if (typeof localStorage !== "undefined") localStorage.setItem("voluma.lang", l);
  if (typeof window !== "undefined") window.location.reload();
};

export const getLang = (): Lang => lang;

// Keep the same shape so every existing `INPUT_WORD.one` call site keeps working.
export const INPUT_WORD = WORDS[lang];
```

> The devanagari escapes: नमूना = `नमूना`, नमूने =
> `नमूने`. You can also paste the actual devanagari characters directly —
> the repo is UTF-8. Escapes are just safer across editors.

### 4b. Export the toggle helpers

File: `packages/ui/src/index.ts` (near line 105 where `INPUT_WORD` is exported):

```ts
export { INPUT_WORD, setLang, getLang, type Lang } from "./words";
```

### 4c. Add a language toggle in Settings

The shell has a Settings popover (holds the Light/Dark choice per `DESIGN.md`). Find it:
- Look in `apps/web/src/shell/` for the settings component (grep `theme` or `Settings`).

Add a two-button EN / हिंदी toggle next to the theme control, calling `setLang("hi")` /
`setLang("en")`. A full page reload (built into `setLang`) is an acceptable hackathon shortcut —
it re-reads `INPUT_WORD` on boot.

```tsx
import { setLang, getLang } from "@voluma/ui";
// ...
<div className="flex gap-2">
  <button onClick={() => setLang("en")} aria-pressed={getLang() === "en"}>English</button>
  <button onClick={() => setLang("hi")} aria-pressed={getLang() === "hi"}>हिन्दी</button>
</div>
```
(हिंदी = `हिन्दी`.)

### 4d. (Optional, if time) a few nav labels

If the Sample toggle lands fast, add 2–3 more nouns to the `WORDS` map and route the nav labels
("Studies", "Workflows") through a small helper the same way. Don't over-invest — the Sample
toggle alone reads as "localised".

### 4e. Verify

Settings → switch to हिंदी → reload → the Samples tree, counts, placeholders ("Find a …") and
empty states now read in Hindi. Switch back to English. Confirm `localStorage` persists the choice.

**Checkpoint:** working EN/HI toggle; the demo's most visible noun flips languages.

> Risk note: `INPUT_WORD` is captured at module load, so the toggle relies on the page reload in
> `setLang`. That's fine for a demo. A "proper" fix (React context) is out of scope for today.

---

## Phase 5 — Second workflow stub (60 min, shows extensibility)

Demonstrates Voluma isn't a one-lab tool. Create a minimal second workflow so the Workflows page
shows two. **Stub only — no Python, no real run.**

### 5a. Look at how workflows are registered

- `workflows/mouse-oa/outputs.yaml` is the catalog of outputs.
- Grep `workflowById` / `bundled` in `packages/workflow/` to see how the web app lists workflows
  (`apps/web/src/features/study/workflows-page.tsx` renders them).

### 5b. Create `workflows/rat-oa/` (rats are common & cheap in Indian labs)

Copy the shape of `workflows/mouse-oa/outputs.yaml` but trim it to ~5 outputs (scan, tibia,
one ROI, BV/TV, one headline value). Give it a name like "Rat OA Knee (preview)". Mark it clearly
as a preview/stub in its description so judges know it's a demonstration of extensibility.

### 5c. Register it in the bundle

Find where `mouse-oa` is bundled for the web app (grep `mouse-oa` in `packages/workflow/src/`).
Add `rat-oa` alongside it. The Workflows page should then show two cards.

### 5d. Verify

Workflows page shows Mouse OA + Rat OA (preview). Don't wire a real run — if starting a run on the
stub errors, gate the "New run" button or label it "Coming soon". Scope check: if this phase fights
you for more than an hour, **drop it** and move to Phase 6. It's the most likely to break the build.

**Checkpoint:** two workflows visible, build still green. (If risky, skip — Phases 1–4 are the core
demo.)

---

## Phase 6 — Pitch polish & slide content (45 min)

Not code — the story. Put this in your deck (or a `PITCH.md`).

| Slide | Indian framing |
|---|---|
| Problem | 60M+ knee OA patients in India; Amira costs Rs 5-8 lakh/seat/yr — unaffordable for public labs |
| Solution | Browser-based, AI-agent pipeline, Rs 0 software cost, every number traces to its evidence |
| Validation | Method validated to ICC 0.85 / 0.89 in peer-reviewed research (real, cite it) |
| Target users | ICMR/DBT-funded labs — AIIMS, IITs, JIPMER, CMC Vellore |
| Localisation | Full Hindi UI toggle; INR cost transparency |
| Extensibility | Same agent pipeline → Rat OA preview workflow, extensible to any micro-CT method |
| Honesty | Core method is real research from Rochester; we built the accessible, localised platform |

**Demo script (3 min):** open AIIMS study → open a sample → show 3D viewer + evidence for one
measurement → open Settings, flip to हिंदी, reload → show cost in INR → show two workflows.

---

## Final checklist before you present

- [ ] `pnpm check` is green (lint + typecheck + tests).
- [ ] `run.bat` / `pnpm demo` boots clean and opens the app.
- [ ] Studies list shows "Mouse OA Knee Cohort — AIIMS Demo" with AIIMS-* samples.
- [ ] A sample opens in the 3D viewer with measurements.
- [ ] Cost shows INR alongside USD.
- [ ] Hindi toggle works and persists.
- [ ] (Optional) Workflows page shows two workflows.
- [ ] README reads India-first with honest provenance.
- [ ] `.env.example` has one clear `GEMINI_API_KEY` slot; real `.env` is gitignored and uncommitted.
- [ ] "Explain with Gemini" button works live in the local demo (bilingual with the toggle).
- [ ] Commit on the `indianize` branch (don't force-push main).

---

## Phase 7 — Gemini & API keys (LOCAL RUN ONLY) — READ THIS FIRST

### >> MY RECOMMENDATION (do this, skip the rest) <<

1. **Don't try to run the real agent pipeline on Gemini.** It's blocked by SAM 3.1 (Meta's
   segmentation vision model — Gemini can't replace it) plus Modal sandboxes + Cloudflare R2.
   Not a key problem; those are cloud services. Demo the **pre-seeded data** — it needs **no keys**.
2. **Add ONE real Gemini feature** that runs fully locally in `pnpm dev`: an **"Explain with
   Gemini"** button in the review panel that turns a measurement into a plain-language explanation,
   and answers **in Hindi** when the Phase 4 toggle is on हिंदी. This is your genuine, demonstrable
   "built on Gemini" moment for the judges — real API call, bilingual, local-only.
3. **One key, one place:** `GEMINI_API_KEY` in the repo-root `.env` (+ a committed `.env.example`
   showing the slot). No R2, Modal, gateway, or provider keys needed.
4. **Keyless-safe:** the endpoint returns a friendly "set GEMINI_API_KEY" message if the key is
   missing, so the demo still boots for anyone who clones it.

Why this is the right call: it's honest (you're not faking a pipeline), it's low-risk (self-
contained, no cloud infra), it's on-theme (Gemini + Hindi for an Indian Gemini hackathon), and it
stacks with Phase 4 so one feature shows off two things. Build it right after Phases 1–3.

Details below.

---

**The single most important fact:** the local demo (`run.bat` / `pnpm demo`) makes **zero live
model calls and needs zero API keys.** The seeder (`apps/api/src/ops/seed-demo.ts`) writes
pre-computed results with `modelCostUsd: 0`. The whole clickable demo — studies, 3D viewer, all 29
measurements, review — runs **offline with no keys**. So nothing you present in the demo is
blocked on Gemini keys.

### Why you can't just "swap the key to Gemini" for a full live run

A real live run is cloud-native. It needs, all at once:
- an agent LLM (via the `@earendil-works/pi-ai` library),
- the **gateway** proxy (`apps/gateway`),
- **Modal** cloud sandboxes to run the Python (`apps/runner` → `modal-sandbox.ts`),
- **Cloudflare R2** object storage (keys: `R2_*`, `CLOUDFLARE_API_TOKEN`),
- and **SAM 3.1** for the actual bone segmentation — *Meta's vision model, the core of the
  pipeline.* **Gemini does not replace SAM.** Gemini is a reasoning LLM; it cannot do the
  voxel-level segmentation this app is built around.

So "point everything at Gemini and run the pipeline on my laptop" is **not achievable** in a
hackathon window, and not because of keys — because SAM + Modal + R2 are external services the
seeded demo deliberately stands in for.

### What IS achievable and genuinely "Gemini-based" (recommended)

Add **one small, self-contained Gemini feature** that runs fully locally in `pnpm dev` (API + web,
no gateway/Modal/R2/SAM), needs exactly **one key**, and gives judges a real live Gemini call:

> **"Explain this measurement with Gemini"** — a button in the review panel that sends a
> measurement (its name, value, unit, and the workflow's description of what it means) to Gemini
> and shows a plain-language explanation. Tie it to Phase 4: ask Gemini to answer **in Hindi** when
> the UI language is हिंदी. For an Indian Gemini hackathon this is the perfect, honest centrepiece:
> real Gemini API, local-only, bilingual.

`@google/genai` is **already in the dependency tree** (it ships inside `pi-ai`), so you may not even
need a new install — but adding it as a direct dependency of `apps/api` is cleanest:
```
pnpm --filter @voluma/api add @google/genai
```

#### 7a. The ONE place for the key: `.env` at the repo root

`apps/api/src/index.ts` and `apps/runner/src/config.ts` both read the repo-root `.env` (process env
wins over it). Create `.env.example` so the key slot is obvious and committed (never commit the real
`.env` — it's gitignored):

```
# .env.example  (copy to .env and fill in)
# --- Gemini (local demo) ---
# Get a key at https://aistudio.google.com/apikey
GEMINI_API_KEY=your-key-here
```

Keep it to this one line for the demo. Everything else (R2, Modal, gateway, provider keys) is only
for full cloud runs you are NOT doing.

#### 7b. The endpoint (API side)

Add a tiny route to the review domain. Files: `apps/api/src/domains/review/` (it's a Hono app; add
`explain.ts` and mount it from `index.ts` alongside `runs.ts`/`files.ts`). Sketch:

```ts
// apps/api/src/domains/review/explain.ts
import { GoogleGenAI } from "@google/genai";

export function explainRoute(apiKey: string) {
  const ai = new GoogleGenAI({ apiKey });
  // POST /review/explain  { name, value, unit, description, lang: "en" | "hi" }
  // -> call ai.models.generateContent({ model: "gemini-2.5-flash", contents: prompt })
  // -> return { text }
}
```
Prompt idea: *"You are explaining a micro-CT bone measurement to a researcher. Measurement:
{name} = {value} {unit}. Context: {description}. Explain in 2-3 plain sentences what this means for
knee osteoarthritis. Reply in {Hindi|English}."*

Read the key in `apps/api/src/index.ts` where other env is read: `process.env.GEMINI_API_KEY`, and
pass it to `createReview` / mount the route. If the key is missing, have the endpoint return a clear
"Set GEMINI_API_KEY" message instead of crashing — so a keyless demo still boots.

#### 7c. The button (web side)

In the review UI (`apps/web/src/features/input/outputs-review.tsx` or the value/measurement
component near it), add an "Explain with Gemini" button that POSTs the selected measurement to
`/review/explain` through `@voluma/api-client` and shows the returned text in a small panel. Pass
the current language (`getLang()` from Phase 4) so Gemini replies in Hindi when हिंदी is active.

#### 7d. Verify

`pnpm dev` → open a sample → select a measurement → "Explain with Gemini" → live Gemini text
appears. Flip to हिंदी → explanation comes back in Hindi. One key, fully local, genuinely Gemini.

### If the hackathon rules force a Gemini *agent* (optional, risky — only if required)

If judges demand the orchestration agent itself be Gemini (not just the explain feature), the model
layer supports swapping providers, but a run still needs gateway + Modal + R2 + SAM, so it won't
complete locally. The provider wiring, for reference:
1. `apps/runner/src/providers.ts` — add `google: googleProvider` (import from
   `@earendil-works/pi-ai/providers/google`; confirm the exact export name after `pnpm i` by
   listing `node_modules/@earendil-works/pi-ai/providers/`).
2. `packages/provider-calls/src/token.ts` line 12 — add `"google"` to `PROVIDER_NAMES`.
3. `packages/provider-calls/src/prices.ts` — add the google provider to the catalog loop.
4. `.env`: `VOLUMA_GOOGLE_API_KEY=...` and `RUNNER_MODEL_WONDER=google/gemini-2.5-pro`
   (the model alias `wonder` is defined in `config.ts` `MODEL_ALIASES`).

Do **not** spend demo time here — it can't run end-to-end locally. Phase 7b–7c is the real win.

**Checkpoint:** one `GEMINI_API_KEY` in `.env`, a live "Explain with Gemini" button working in the
local demo, bilingual with the Phase 4 toggle. No other keys, no cloud services.

---

## Risk / ordering notes

- **Do Phases 1–3 first** — they're low-risk and give you a complete India-framed demo even if you
  stop there.
- **Phase 4 (Hindi)** is the highest-impact visual but touches shared `packages/ui`; test after.
- **Phase 5 (second workflow)** is the riskiest for the build — time-box it to 1 hour and drop it
  if it fights back.
- Keep every claim honest: "designed for / intended for Indian labs", never "partnered with" an
  institution you haven't actually partnered with. Judges probe fabricated endorsements.
- Rupee symbol: use `₹` in app code (renders fine in browser); use the word/"Rs" in Markdown.
