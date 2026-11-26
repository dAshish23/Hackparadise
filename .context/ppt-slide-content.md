# Voluma — PPT Slide Content

> This file contains the complete, slide-by-slide content for a 7-slide presentation following the hackathon submission guidelines. Each section maps to one slide with speaker notes and suggested visuals.

---

## SLIDE 1 — Title & Team Introduction

### Title
**Voluma: AI-Powered Micro-CT Bone Analysis for Osteoarthritis Research**

### Subtitle
*From scan to validated measurement — where every number traces to its evidence.*

### Details
- **Theme:** Healthcare / AI for Scientific Research
- **Category:** Software
- **Team Name:** *(fill in)*
- **Members:** *(fill in names and roles)*

### Suggested Visuals
- Voluma brand mark (from `packages/ui/src/brand/`)
- A clean hero shot of the 3D viewer showing a segmented mouse knee with bone labels and measurement overlays
- University of Rochester Medical Center logo (collaboration partner)

---

## SLIDE 2 — Problem Statement

### Headline
**Mouse OA research is bottlenecked by manual bone measurement — slow, subjective, and irreproducible.**

### The Problem

**Osteoarthritis (OA)** affected **595 million people** globally in 2020 — 7.6% of the world's population — and is projected to reach **nearly 1 billion by 2050**. The knee is the most common site. In the US alone, OA accounted for **\$80 billion** in healthcare spending in 2016. Despite this, **no approved drug slows the disease**.

Candidate drugs are tested first in **mouse models**, and **micro-CT scanning** is how labs measure what the disease does to bone: osteophytes, the subchondral plate, and trabecular structure. But:

| Pain Point | Impact |
|---|---|
| **Manual contouring** of bone is "time-consuming and subjective" | A single scan takes hours of expert time |
| **Labs define measurement regions differently** | Published results **cannot be compared** across studies |
| **Existing tools** (e.g., Amira) cost **thousands of dollars per year** and take **months to learn** | Excludes smaller labs and collaborators |

### Target Beneficiaries
- Preclinical OA researchers at academic labs worldwide
- Pharmaceutical companies running mouse OA drug trials
- The Yao Lab at the University of Rochester Medical Center (first deployment partner)

### Key Citations
- GBD 2021, *Lancet Rheumatology* 2023
- Dieleman et al., *JAMA* 2020
- Das Neves Borges et al., 2017
- *Osteoarthritis and Cartilage*, 2026

---

## SLIDE 3 — Proposed Solution

### Headline
**Voluma turns a micro-CT scan into validated measurements from a browser — AI agents do the analysis, humans verify in 3D.**

### How It Works (The Pipeline)

```
Upload Scan → AI Agents Analyze → Scripts Validate → Researcher Reviews in 3D → Corrects via Conversation
```

**Step-by-step:**

1. **Upload & Intake:** A researcher picks the mouse OA workflow and uploads a micro-CT scan. Automated intake reads the scan header, calibrates density, removes the sample holder and debris, and sets the segmentation threshold.

