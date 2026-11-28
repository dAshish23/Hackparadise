# Voluma — ML & Agents Q&A

Answers to the four questions from the handwritten notes (*"Read the ML Part"*), grounded in the repository's training code (`training/plate-finetune/`), workflow definitions (`workflows/`), agent harness (`packages/harness/`), and runner configuration (`apps/runner/`).

---

## 1. What datasets have been used?

### A. Primary Dataset — Yao Lab Mouse Knee Micro-CT Scans
- **Source:** Preclinical osteoarthritis (OA) mouse knee micro-CT scans provided by the **Yao Lab at the University of Rochester Medical Center** (10.5 µm isotropic voxel resolution). The raw scans are private and not publicly distributed.
- **Data Split (`training/plate-finetune/splits/v1.json` & `MODEL_CARD.md`):** **37 scans total** (with 3 individual sections dropped by eye due to bad labels: `OA7-4R` V246, `OA8-11R` V40, `OA7-2R` V296):
  - **Training set:** **31 scans** → **460** labelled coronal sections (e.g., `OA6-1RK`, `OA6-2RK`, `OA6-14LK3`, `OA7-1L`, etc.).
  - **Validation set (never trained on):** **4 scans** (`OA6-11RK`, `OA7-2R`, `OA8-21L`, `OA6-5RK`) → **58** coronal sections.
  - **Held-out Test set:** **2 scans** → **29** coronal sections:
    - `OA8-19L` (14 sections): **expert-reviewed** (a human expert corrected 12 of the 14 cut lines and passed 2).
    - `OA6-9RK` (15 sections): agent-traced labels (not expert-checked).
- **Input Representation (`scans.py`, `export.py`):**
  - 2D coronal sections `hu[:, V, :]` from `(W, V, U)` tibia grids.
  - Hounsfield Units (HU) windowed to `[-1000, 7000]`, converted to 8-bit grayscale, repeated across 3 channels (`RGB`), bilinearly resized to `1008 × 1008` (preserving aspect ratio) and zero-padded on the bottom/right.
  - Exported in COCO JSON + RLE mask format (`_annotations.coco.json`) with an extra `"ignore"` RLE mask covering fibula, loose bone fragments, reviewed plateau pieces/ossicles (`PLATE_PIECES`), gaps, and reviewer-marked `not_visible` columns.
- **Label Generation:**
  - Ground-truth growth-plate proximal and distal faces (`trace/annotations.json`, `trace/ends.json`) were initially traced by **Opus AI agents** (plus human review edits in `review.json` where present).
  - From those traces, two target datasets are exported:
    1. **Region dataset (`data/region`, `export.py`, prompt `"epiphysis"`):** Target mask is the IIOC (epiphysis) region above the growth-plate cut line.
    2. **Band dataset (`data/band`, `band.py`, prompt `"growth plate"`):** Target mask is the growth-plate band itself — per column `U`, all voxels between the proximal and distal faces plus the cut line dilated by 1 voxel (or cut line dilated by 3 voxels if no traced faces exist).

### B. Other Datasets Tested / Used in the Workspace
- **8 Public Mouse Knees (`L32 PUB` in `METHODS.md`):** 117 public images of 3-week knees (weighted at `0.3`) were tested alongside the Yao Lab training set for Recipe A. It did not beat Recipe A alone and was **not carried** into the final models.
- **End-to-End Application Evaluation Scans (`AGENTS.md`, `ppt-slide-content.md`):** Real Yao Lab scans such as `OA6-1RK` and `OA8-19L` (with reference annotations in `workflows/mouse-oa/skills/mouse-oa/references/oa6-1rk-annotations.json`) are used for full pipeline and browser testing.

---

## 2. What kind of model is trained, how many models have been trained, and what are their training configs?

### A. Kind of Model Trained
- **Base Model:** Meta's **SAM 3.1** (`Sam3Image` image segmentation model with text-prompt conditioning, from `facebook/sam3.1` checkpoint `sam3.1_multiplex.pt` and `facebookresearch/sam3` commit `f1647e8d0c1d280991f4d1b7d974c2704537fe66`).
- **Fine-Tuning Architecture (`model.py`):**
  - **LoRA (rank `16`, `lora_alpha = 32`)** injected into the ViT attention linear layers (`.*blocks\.\d+\.attn\.(qkv|proj)`).
  - **Full fine-tuning** of the neck, fusion encoder, DETR-style decoder, scoring/presence heads, and mask heads.
  - **Frozen:** Base ViT vision trunk (`backbone.vision_backbone.trunk.*`, except LoRA adapters) and the text encoder (`backbone.language_backbone.*`).
  - Each saved checkpoint is ~175 MB and stores only the trainable tensors + `lora_rank` (loaded on top of the base SAM 3.1 weights).
