# Voluma PPT Images — Usage & Slide Placement Guide

All **14 images** embedded in [Voluma-PPT-Content.docx](../Voluma-PPT-Content.docx) are collected in this folder, prefixed by slide number (`slide-01-*` through `slide-07-*`).

---

## Quick Placement Matrix

| Slide | Slide Topic | Image Filename | Purpose / Use in Slide | Suggested Caption |
| --- | --- | --- | --- | --- |
| **Slide 1** | **Title & Team Introduction** | `slide-01-voluma-lockup.png` | Official brand logo, wordmark, and one-line mission statement at the top of the cover slide. | *(Logo header — no caption needed)* |
| **Slide 1** | **Title & Team Introduction** | `slide-01-hero-3d-review.png` | Primary product hero visual showing 3D bone mesh + 3 orthogonal CT slices + "To check" evidence card + "The AI" chat side-by-side. | Voluma's 3D & orthogonal slice workspace reviewing mouse knee scan `OA6-1RK` with evidence-linked "To check" cards and "The AI" assistant. |
| **Slide 2** | **Problem Statement** | `slide-02-fig-2a-manual-amira-landmarks.jpg` | Shows the slow manual 3D landmarking workflow in Amira (`a`–`d` for Distal Femoral Length & Width). Visually anchors why manual analysis takes hours per scan. | Manual Amira landmarking protocol (points `a`–`d` for DFL & DFW) — slow to perform consistently by hand. |
| **Slide 2** | **Problem Statement** | `slide-02-fig-2b-manual-roi3-trabecular.jpg` | Shows manual trabecular ROI-3 extraction boundaries (`50 µm` below growth plate, `200 µm` height, `20 µm` cortical clearance), illustrating why differing ROI placement across labs breaks comparability. | Manual trabecular ROI-3 extraction — minor boundary differences across labs make published OA results incomparable. |
| **Slide 3** | **Proposed Solution** | `slide-03-fig-3a-solution-pipeline.png` | End-to-end 5-stage pipeline diagram (`Upload & Intake → Agents Analyze → Scripts Validate → 3D Review → Chat Fix` with human-in-the-loop re-run arrow). | Voluma's 5-stage pipeline from micro-CT upload to conversational 3D verification. |
| **Slide 3** | **Proposed Solution** | `slide-03-fig-3b-conversational-3d-marks.png` | Proves interactive human-in-the-loop correction: researcher places point (`P1`) and ruler (`R1 = 1.88 mm`) annotations directly in 3D/slices and attaches them to "The AI" chat alongside QC thumbnails. | Conversational correction in 3D — interactive point (`P1`) and ruler (`R1 = 1.88 mm`) marks attached to "The AI" chat with QC provenance. |
| **Slide 4** | **Innovation & Uniqueness** | `slide-04-fig-4-growth-plate-comparison.png` | Empirical benchmark proving the fine-tuned SAM 3.1 growth-plate model's breakthrough: untrained Meta SAM 3.1 returns **no mask** (`0` Dice), while Voluma's 3-seed LoRA fine-tune achieves `16.4 µm` (~1.5 voxels) on `OA8-19L`. | Cross-scan growth-plate comparison: reference cut lines vs. untrained Meta SAM 3.1 (no mask returned) vs. Voluma's 3-seed LoRA fine-tune (`16.4 µm` accuracy on `OA8-19L`). |
| **Slide 5** | **Technology Stack & Implementation** | `slide-05-fig-5a-system-architecture.png` | Full production architecture diagram showing Browser (`React/Three.js/OME-Zarr`) ↔ API (`Node/Hono/Neon Postgres/R2/WorkOS`) ↔ `Pi Agent Runner` + `Provider Gateway` ↔ `Modal GPU Sandboxes`. | Production system architecture across Browser, Hono API, Pi Agent Runner, Provider Gateway, and Modal GPU Sandboxes. |
| **Slide 5** | **Technology Stack & Implementation** | `slide-05-fig-5b-agent-telemetry.png` | Real execution proof of the multi-agent runtime: live worker reasoning logs, tool calls, sandbox time, and per-run cost telemetry in Run Details. | Live multi-agent run transcript and execution telemetry (per-worker steps, sandbox runtime, and cost tracking). |
| **Slide 5** | **Technology Stack & Implementation** | `slide-05-fig-5c-dfl-ruler-3d.png` | Shows automated Distal Femoral Length (`2.07 mm`) rendered across 3D mesh and orthogonal slice planes alongside the output list. | Automated Distal Femoral Length (`DFL = 2.07 mm`) rendered in 3D and orthogonal planes alongside the 29-output panel. |
| **Slide 6** | **Feasibility, Impact & Future Scope** | `slide-06-fig-6a-task-dependency-graph.png` | Proves end-to-end execution feasibility on real Yao Lab scan `OA6-1RK`, showing the complete task DAG and quantitative results per stage. | Automated Mouse OA task dependency graph on real scan `OA6-1RK` showing measured outputs at each stage. |
| **Slide 6** | **Feasibility, Impact & Future Scope** | `slide-06-fig-6b-cohort-compare-plots.png` | Demonstrates study-level research impact and multi-sample scalability via strip plots (`BV/TV`, `Cortical thickness`, `DFL`) and exportable measurement tables. | Study-level Cohort Comparison with strip plots (`BV/TV`, cortical thickness, DFL) and exportable values. |
| **Slide 7** | **Prototype, Workflow & Conclusion** | `slide-07-fig-7a-agent-validation-loop.png` | Architecture/workflow diagram showing how the supervisor (`Meta Muse Wonder`) fans out to 4 parallel workers and enforces deterministic Python script gates with automatic retry on failure. | Multi-agent Mouse OA execution workflow with deterministic script gates and supervisor retry loop. |
| **Slide 7** | **Prototype, Workflow & Conclusion** | `slide-07-fig-7b-workflow-catalog.png` | Prototype evidence of the standardized Mouse OA Knee workflow catalog listing all **29** structured measurements and physical units across anatomical sections. | Mouse OA Knee workflow catalog in the web app detailing all 29 standardized measurements and units. |

