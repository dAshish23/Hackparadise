# Voluma — Pitch (Indian Gemini Hackathon)

**One line:** Voluma turns a micro-CT knee scan into validated bone measurements with AI, in a
browser — every number traceable to its evidence — so an Indian research lab can do work that today
needs ₹5–8 lakh/year commercial software.

## The problem

- Osteoarthritis affects an estimated **60+ million** people in India for the knee alone, and
  ~180 million across all arthritis (ICMR) — among the highest burdens in the world.
- Labs study the disease in mouse and rat models and measure bone change with micro-CT. The scan is
  fast; the **analysis is slow, manual and subjective**, and commercial tools (e.g. Amira) cost
  **₹5–8 lakh per seat per year** — out of reach for most ICMR/DBT-funded public labs.
- There is still **no approved drug** that slows OA, so faster, comparable measurement matters.

## The solution

- A browser app where **AI agents** segment the bones, place the regions and landmarks, measure,
  and **check their own work** — then the researcher reviews each result in **3D beside the evidence
  it rests on**, and corrects it by talking to the AI.
- **₹0 software cost.** Runs on a laptop. Validated method (the whole-bone ratios track OA severity
  and agree between raters at **ICC 0.85 / 0.89** — real, peer-reviewed research).

## Why Gemini

- An **"Explain with Gemini"** action turns any measurement into a plain-language explanation of
  what it means for the disease — and answers **in Hindi** when the UI is set to हिंदी. Real Gemini
  API call, runs fully locally, bilingual.

## Localisation for India

- **Full Hindi UI toggle** (Settings → Language → हिंदी).
- **Costs shown in ₹** alongside USD everywhere spend appears.
- Demo cohort framed as an **AIIMS** study.

## Extensibility

- The same agent pipeline isn't one-lab, one-animal: a **Rat OA knee** workflow preview is listed
  alongside Mouse OA (rat models are common in Indian labs because they are cheaper to house).

## Honesty (judges will probe this)

- The underlying scientific method is real published research (Yao Lab, University of Rochester).
  **We built the accessible, localised, Gemini-assisted platform around it** — we do not claim a
  partnership with any Indian institution; the framing is "designed for / intended for" Indian labs.

## Demo script (≈3 min)

1. Open the **"Mouse OA Knee Cohort — AIIMS Demo"** study → open a sample (`AIIMS-OA-001-RK`).
2. Show the **3D viewer + orthogonal slices**; select one measurement and show the **evidence** and
   the **"To check"** items — every number traces to what it rests on.
3. Click **"Explain with Gemini"** → plain-language explanation appears (live Gemini call).
4. Settings → **Language → हिंदी**, reload → the UI and the Gemini explanation come back in Hindi.
5. Show **cost in ₹**, then the **Workflows** page with Mouse OA + **Rat OA (preview)** — one
   pipeline, extensible.

## Target users

ICMR/DBT-funded orthopaedics and biomedical-engineering labs — AIIMS, the IITs, JIPMER, CMC Vellore.
