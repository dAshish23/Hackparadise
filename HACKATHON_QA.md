# Hackathon Q&A — AI Models & Agents

Judge-ready answers about the AI models and agent architecture behind Voluma. Keep answers at
"say-it-out-loud" length; the **bold** numbers are the ones to memorize.

---

## 1. SAM 3.1 — the segmentation model

**Q: What model does the segmentation?**
SAM 3.1 — Meta's "Segment Anything" model. It's a *promptable* vision model: our agents give it a
box, a point, or just a word ("tibia") on one slice, and it outlines that structure and tracks it
through the whole scan. We call it through Meta's API via our own gateway, ~**$0.07–0.10 per call**.

**Q: A CT scan is 3D — how does an image model handle that?**
We treat the volume as a **video** — a stack of slices. SAM tracks a prompted structure across the
slices in both directions, so one prompt segments the bone through the entire scan.

**Q: Why SAM instead of training your own U-Net / nnU-Net?**
SAM is **zero-shot and promptable** — no per-structure training set to collect and label. The
agents prompt it on the fly for the femur, tibia, patella and fibula. That's a huge
data-and-time saving versus training a custom segmenter for each bone.

**Q: Do you host the model?**
No — it runs on Meta's servers; we stay lightweight. Only the *agents* and measurement scripts run
in our sandboxes, next to the data.

---

## 2. The growth-plate model — our own fine-tune

**Q: You fine-tuned a model — why, and how?**
Plain SAM can't reliably trace the **growth plate**, a thin line the tibial (IIOC) measurements
depend on. So we fine-tuned SAM 3.1 with **LoRA (rank 16, alpha 32)** on its ViT attention layers
plus the trained heads — **3000 steps, lr 1e-4, AdamW**, on the lab's real traced scans.

**Q: How accurate is it?**
**16.4 µm** — about **1.5 voxels** — from an expert's hand-drawn lines. For reference, a perfect
trace scores ~11 µm through the same metric. We run **3 seeds and vote** for reliability.

**Q: Why LoRA instead of a full fine-tune?**
Small checkpoints, less overfitting on limited data, and only ~2× the time per step. In our
experiments LoRA beat training the heads alone, so we shipped it. Weights are public:
`VolumaBio/mouse-knee-growth-plate`.

---

## 3. The agents — the orchestration layer

**Q: What's the agent architecture?**
A **main agent** plans the run and spawns up to **four workers**, each in its own sandbox:
intake/segmentation, straighten the tibia, find the growth plate and IIOC, and place the femur
landmarks and measure. Each worker publishes its outputs **with the evidence they rest on**.

**Q: What model drives the agents?**
The agent LLM is configurable — production uses a large model (Meta's Muse Wonder); cheap local
test runs use DeepSeek. The LLM is the *brain* that prompts SAM and runs the scripts — it never
produces the measurements itself.

**Q: How do you stop the AI from hallucinating numbers?**
The numbers come from **deterministic Python scripts** on the segmented voxels — not from the LLM.
On top of that, **checking scripts reject impossible results** (two bones fused through bone,
femur/tibia labelled the wrong way round, a femur width shorter than the bone) and **flag anything
uncertain as "To check"** for the human.

**Q: Why multi-agent instead of one big prompt?**
The task has distinct sub-steps, each with its own method and checks. Workers isolate context and
run in parallel; when a step fails, main audits it and has it redone. One prompt couldn't carry
all that reliably.

**Q: What tools do the agents have?**
`segment_sam` (SAM 3.1), the growth-plate model, the Python measurement scripts, and file
operations — all running in sandboxes next to the data, reached through a gateway that adds the
keys and meters spend.

---

## 4. Gemini — plain-language explanations

**Q: Where does Gemini fit?**
The **"Explain with Gemini"** button turns any measurement into a plain-language explanation for
the researcher (and can answer in Hindi). It's a **server-side call** — the key never reaches the
browser — using `gemini-flash-lite-latest`, ~1–2s responses.

**Q: Why not use Gemini for the segmentation too?**
Gemini is a **language** model; segmentation is a **pixel/vision** task that SAM does. Different
jobs — Gemini reads and writes words, SAM traces shapes.

---

## 5. Likely curveballs

| Judge asks | Your answer |
|---|---|
| *What's actually novel?* | An agent pipeline that **checks its own work**, where **every number traces to its evidence**, plus a growth-plate fine-tune that hits expert-level accuracy. |
| *Cost per run?* | Agent model calls + SAM calls, shown live in the UI (now in **₹**). A SAM call is ~$0.07–0.10. |
| *Known failure modes?* | SAM occasionally 404s on a tiny box prompt; the growth-plate model can miss a sliver section (the **3-seed vote** covers it); model overload (we retry/handle it). |
| *How is it validated?* | The two headline ratios are validated to **ICC 0.85 / 0.89** in peer-reviewed work; the growth-plate model to **16.4 µm** vs an expert. |
| *Why trust it over a human?* | We don't replace the human — they review every number in 3D beside its evidence and correct by chatting to the AI. |

---

## Cheat-sheet numbers

SAM 3.1 · LoRA rank 16 · 3000 steps · 16.4 µm (~1.5 voxels) · 3-seed vote · 29 measurements ·
ICC 0.85 / 0.89 · 4 workers · SAM call ~$0.07–0.10.