- **Two Formulations ("Recipes"):**
  1. **Band Model (Production / Release Recipe):** Text prompt `"growth plate"` — predicts the growth-plate band; converted to a cut line via skeletonization + face-midline extraction (`band_to_region.py`).
  2. **Region Model (Recipe A):** Text prompt `"epiphysis"` — predicts the IIOC epiphysis region above the cut line directly.

### B. How Many Models Have Been Trained
- **6 Final Production/Repo Checkpoints (`serve.py`, `README.md`, `MODEL_CARD.md`):**
  - **3 Band Checkpoints (`band-s0`, `band-s1`, `band-s2`):** Seeds `0, 1, 2` (Modal paths `/runs/l32-band-s{0,1,2}/ckpt-bestval.pt`), publicly released on Hugging Face at [`VolumaBio/mouse-knee-growth-plate`](https://huggingface.co/VolumaBio/mouse-knee-growth-plate). **The 3-seed ensemble of these Band checkpoints is the deployed staging/production recipe** (achieving **16.4 µm** median cut-line error on expert-reviewed `OA8-19L`, vs. 0 Dice / 1050 µm for untrained zero-shot SAM 3.1).
  - **3 Region Checkpoints (`region-s0`, `region-s1`, `region-s2`):** Seeds `0, 1, 2` (Modal paths `/runs/l29-a-s{0,1,2}/ckpt-bestval.pt`), kept internal on the Modal volume for comparison (33.8 µm 3-seed vote on `OA8-19L`).
- **Experimental Ablations (`METHODS.md`):** During research (experiments `L9`–`L33`), the authors also trained numerous experimental variants (frozen-only heads ~40.5M params, LoRA `r=64`, 8-scan Recipe A across 7 seeds, halves-crop `ZH`, rows-only crop `Z`, cut-band loss weighting, 2.5D context, public knees `PUB`, two-region target, densified sections Recipe B, etc.). None of those experimental models are carried in the final pipeline.

### C. Training Configurations (`train.py`, `train_config.yaml`, `model.py`, `losses.py`, `modal_train.py`)

| Setting | Value |
|---|---|
| **Base weights** | `sam3.1_multiplex.pt` (`facebook/sam3.1`) |
| **LoRA config** | `r = 16`, `lora_alpha = 32` (`2 * r`), `lora_dropout = 0.0`, targets `.*blocks\.\d+\.attn\.(qkv\|proj)` |
| **Input resolution** | `1008 × 1008` (aspect-preserving resize + bottom/right zero-pad) |
| **Normalization** | `mean = [0.5, 0.5, 0.5]`, `std = [0.5, 0.5, 0.5]` |
| **Train augmentations** | `DecodeRleIgnore`, `RandomHorizontalFlip`, `ColorJitter(brightness=0.2, contrast=0.2, saturation=0.0, hue=None)`, `RandomResizeAPI(1008)` |
| **Val transforms** | `DecodeRleIgnore`, `RandomResizeAPI(1008)` (no flip or color jitter) |
| **Optimizer** | `AdamW` (`lr = 1e-4`, `weight_decay = 0.1`) |
| **LR schedule** | Linear warmup (`5` steps) to constant `1e-4` |
| **Batch size & Steps** | `batch_size = 1`, `3000` training steps (`seeds = 0, 1, 2`) |
| **Precision & Stability** | `torch.bfloat16` autocast, gradient norm clip `0.1`; fused `vitdet.addmm_act` swapped for plain linear+activation; `gamma=0` focal loss Triton kernel disabled to prevent NaN gradients |
| **Validation & Saving** | Validation loss every `100` steps (`--val-every 100`); `ckpt-bestval.pt` saved at lowest validation loss |
| **Matchers** | `BinaryHungarianMatcherV2` (`cost_class=2.0`, `cost_bbox=5.0`, `cost_giou=2.0`, `alpha=0.25`, `gamma=2`) + `BinaryOneToManyMatcher` (`o2m_weight=2.0`, `alpha=0.3`, `threshold=0.4`, `topk=4`) |
| **Loss (`Sam3LossWrapper`, `local` norm)** | **Boxes:** `loss_bbox=5.0`, `loss_giou=2.0` <br>**Classification/Presence (`IABCEMdetr`):** `loss_ce=20.0`, `presence_loss=20.0`, `pos_weight=10.0`, `alpha=0.25`, `gamma=2`, `pad_n_queries=200` <br>**Segmentation (`MasksIgnore`):** `loss_mask=200.0` (sigmoid focal `alpha=0.25`, `gamma=2.0`), `loss_dice=10.0` (ignore pixels clamped to `-30.0` logit, target `0`) |
| **Hardware & Cost** | Local RTX 3090 (~70 min/seed, 5.4 GB VRAM) or Modal `A10`/`L40S` (~55 min/seed, 32 GB RAM, ~$0.10–$0.50/run) |
| **Inference Threshold** | `0.3` for Band (`"growth plate"`), `0.5` for Region (`"epiphysis"`) |

---

## 3. What does each part of the model do?

This breaks into two layers: **(A) internal SAM 3.1 neural components** and **(B) the end-to-end growth-plate inference & post-processing pipeline**.

### A. Internal Neural Architecture (`Sam3Image` + LoRA in `model.py`)
1. **ViT Vision Backbone (`backbone.vision_backbone.trunk`) + LoRA Adapters:**
   - Extracts multi-scale visual feature maps from the `1008 × 1008` windowed coronal micro-CT slice.
   - Base ViT weights stay frozen to retain general visual representations, while rank-16 LoRA adapters on attention `qkv`/`proj` layers adapt feature attention to micro-CT bone/cartilage textures.
2. **Text Encoder (`backbone.language_backbone`, Frozen):**
   - Encodes the text prompt (`"growth plate"` or `"epiphysis"`) into language embeddings.
3. **Neck & Fusion Encoder (Trainable):**
   - Projects multi-scale visual features and fuses them with the text embeddings so downstream detection and segmentation are conditioned on the prompt.
4. **DETR-Style Decoder (`pad_n_queries = 200`, Trainable):**
   - Uses learned object queries with cross-attention over the fused vision-language features to localize candidate growth-plate / epiphysis instances.
5. **Prediction Heads (Trainable):**
   - **Classification & Presence Head (`IABCEMdetr`):** Predicts whether the prompted structure is present in the section and assigns a confidence score to each query instance (filtered at threshold `0.3` for Band).
   - **Bounding Box Head (`Boxes`):** Regresses bounding boxes for each candidate instance.
   - **Mask Head (`MasksIgnore`):** Produces high-resolution pixel-wise segmentation logits for the growth-plate band (or IIOC region), trained ignoring non-tibia / ossicle / unlabelled voxels.

### B. End-to-End Inference & Post-Processing Pipeline (`serve.py`, `band_to_region.py`, `vote.py`, `plate_model.py`)
1. **Slice Windowing & Padding (`scans.py`, `export.py`):** Converts raw HU coronal sections to `[-1000, 7000]` 8-bit 3-channel images scaled/padded to `1008 × 1008`.
2. **3-Seed Prediction (`predict.py` / `serve.py`):** Loads SAM 3.1 once per Modal container and swaps in the trainable tensors of `band-s0`, `band-s1`, and `band-s2` sequentially with prompt `"growth plate"` and confidence threshold `0.3`, producing three raw band masks (`<name>.mask`).
3. **Skeleton & Face-Midline Extraction (`band_to_region.py`):**
   - `line_of`: Filters small noise pieces (`< 12` voxels), skeletonizes each band piece, finds its longest geodesic path via Dijkstra (`skeleton_path`), extends ends up to `10` voxels to reach the tibia envelope cortex (`extend`), and chains non-overlapping pieces left-to-right.
   - `band_faces`: Finds the proximal (`top`) and distal (`bottom`) band boundary rows in each column `U` within `MID_MAX = 4` voxels of the skeleton line.
   - `midline`: Shifts each cut-line point to the midpoint `(top + bottom) / 2` between the two band faces.
   - `label_section`: Uses that cut line as a 4-connected wall inside the tibia envelope to flood-fill and extract the IIOC region (`<name>.region`) and its cut boundary (`<name>.cut`).
4. **3-Seed Ensemble Voting (`vote.py`):** Combines the three seeds into `vote.region` and `vote.cut` by keeping voxels where at least half of non-empty seeds agree (`--abstain`).
5. **Workflow Integration & QC (`plate_model.py`, `segment_plate` tool):**
   - Sends sampled coronal sections to Modal `plate-serve` through the gateway.
   - Computes the per-column median proximal/distal faces across checkpoints, flags columns where checkpoints disagree (`> flag_spread_um`), too few checkpoints detected the plate, or faces fall off the tibia mask, detects `suspect` stray pieces (e.g., fibula growth plate), and outputs `plate-annotations.json` + QC JPEG sheets for the AI worker to inspect and refine.

---

## 4. What agents are working, and what agents are created by the owners?

### A. Agents Created by the Owners (Production Multi-Agent System)
The owners built a custom event-sourced **Agent Loop** (`packages/harness/src/loop.ts`, `loop-shell.ts`) built on **`@earendil-works/pi-agent-core`**, using role files in `workflows/core/agents/` (`main.md`, `worker.md`, plus shared prompt files `environment.md`, `words.md`, `review.md` and skill `researcher/SKILL.md`).

- **Default LLM powering the agents (`apps/runner/src/config.ts`):**
  - Production role default (`model: wonder`, `thinking: medium`): **`meta/muse-wonder-1.0`** (Meta Muse Wonder).
  - Additional supported providers (`apps/runner/src/providers.ts`): `meta` (also `meta/muse-spark-1.3-contributor` for benchmarks), `deepseek` (`deepseek/deepseek-flash` for local plumbing checks), `anthropic`, and `openai`.

- **Agents active during a run:**
  1. **Supervisor (Deterministic Code Root — `supervisor`):**
     - Non-LLM control loop (`loop.ts`) that manages thread lifecycles, enforces the max concurrency of **4 active workers** (`WORKER_LIMIT = 4`), delivers messages/notices via persisted event logs (`events` and `pi_messages` in Postgres), and recovers runs across crashes or deploys.
  2. **Main Agent (`main`, role `workflows/core/agents/main.md`):**
     - The orchestrator/planner. Reads `/run/final-outputs.yaml` and the workflow skill (`mouse-oa`), writes `/work/main/plan.md`, updates the researcher via `message`, spawns/closes named workers (`start_worker`, `close_worker`), audits reported evidence against `expect:` lines (*"Look before you trust"*), decides stale downstream outputs (`keep_output`), and closes the run (`close`).
  3. **Review Main Agent (`main.N`, role `main.md` + `workflows/core/review.md` + `researcher` skill):**
     - Spawned automatically when a researcher reopens a completed run from the 3D viewer to ask questions or request corrections (initialized with a handover summary of the prior main's transcript).
     - All result-modifying tools (`start_worker`, `report_output`, `change_outputs`, `keep_output`) are gated by `packages/harness/src/tools/gate.ts` (`approval.requested`), holding execution until the researcher explicitly approves.
  4. **Named Worker Agents (role `workflows/core/agents/worker.md`, up to 4 concurrent):**
     - Each worker runs outside the sandbox in Node and operates inside its own isolated **Modal Linux sandbox** (no internet, R2 mounts, Python 3.12 scientific stack, plus gateway tools `segment_sam` for zero-shot 3D SAM 3.1 bone tracking and `segment_plate` for the fine-tuned growth-plate model).
     - In `workflows/mouse-oa/skills/mouse-oa/references/suggested-plan.md` (and `ppt-slide-content.md`), Main partitions work across domain-owning workers:
       - **Intake & Segmentation Worker:** Cleans the scan (`scan-intake`), sets window/threshold, orients the joint (`orient-joint`), segments bones/structures with `segment_sam`, and runs `segmentation-check` (`finish_labels.py`) + bone volumes.
       - **Tibial Frame, IIOC & Metaphysis Worker(s):** Aligns `tibia-grid`, calls `segment_plate` (`plate_model.py` → Modal `plate-serve`) to propose growth-plate faces, traces/verifies faces, and measures IIOC (ROI-1), subchondral plate, IIOC trabecular (ROI-2), proximal tibial metaphysis (ROI-3), and cortical thickness.
       - **Femur Worker:** Places distal femoral landmarks (`a`–`d`), measures DFL/DFW rulers and novel width/length ratios, and writes Amira landmarks.
       - **Audit & Blind Verification Workers (Dynamic):** When a script refuses or fails, Main spawns a fresh **audit worker** to diagnose the root cause end-to-end; when an output is uncertain or has a `To check` item, Main can spawn a **`blind` worker** (`start_worker` with `blind: <worker>`) that cannot see the first worker's files or conclusions to independently judge or redo the output.

### B. Offline Agents Used by Owners During Data Creation & Experiments
- **Opus Tracing Agent (`METHODS.md` L13, L15):** An Anthropic Claude Opus coding agent was run offline by the owners to inspect micro-CT section images and trace the proximal/distal growth-plate faces (`annotations.json`, `ends.json`) that generated the training/validation/test labels.
- **Muse Spark 1.3 Contributor (`METHODS.md` L22, L23):** Evaluated offline by the owners on the same tracing task using images and numeric/Hessian text tools (scored 82–116 µm; not used in production).