2. **AI Agent Analysis:** A main agent (Meta's Muse Wonder) plans the run and spawns up to **4 parallel workers**, each in its own cloud sandbox:
   - **Intake Worker** — Segments bones using SAM 3.1 (femur, tibia, patella, fibula, menisci, osteophytes)
   - **IIOC Worker** — Finds the growth plate, defines the IIOC region, and measures bone volume
   - **Femur Worker** — Places anatomical landmarks and measures distal femoral geometry
   - **Metaphysis Worker** — Measures trabecular bone structure below the growth plate

3. **Script-Based Validation:** Every measurement passes through validation scripts that **refuse outputs that break the method** — bones fused through, structures labelled wrong, impossible geometry — and tell the agent how to fix it.

4. **3D Interactive Review:** Each output opens in a **3D viewer** with axial, coronal, and sagittal slices. The researcher sees the segmentation, the measurement regions, and the evidence behind every number. Items the AI couldn't settle are marked **"To check"**.

5. **Conversational Corrections:** A message to the AI, with the current 3D view attached, starts a review agent that can redo work and publish a new version.

### Key Differentiator
> Every number traces to its evidence. The researcher doesn't trust a black box — they see exactly why each measurement is what it is, and correct it by talking to the AI.

---

## SLIDE 4 — Innovation & Uniqueness

### Headline
**Not just automation — an AI lab assistant that shows its work and accepts corrections.**

### What Makes Voluma Unique

| Innovation | Why It Matters |
|---|---|
| **Evidence-linked measurements** | Every value is shown alongside the segmentation, region, and QC image it was computed from — no black boxes |
| **Custom SAM 3.1 fine-tune for the growth plate** | A LoRA fine-tune that sits **16.4 µm** (~1.5 voxels) from expert-drawn lines; untrained SAM 3.1 returns **nothing** on the same scans |
| **Multi-agent architecture with self-checking** | A supervisor agent plans work, workers execute in parallel sandboxes, and validation scripts catch errors — the AI audits its own failures before retrying |
| **Conversational correction in 3D** | A researcher talks to the AI while looking at the 3D view; the AI sees the same view and redoes the step |
| **Standardised, reproducible method** | The same workflow definition runs on every scan, eliminating the inter-lab variability that makes OA studies incomparable |
| **Browser-based, no expensive software** | Replaces Amira (\$thousands/year, months to learn) with a web app any collaborator can use |
| **28 validated bone measurements** in a single automated run | Covers segmentation volumes, IIOC morphometry, trabecular microstructure (BV/TV, Tb.Th, Tb.Sp, Tb.N, Tb.Nd, Tb.Tm), subchondral plate thickness, cortical thickness, and the lab's novel femoral ratios |

### Advantages Over Existing Solutions

| Existing Approach | Limitation | Voluma's Advantage |
|---|---|---|
| Amira / CTAn (manual) | Hours per scan, subjective | Minutes, standardised, reproducible |
| Generic AI segmentation | No measurement, no validation | End-to-end: segment → measure → validate → review |
| Black-box ML models | No explainability | Full evidence chain visible in 3D |
| Single-model pipelines | Brittle, no self-correction | Multi-agent with supervisor, self-auditing, retry |

---

## SLIDE 5 — Technology Stack & Implementation

### Headline
**A production-grade monorepo: React in the browser, Node + Postgres on the server, AI agents in cloud sandboxes.**

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        BROWSER                               │
│  React + Vite │ Three.js 3D Viewer │ Zarr (OME) │ Tailwind  │
│  features/study │ features/input (review)                    │
└────────────────────────┬────────────────────────────────────┘
                         │ @voluma/api-client (typed)
┌────────────────────────▼────────────────────────────────────┐
│                     API (Node / Hono)                         │
│  domains/run │ domains/review │ domains/user                 │
│  Postgres (Drizzle ORM) │ Neon (cloud) │ WorkOS Auth         │
│  SSE event streams │ R2 object storage (Cloudflare)          │
└────────┬───────────────────────────────┬────────────────────┘
         │ claim / heartbeat / events     │ gateway proxy
┌────────▼──────────┐          ┌─────────▼─────────────────┐
│  RUNNER SERVICE    │          │  PROVIDER GATEWAY          │
│  Agent loop (Pi)   │          │  spend limits, key routing │
│  Modal sandboxes   │          │  model + tool providers    │
└────────┬──────────┘          └────────────────────────────┘
         │ bash, Python scripts
┌────────▼──────────────────────────────────────────────────┐
│  MODAL SANDBOX (CPU or GPU, no internet)                   │
│  Python scripts │ SAM 3.1 │ Growth-plate fine-tune         │
│  NumPy / SciPy / scikit-image / PyVista                    │
└────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React, Vite, TypeScript, Tailwind CSS, Three.js (3D viewer), Zarr (volumetric data), Zod (schema validation) |
| **Backend API** | Node.js, Hono (web framework), Drizzle ORM, PostgreSQL (Neon), SSE event streams |
| **Agent Runtime** | Pi agent core (`@earendil-works/pi-agent-core`), multi-threaded agent loop, event sourcing |
| **AI Models** | Meta Muse Wonder (planning agent), SAM 3.1 + custom LoRA fine-tune (segmentation) |
| **Cloud Compute** | Modal (serverless GPU sandboxes), Cloudflare R2 (object storage), Render (deployment) |
| **Auth** | WorkOS AuthKit (SSO, organisations), guest sessions |
| **ML Training** | PyTorch, SAM 3 training framework, LoRA (rank 16), Modal GPU training |
| **DevOps** | pnpm monorepo, Nx (caching), Biome (lint), Vitest (tests), GitHub Actions CI |

### Implementation Approach
- **Monorepo** with clean package boundaries — `packages/contracts` (Zod schemas) is the single source of truth
- **Event-sourced agent runs** — every action is a stored event; runs survive deploys and resume after crashes
- **Skill-based workflows** — written methods + Python scripts, snapshotted per run for reproducibility
- **Composable review** — the 3D viewer renders any output on any grid with the evidence drawn over the scan

---

## SLIDE 6 — Feasibility, Impact & Future Scope

### Headline
**A working product, built for one lab, designed for every lab.**

### Feasibility ✅

| Evidence | Detail |
|---|---|
| **Working prototype** | The full pipeline runs end-to-end: upload a scan, agents segment and measure, review results in 3D |
| **Real data** | Tested on the Yao Lab's actual OA6-1RK and OA8-19L micro-CT scans, not synthetic data |
| **Published model** | Growth-plate model weights are public on Hugging Face: [VolumaBio/mouse-knee-growth-plate](https://huggingface.co/VolumaBio/mouse-knee-growth-plate) |
| **Validated accuracy** | Growth-plate cut line sits 16.4 µm from expert-drawn lines (about 1.5 voxels) |
| **Deployed staging** | Running on Render with Neon Postgres, Cloudflare R2, and Modal sandboxes |
| **Multi-user auth** | WorkOS SSO for lab members, guest access for collaborators and demos |

### Expected Impact

- **10× faster analysis**: Minutes of researcher time instead of hours per scan
- **Reproducible science**: The same standardised method on every scan eliminates inter-lab measurement variability
- **Democratised access**: Any lab with a browser can use the same method — no Amira licence, no months of training
- **New OA metrics validated**: The lab's novel width/length ratios (ICC 0.85 and 0.89 for inter-rater reliability) become accessible to any collaborator
- **28 bone measurements** per run, covering 7 measurement sections: segmentation, tibial IIOC, IIOC trabecular, proximal tibial trabeculae, subchondral plate, cortical bone, and distal femoral geometry

### Scalability

- **Workflow-extensible**: New animal models (rat, rabbit) or bone sites need only a new `workflows/<name>/` directory with `outputs.yaml` and skills — the agent runtime, viewer, and review are shared
- **Cloud-native**: Modal sandboxes scale to zero when idle; each run is an independent, concurrent job
- **Multi-organisation**: The auth model already supports multiple labs, each seeing only their own data plus shared examples

### Future Scope

1. **Rat and rabbit knee workflows** — the architecture is animal-agnostic; only the anatomy reference and measurement protocol change
2. **Longitudinal tracking** — compare the same animal across time points on the Study → Compare page (strip plots, not bar charts)
3. **Automated study reports** — generate publication-ready figures and measurement tables from a completed study
4. **Collaborative review** — multiple researchers annotate and discuss the same scan in real time
5. **Integration with lab information systems (LIMS)** — import scans from and export results to existing lab databases
6. **Extension to other imaging modalities** — the agent + skill + viewer architecture applies to histology, MRI, and other quantitative imaging

---

## SLIDE 7 — Architecture Diagram & Conclusion

### System Architecture Diagram

> **Suggested visual**: A clean architecture diagram showing the data flow:

```mermaid
flowchart LR
    subgraph Researcher
        A["Upload micro-CT scan"] --> B["Pick workflow"]
    end
    subgraph Cloud["Voluma Cloud"]
        B --> C["API creates run"]
        C --> D["Runner claims run"]
        D --> E["Main agent plans"]
        E --> F1["Worker: Intake\n& Segmentation"]
        E --> F2["Worker: IIOC\n& Growth Plate"]
        E --> F3["Worker: Femoral\nGeometry"]
        E --> F4["Worker: Trabecular\nMicrostructure"]
        F1 & F2 & F3 & F4 --> G["Validation Scripts\nreject bad outputs"]
        G -->|Pass| H["Results stored\nwith evidence"]
        G -->|Fail| E
    end
    subgraph Review
        H --> I["3D Viewer\nwith evidence overlays"]
        I --> J["Researcher reviews\n& corrects via chat"]
        J -->|Redo| E
    end
```

### Key Metrics Summary

| Metric | Value |
|---|---|
| Growth-plate accuracy | **16.4 µm** from expert lines (~1.5 voxels) |
| Measurements per run | **28** validated bone metrics |
| Parallel workers | Up to **4** concurrent sandbox agents |
| Untrained SAM 3.1 baseline | **0 Dice** (returns nothing on these scans) |
| Model inference cost | **\$0.01** per 14-section prediction (GPU) |
| Training data | **460** labelled sections from **31** scans |
| Public model weights | ✅ HuggingFace ([VolumaBio/mouse-knee-growth-plate](https://huggingface.co/VolumaBio/mouse-knee-growth-plate)) |

### Conclusion

**Voluma is not a demo — it is a working platform** that turns the slowest, most subjective step in OA research into a fast, reproducible, transparent process. It:

- **Automates** what takes a trained expert hours per scan
- **Standardises** what is currently different at every lab
- **Shows its work** where other tools give a number and nothing else
- **Accepts corrections** through natural conversation, not arcane software

Built for the Yao Lab at the University of Rochester, designed for every preclinical imaging lab that measures bone disease.

> *"The analysis should take less time than the experiment."*

---

## APPENDIX — External Resources & Acknowledgements

- **SAM 3.1** by Meta AI Research — [facebookresearch/sam3](https://github.com/facebookresearch/sam3), used under the SAM License
- **Growth-plate model weights** — [VolumaBio/mouse-knee-growth-plate](https://huggingface.co/VolumaBio/mouse-knee-growth-plate), derivative work under SAM License
- **Pi Agent Core** — `@earendil-works/pi-agent-core` by Earendil Works
- **Training data** — micro-CT scans provided by the Yao Lab, University of Rochester Medical Center (not public)
- **Cited research:**
  - GBD 2021 OA study, *Lancet Rheumatology* 2023
  - Tang et al., *Biology* 2026 (the width/length ratios)
  - Das Neves Borges et al., 2017 (manual contouring critique)
  - *Osteoarthritis and Cartilage*, 2026 (inter-lab variability)