---

## Original Source Mapping

| PPT Image | Source Path |
| --- | --- |
| `slide-01-voluma-lockup.png` | Cropped from `.github/pr-assets/consistent-rail-controls/lockup-light.jpg` |
| `slide-01-hero-3d-review.png` | `.github/pr-assets/am-study/example-scan-light.png` |
| `slide-02-fig-2a-manual-amira-landmarks.jpg` | `workflows/mouse-oa/skills/mouse-oa/examples/femoral-geometry/deck-points-a-d.jpg` |
| `slide-02-fig-2b-manual-roi3-trabecular.jpg` | `workflows/mouse-oa/skills/mouse-oa/examples/metaphyseal-roi/deck-roi3.jpg` |
| `slide-03-fig-3a-solution-pipeline.png` | Generated diagram (`pipeline_solution.png`) |
| `slide-03-fig-3b-conversational-3d-marks.png` | `.github/pr-assets/am-review6b/18-ruler.png` |
| `slide-04-fig-4-growth-plate-comparison.png` | `training/plate-finetune/figures/plate-cut-comparison.png` |
| `slide-05-fig-5a-system-architecture.png` | Generated diagram (`system_architecture.png`) |
| `slide-05-fig-5b-agent-telemetry.png` | `.github/pr-assets/am-study/example-agents-run-details-light.png` |
| `slide-05-fig-5c-dfl-ruler-3d.png` | `.github/pr-assets/jimyao-am-rulers/dfl-ruler-review.png` |
| `slide-06-fig-6a-task-dependency-graph.png` | `.github/pr-assets/am-study/example-report-light.png` |
| `slide-06-fig-6b-cohort-compare-plots.png` | `.github/pr-assets/am-study/light-compare.png` |
| `slide-07-fig-7a-agent-validation-loop.png` | Generated diagram (`agent_workflow.png`) |
| `slide-07-fig-7b-workflow-catalog.png` | `.github/pr-assets/jimyao-output-sections/workflows-page.png` |
