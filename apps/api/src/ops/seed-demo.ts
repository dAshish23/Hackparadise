/**
 * Operator script: seeds a complete local \$0 hackathon demo study (`Mouse OA Knee Cohort — AIIMS Demo`)
 * with 3 completed runs (Control, Vehicle OA, OA + Treatment), synthetic 3D micro-CT Zarr volumes,
 * smooth bone/ROI triangle meshes, all 29 mouse-OA measurements, To-Check items, and agent logs.
 *
 *   pnpm --filter @voluma/api seed:demo [--remote]
 *
 * Uses `OBJECT_STORE_DIRECTORY` when set (no Cloudflare R2 needed), else R2; writes to the active
 * `.dev/env.json` database (when `pnpm dev` is running) and/or `DATABASE_URL`.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { type EventInput, type RunEvent, runEventSchema } from "@voluma/contracts/events";
import { openingChange } from "@voluma/contracts/final-outputs";
import { outputsPrefix, reviewAssetKey, versionPath } from "@voluma/contracts/r2";
import { deletePrefix, type ObjectStore } from "@voluma/object-store";
import { directoryStore } from "@voluma/object-store/directory";
import { readOutputCatalog } from "@voluma/workflow/catalog-file";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  EXAMPLES_OPERATOR,
  events,
  inputs,
  piMessages,
  runs,
  studies,
  studyMembers,
} from "../domains/run/schema";
import {
  type Affine4x4,
  buildDemoKnee,
  type DemoKneeData,
  type DemoVariant,
  type SurfaceBundle,
  type VolumeBundle,
} from "./demo-knee";
import { r2FromEnv } from "./r2-dir";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const REPO_ROOT = resolve(import.meta.dirname, "../../../..");
const WORKFLOW_PATH = "workflows/mouse-oa";
const STUDY_ID = "study-demo-mouse-oa";
const STUDY_NAME = "Mouse OA Knee Cohort — AIIMS Demo";

const { values } = parseArgs({ options: { remote: { type: "boolean" } } });

function headCommit(): string {
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    }).trim();
    if (/^[0-9a-f]{40}$/.test(sha)) return sha;
  } catch {}
  return "0000000000000000000000000000000000000000";
}

function targetDatabaseUrls(): string[] {
  const urls = new Set<string>();
  const devEnvPath = resolve(REPO_ROOT, ".dev/env.json");
  if (existsSync(devEnvPath)) {
    try {
      const devUrl = JSON.parse(readFileSync(devEnvPath, "utf8")).databaseUrl;
      if (typeof devUrl === "string" && devUrl) urls.add(devUrl);
    } catch {}
  }
  if (process.env.DATABASE_URL) urls.add(process.env.DATABASE_URL);
  if (urls.size === 0) throw new Error("set DATABASE_URL or run `pnpm dev` first");
  for (const raw of urls) {
    const { hostname, host } = new URL(raw);
    if (!values.remote && !LOCAL_HOSTS.has(hostname)) {
      throw new Error(`${host} is not a local database; pass --remote to write to it`);
    }
  }
  return [...urls];
}

function objectStoreFromEnv(): { store: ObjectStore; label: string } {
  if (process.env.OBJECT_STORE_DIRECTORY) {
    const dir = resolve(process.env.OBJECT_STORE_DIRECTORY);
    return { store: directoryStore(dir, "/api/storage"), label: `directory ${dir}` };
  }
  const { store, bucket } = r2FromEnv();
  return { store, label: `r2 ${bucket}` };
}

const sha256Text = (text: string) =>
  createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");

interface SampleSpec {
  runId: string;
  inputId: string;
  subject: string;
  inputName: string;
  group: string;
  knee: string;
  variant: DemoVariant;
  createdAt: string;
}

const SAMPLES: readonly SampleSpec[] = [
  {
    runId: "demo-run-oa6-1rk",
    inputId: "demo-input-oa6-1rk",
    subject: "AIIMS-OA-001-RK",
    inputName: "AIIMS-OA-001-RK (Control)",
    group: "Control",
    knee: "right",
    variant: "control",
    createdAt: "2026-11-26T10:00:00.000Z",
  },
  {
    runId: "demo-run-oa7-1l",
    inputId: "demo-input-oa7-1l",
    subject: "AIIMS-OA-002-L",
    inputName: "AIIMS-OA-002-L (Vehicle OA)",
    group: "OA (Vehicle)",
    knee: "left",
    variant: "oa",
    createdAt: "2026-11-26T10:15:00.000Z",
  },
  {
    runId: "demo-run-oa8-19l",
    inputId: "demo-input-oa8-19l",
    subject: "AIIMS-OA-003-L",
    inputName: "AIIMS-OA-003-L (Treatment)",
    group: "OA + Treatment",
    knee: "left",
    variant: "treated",
    createdAt: "2026-11-26T10:30:00.000Z",
  },
];

async function writeVolumeAssets(store: ObjectStore, runId: string, bundle: VolumeBundle) {
  for (const file of bundle.zarrFiles) {
    await store.put(reviewAssetKey(runId, bundle.sha256, file.path), file.bytes);
  }
  for (const mesh of bundle.meshes) {
    await store.put(reviewAssetKey(runId, bundle.sha256, mesh.path), mesh.bytes);
  }
}

async function writeSurfaceAssets(store: ObjectStore, runId: string, bundle: SurfaceBundle) {
  await store.put(reviewAssetKey(runId, bundle.sha256, bundle.mesh.path), bundle.mesh.bytes);
}

function buildRunEvents(
  sample: SampleSpec,
  knee: DemoKneeData,
  catalog: ReturnType<typeof readOutputCatalog>,
  commit: string,
  textFiles: Record<string, { file: string; text: string }>,
): RunEvent[] {
  const { runId } = sample;
  const t0 = Date.parse(sample.createdAt);
  let seq = 0;
  const out: RunEvent[] = [];

  const push = (
    threadId: string,
    offsetSec: number,
    id: string,
    event: Omit<EventInput, "id" | "runId" | "threadId" | "createdAt">,
  ) => {
    seq += 1;
    const raw = {
      id,
      runId,
      threadId,
      seq,
      createdAt: new Date(t0 + offsetSec * 1000).toISOString(),
      ...event,
    };
    out.push(runEventSchema.parse(raw));
  };

  const rootId = `${runId}-root`;
  const mainId = `${runId}-main`;
  const intakeId = `${runId}-intake`;
  const segId = `${runId}-seg`;
  const tibiaId = `${runId}-tibia`;
  const femurId = `${runId}-femur`;

  // 1. Claim, threads, and opening outputs list.
  push(rootId, 0, `${runId}-root-start`, {
    type: "thread.started",
    payload: {
      name: "supervisor",
      parentThreadId: null,
      workflows: [{ repo: "voluma-bio/voluma", path: WORKFLOW_PATH, commit }],
      sandboxImage:
        "ghcr.io/voluma-bio/voluma-sandbox@sha256:b1b7bb213763305c6ebbae980a9f8c7783420ff94f4882a0c308e4532afdc47b",
      harness: "agents",
    },
  });
  push(rootId, 1, `${runId}-claim`, {
    type: "claim.started",
    payload: { resumed: false },
  });
  const opening = openingChange(catalog, undefined);
  if (!opening) throw new Error("mouse-oa catalog has no opening outputs");
  push(rootId, 2, `${runId}-opening-outputs`, {
    type: "outputs.changed",
    payload: opening,
  });

  push(mainId, 3, `${runId}-main-start`, {
    type: "thread.started",
    payload: {
      name: "main",
      parentThreadId: rootId,
      role: "main",
      model: "meta/muse-wonder-1.0",
    },
  });
  push(mainId, 4, `${runId}-main-plan`, {
    type: "message",
    payload: {
      role: "assistant",
      text: `Measuring all 29 Mouse OA endpoints on ${sample.subject}: intake cleanup -> SAM 3.1 bone segmentation -> tibia alignment & growth-plate tracing -> IIOC, trabecular, cortical, and distal femoral morphometry.`,
      usage: { input: 3420, output: 190, cacheRead: 0, cacheWrite: 3200, costUsd: 0.02 },
    },
  });

  const startWorker = (
    workerId: string,
    name: string,
    offsetSec: number,
    callId: string,
    brief: string,
  ) => {
    push(mainId, offsetSec, `${runId}-tc-${callId}`, {
      type: "tool.call",
      payload: { toolCallId: callId, name: "start_worker", input: { name, brief } },
    });
    push(workerId, offsetSec + 1, `${runId}-${name}-start`, {
      type: "thread.started",
      payload: {
        name,
        parentThreadId: mainId,
        spawnedBy: callId,
        role: "worker",
        model: "meta/muse-wonder-1.0",
      },
    });
    push(mainId, offsetSec + 1, `${runId}-tr-${callId}`, {
      type: "tool.result",
      payload: { toolCallId: callId, isError: false, output: `Started ${name}`, truncated: false },
    });
  };

  startWorker(
    intakeId,
    "intake.worker",
    5,
    "tc_start_intake",
    "Inspect scan metadata, remove holder/debris, choose segmentation threshold, and publish scan + rough joint frame.",
  );
  startWorker(
    segId,
    "segmentation.worker",
    25,
    "tc_start_seg",
    "Segment femur, tibia, patella, fibula, and menisci/osteophytes with segment_sam and validate with finish_labels.py.",
  );
  startWorker(
    tibiaId,
    "tibia.worker",
    65,
    "tc_start_tibia",
    "Align tibia-grid, propose growth plate via segment_plate, snap faces, and measure IIOC, subchondral plate, ROI-2, ROI-3, and cortex.",
  );
  startWorker(
    femurId,
    "femur.worker",
    75,
    "tc_start_femur",
    "Build femur-frame and place distal femoral landmarks a-d for DFL, DFW, and width/length ratio.",
  );

  // Track published versions for `madeFrom` provenance links.
  const latestVersion = new Map<string, number>();
  const publish = (
    threadId: string,
    offsetSec: number,
    outputId: string,
    callId: string,
    payload: Omit<
      Extract<RunEvent, { type: "output.published" }>["payload"],
      "outputId" | "version" | "path"
    >,
  ) => {
    const version = (latestVersion.get(outputId) ?? 0) + 1;
    latestVersion.set(outputId, version);
    push(threadId, offsetSec, `${runId}-pub-${outputId}-${version}`, {
      type: "output.published",
      payload: {
        outputId,
        version,
        path: versionPath(outputId, callId),
        ...payload,
      },
    });
  };

  const link = (id: string, role: "on" | "context" | "base" | "input") => ({
    id,
    version: latestVersion.get(id) ?? 1,
    role,
  });

  // Helper to publish file outputs whose content was written to ObjectStore.
  const publishFile = (
    threadId: string,
    offsetSec: number,
    outputId: string,
    callId: string,
    madeFrom: { id: string; version: number; role: "on" | "context" | "base" | "input" }[],
    detail?: Record<string, unknown>,
  ) => {
    const entry = textFiles[outputId];
    if (!entry) throw new Error(`missing demo text file for ${outputId}`);
    publish(threadId, offsetSec, outputId, callId, {
      kind: "file",
      files: [{ name: entry.file, sha256: sha256Text(entry.text) }],
      madeFrom,
      ...(detail && { detail }),
    });
  };

  // --- Intake worker ---
  push(intakeId, 8, `${runId}-intake-act`, {
    type: "activity",
    payload: { text: "Cleaning holder debris and calibrating HU display window" },
  });
  publishFile(intakeId, 12, "header", "tc_header", []);
  publishFile(intakeId, 14, "scan-notes", "tc_notes", []);
  publishFile(intakeId, 15, "scan-settings", "tc_settings", [link("header", "input")]);
  publish(intakeId, 18, "scan", "tc_scan", {
    kind: "base",
    files: [{ name: "hu.npy", sha256: knee.scan.sha256 }],
    madeFrom: [link("header", "input"), link("scan-settings", "input")],
    detail: {
      gridId: knee.scan.gridId,
      affine: knee.scan.affine,
      dtype: "int16",
      unit: "HU",
    },
  });
  push(rootId, 19, `${runId}:assets:${knee.scan.sha256}`, {
    type: "assets.ready",
    payload: {
      sourceSha256: knee.scan.sha256,
      levels: knee.scan.levels,
      meshes: knee.scan.meshes.map(({ bytes: _b, ...m }) => m),
    },
  });
  publish(intakeId, 20, "removal-mask", "tc_rmask", {
    kind: "overlay",
    base: "scan",
    files: [{ name: "removal-mask.npy", sha256: knee.removalMask.sha256 }],
    madeFrom: [link("scan", "base")],
    detail: { gridId: knee.scan.gridId, offsetZyx: [0, 0, 0] },
  });
  push(rootId, 20, `${runId}:assets:${knee.removalMask.sha256}`, {
    type: "assets.ready",
    payload: {
      sourceSha256: knee.removalMask.sha256,
      levels: knee.removalMask.levels,
      meshes: knee.removalMask.meshes.map(({ bytes: _b, ...m }) => m),
    },
  });
  publishFile(intakeId, 22, "frame", "tc_frame", [link("scan", "input")], {
    gridId: knee.scan.gridId,
    affine: knee.scan.affine,
  });
  publishFile(intakeId, 23, "bone-pieces", "tc_pieces", [link("scan", "input")]);
  push(intakeId, 24, `${runId}-intake-end`, {
    type: "thread.ended",
    payload: { status: "closed", note: "Scan cleaned and oriented; bone pieces catalogued." },
  });

  // --- Segmentation worker ---
  push(segId, 30, `${runId}-seg-sam-call`, {
    type: "tool.call",
    payload: {
      toolCallId: "tc_sam_bones",
      name: "segment_sam",
      input: { structures: ["femur", "tibia", "patella", "fibula", "menisci"] },
    },
  });
  push(segId, 45, `${runId}-seg-sam-res`, {
    type: "tool.result",
    payload: {
      toolCallId: "tc_sam_bones",
      isError: false,
      output: "Segmented 6 bone and meniscus/osteophyte structures.",
      truncated: false,
    },
  });
  publish(segId, 52, "bone-labels", "tc_labels", {
    kind: "overlay",
    base: "scan",
    files: [{ name: "labels.npy", sha256: knee.boneLabels.sha256 }],
    madeFrom: [link("scan", "base"), link("frame", "input")],
    detail: { gridId: knee.scan.gridId, affine: knee.scan.affine },
    ...(sample.variant === "control" && {
      toCheck: [
        {
          title: "Confirm medial meniscus vs osteophyte boundary on coronal slice",
          focus: {
            on: ["medial-meniscus-osteophyte"],
            box: { min: [44, 33, 18], max: [53, 46, 30] },
          },
        },
      ],
    }),
  });
  push(rootId, 53, `${runId}:assets:${knee.boneLabels.sha256}`, {
    type: "assets.ready",
    payload: {
      sourceSha256: knee.boneLabels.sha256,
      levels: knee.boneLabels.levels,
      meshes: knee.boneLabels.meshes.map(({ bytes: _b, ...m }) => m),
    },
  });
  publishFile(segId, 54, "small-structures", "tc_small", [link("bone-labels", "input")]);
  push(segId, 56, `${runId}-seg-end`, {
    type: "thread.ended",
    payload: { status: "closed", note: "All 6 structures verified via finish_labels.py." },
  });

  // --- Segmentation values ---
  const publishValue = (
    threadId: string,
    offsetSec: number,
    id: string,
    callId: string,
    madeFrom: { id: string; version: number; role: "on" | "context" | "base" | "input" }[],
    toCheck?: { title: string; focus?: { on: string[] } }[],
  ) => {
    const val = knee.metrics[id];
    if (!val) throw new Error(`missing demo metric ${id}`);
    publish(threadId, offsetSec, id, callId, {
      kind: "value",
      value: val,
      madeFrom,
      ...(toCheck && { toCheck }),
    });
  };

  publishValue(segId, 57, "patella-volume", "tc_v_patella", [link("patella", "on")]);
  publishValue(segId, 58, "lateral-meniscus-osteophyte-volume", "tc_v_lmo", [
    link("lateral-meniscus-osteophyte", "on"),
  ]);
  publishValue(segId, 59, "medial-meniscus-osteophyte-volume", "tc_v_mmo", [
    link("medial-meniscus-osteophyte", "on"),
  ]);
  publishValue(segId, 60, "bone-threshold", "tc_v_thresh", [
    link("bone-labels", "on"),
    link("scan-settings", "input"),
  ]);

  // --- Tibia worker ---
  publish(tibiaId, 72, "tibia-grid", "tc_tgrid", {
    kind: "base",
    files: [{ name: "hu.npy", sha256: knee.tibiaGrid.sha256 }],
    madeFrom: [link("scan", "base"), link("bone-labels", "input")],
    detail: {
      gridId: knee.tibiaGrid.gridId,
      affine: knee.tibiaGrid.affine,
      dtype: "int16",
      unit: "HU",
    },
  });
  push(rootId, 73, `${runId}:assets:${knee.tibiaGrid.sha256}`, {
    type: "assets.ready",
    payload: {
      sourceSha256: knee.tibiaGrid.sha256,
      levels: knee.tibiaGrid.levels,
      meshes: [],
    },
  });

  push(tibiaId, 76, `${runId}-tc-plate`, {
    type: "tool.call",
    payload: { toolCallId: "tc_seg_plate", name: "segment_plate", input: { threshold: 0.3 } },
  });
  push(tibiaId, 82, `${runId}-tr-plate`, {
    type: "tool.result",
    payload: {
      toolCallId: "tc_seg_plate",
      isError: false,
      output: "3-seed band vote growth-plate prediction finished (median distance 16.4 um).",
      truncated: false,
    },
  });

  const publishMask = (id: keyof DemoKneeData["masks"], sec: number, callId: string) => {
    const bundle = knee.masks[id];
    publish(tibiaId, sec, id, callId, {
      kind: "overlay",
      base: "tibia-grid",
      files: [{ name: `${id}.npy`, sha256: bundle.sha256 }],
      madeFrom: [link("tibia-grid", "base"), link("bone-labels", "input")],
      detail: { gridId: knee.tibiaGrid.gridId, offsetZyx: [0, 0, 0] },
    });
    push(rootId, sec, `${runId}:assets:${bundle.sha256}`, {
      type: "assets.ready",
      payload: {
        sourceSha256: bundle.sha256,
        levels: bundle.levels,
        meshes: bundle.meshes.map(({ bytes: _b, ...m }) => m),
      },
    });
  };

  const publishSurface = (id: keyof DemoKneeData["surfaces"], sec: number, callId: string) => {
    const bundle = knee.surfaces[id];
    publish(tibiaId, sec, id, callId, {
      kind: "overlay",
      base: "tibia-grid",
      files: [{ name: `${id}.npy`, sha256: bundle.sha256 }],
      madeFrom: [link("tibia-grid", "base")],
      detail: { gridId: knee.tibiaGrid.gridId, axis: 0 },
    });
    const { bytes: _b, ...meshMeta } = bundle.mesh;
    push(rootId, sec, `${runId}:assets:${bundle.sha256}`, {
      type: "assets.ready",
      payload: {
        sourceSha256: bundle.sha256,
        levels: [],
        meshes: [meshMeta],
      },
    });
  };

  publishSurface("articular-surface", 84, "tc_surf_art");
  publishSurface("growth-plate-proximal-face", 85, "tc_surf_gpp");
  publishSurface("growth-plate-distal-face", 86, "tc_surf_gpd");
  publishSurface("under-plate-boundary", 87, "tc_surf_up");

  publishMask("roi-iioc", 90, "tc_m_iioc");
  publishMask("roi-iioc-trabecular", 92, "tc_m_iioc_trab");
  publishMask("roi-subchondral-plate-medial", 94, "tc_m_sub_med");
  publishMask("roi-subchondral-plate-lateral", 95, "tc_m_sub_lat");
  publishMask("roi-metaphyseal", 97, "tc_m_meta");
  publishMask("cortex", 99, "tc_m_cortex");
  publishMask("roi-cortex-100um", 100, "tc_m_c100");
  publishMask("roi-cortex-1000um", 101, "tc_m_c1000");

  const publishRuler = (
    threadId: string,
    sec: number,
    id: keyof DemoKneeData["rulers"],
    base: "scan" | "tibia-grid",
    callId: string,
  ) => {
    const pts = knee.rulers[id];
    const json = JSON.stringify({ points: pts });
    publish(threadId, sec, id, callId, {
      kind: "overlay",
      base,
      files: [{ name: `${id}.json`, sha256: sha256Text(json) }],
      madeFrom: [link(base, "base")],
      detail: { points: pts },
    });
  };

  publishRuler(tibiaId, 102, "iioc-height-ruler", "tibia-grid", "tc_r_iioc");
  publishRuler(tibiaId, 103, "iioc-medial-ruler", "tibia-grid", "tc_r_iioc_m");
  publishRuler(tibiaId, 104, "iioc-lateral-ruler", "tibia-grid", "tc_r_iioc_l");
  publishRuler(tibiaId, 105, "tibial-width-ruler", "tibia-grid", "tc_r_tibw");

  // Tibial values.
  for (const [sec, id, onId, ctxIds] of [
    [106, "tv-tibial-iioc", "roi-iioc", ["growth-plate-proximal-face"]],
    [107, "bv-tibial-iioc", "roi-iioc", ["growth-plate-proximal-face"]],
    [108, "bv-tv-tibial-iioc", "roi-iioc", ["growth-plate-proximal-face"]],
    [
      109,
      "iioc-height",
      "iioc-height-ruler",
      ["roi-iioc", "growth-plate-proximal-face", "articular-surface"],
    ],
    [
      110,
      "iioc-height-medial-compartment",
      "iioc-medial-ruler",
      ["roi-iioc", "growth-plate-proximal-face", "articular-surface"],
    ],
    [
      111,
      "iioc-height-lateral-compartment",
      "iioc-lateral-ruler",
      ["roi-iioc", "growth-plate-proximal-face", "articular-surface"],
    ],
    [112, "tibial-width-at-the-growth-plate", "tibial-width-ruler", ["growth-plate-proximal-face"]],
    [
      113,
      "subchondral-bone-plate-thickness-medial",
      "roi-subchondral-plate-medial",
      ["articular-surface"],
    ],
    [
      114,
      "subchondral-bone-plate-thickness-lateral",
      "roi-subchondral-plate-lateral",
      ["articular-surface"],
    ],
    [115, "tv-iioc-trab", "roi-iioc-trabecular", ["under-plate-boundary"]],
    [116, "bv-iioc-trab", "roi-iioc-trabecular", ["under-plate-boundary"]],
    [117, "bv-tv-iioc-trab", "roi-iioc-trabecular", ["under-plate-boundary"]],
    [118, "metaphyseal-tv", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [119, "metaphyseal-bv", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [120, "metaphyseal-bv-tv", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [121, "metaphyseal-tb-n", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [122, "metaphyseal-tb-th", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [123, "metaphyseal-tb-sp", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [124, "metaphyseal-tb-nd", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [125, "metaphyseal-tb-tm", "roi-metaphyseal", ["growth-plate-distal-face"]],
    [
      126,
      "cortical-thickness-100-um-below-the-growth-plate",
      "roi-cortex-100um",
      ["cortex", "growth-plate-distal-face"],
    ],
    [
      127,
      "cortical-thickness-1000-um-below-the-growth-plate",
      "roi-cortex-1000um",
      ["cortex", "growth-plate-distal-face"],
    ],
  ] as const) {
    const check =
      id === "tibial-width-at-the-growth-plate" && sample.variant !== "treated"
        ? [
            {
              title: "Verify tibial width endpoints at fibula junction and medial prominence",
              focus: { on: ["tibial-width-ruler"] },
            },
          ]
        : undefined;
    publishValue(
      tibiaId,
      sec,
      id,
      `tc_${id.replaceAll("-", "_")}`,
      [link(onId, "on"), ...ctxIds.map((c) => link(c, "context"))],
      check,
    );
  }
  push(tibiaId, 128, `${runId}-tibia-end`, {
    type: "thread.ended",
    payload: { status: "closed", note: "Tibial IIOC, trabecular, and cortical metrics verified." },
  });

  // --- Femur worker ---
  publishFile(femurId, 130, "femur-frame", "tc_fframe", [link("bone-labels", "input")], {
    gridId: hashGridSimple("femur-frame", knee.scan.affine),
    affine: knee.scan.affine,
  });
  publishRuler(femurId, 132, "dfl-ruler", "scan", "tc_r_dfl");
  publishRuler(femurId, 133, "dfw-ruler", "scan", "tc_r_dfw");
  publishValue(femurId, 134, "distal-femoral-length-dfl", "tc_v_dfl", [link("dfl-ruler", "on")]);
  publishValue(femurId, 135, "distal-femoral-width-dfw", "tc_v_dfw", [link("dfw-ruler", "on")]);
  publishValue(femurId, 136, "width-length-ratio", "tc_v_wlr", [
    link("dfl-ruler", "on"),
    link("dfw-ruler", "on"),
  ]);
  push(femurId, 137, `${runId}-femur-end`, {
    type: "thread.ended",
    payload: { status: "closed", note: "Distal femoral landmarks a-d and ratio reported." },
  });

  // --- Main summary & close ---
  const metricNum = (id: string) => knee.metrics[id]?.number ?? 0;
  push(mainId, 140, `${runId}-main-close-msg`, {
    type: "agent.message",
    payload: {
      from: "main",
      to: "researcher",
      text: `Analysis complete for ${sample.subject}: BV/TV IIOC ${metricNum("bv-tv-tibial-iioc")}%, Cortical thickness (1000 µm) ${metricNum("cortical-thickness-1000-um-below-the-growth-plate")} mm, DFL ${metricNum("distal-femoral-length-dfl")} mm, W/L ratio ${metricNum("width-length-ratio")}.`,
    },
  });
  push(mainId, 141, `${runId}-main-end`, {
    type: "thread.ended",
    payload: { status: "completed" },
  });
  push(rootId, 142, `${runId}-root-end`, {
    type: "thread.ended",
    payload: {
      status: "completed",
      summary: `Completed all 29 Mouse OA measurements for ${sample.subject}.`,
    },
  });

  return out;
}

function buildTextFiles(sample: SampleSpec, knee: DemoKneeData) {
  const affineJson = (a: Affine4x4) => a;
  return {
    header: {
      file: "hu.json",
      text: JSON.stringify(
        {
          grid_id: knee.scan.gridId,
          shape: knee.scan.shapeZyx,
          spacing_zyx_mm: [0.021, 0.021, 0.021],
          affine_xyz_to_world_mm: affineJson(knee.scan.affine),
          unit: "HU",
          source: `${sample.subject} demo micro-CT stack`,
        },
        null,
        2,
      ),
    },
    frame: {
      file: "frame.json",
      text: JSON.stringify(
        {
          parent_grid_id: knee.scan.gridId,
          grid_id: knee.scan.gridId,
          affine_xyz_to_world_mm: affineJson(knee.scan.affine),
          shape: knee.scan.shapeZyx,
          spacing_zyx_mm: [0.021, 0.021, 0.021],
        },
        null,
        2,
      ),
    },
    "femur-frame": {
      file: "femur-frame.json",
      text: JSON.stringify(
        {
          parent_grid_id: knee.scan.gridId,
          grid_id: hashGridSimple("femur-frame", knee.scan.affine),
          affine_xyz_to_world_mm: affineJson(knee.scan.affine),
          shaft_axis: [0, 0, 1],
          ml_axis: [1, 0, 0],
        },
        null,
        2,
      ),
    },
    "scan-settings": {
      file: "scan-settings.json",
      text: JSON.stringify(
        {
          window_hu: [1000, 7500],
          segmentation_threshold_hu: knee.metrics["bone-threshold"]?.number ?? 2500,
          soft_tissue_peak_hu: 120,
          bone_peak_hu: 5600,
        },
        null,
        2,
      ),
    },
    "scan-notes": {
      file: "scan-notes.md",
      text: `# Scan Notes (${sample.subject})\n\n- **Group:** ${sample.group}\n- **Side:** ${sample.knee} knee\n- **Resolution:** 21.0 µm isotropic demo grid (96 × 80 × 80)\n- **Field of view:** Distal femur, patella, proximal tibia, fibula, and menisci/osteophytes present.\n`,
    },
    "bone-pieces": {
      file: "pieces.md",
      text: `# Bone Pieces (${sample.subject})\n\n1. **Femur** — distal shaft and medial/lateral condyles\n2. **Tibia** — proximal epiphysis, growth plate, metaphysis, and diaphysis\n3. **Patella** — anterior kneecap\n4. **Fibula** — lateral shaft\n5. **Medial meniscus/osteophyte** — medial joint space\n6. **Lateral meniscus/osteophyte** — lateral joint space\n`,
    },
    "small-structures": {
      file: "small-structures.md",
      text: `# Small Structures (Labels 5–12)\n\n- **Label 5 (Medial meniscus/osteophyte):** ${knee.metrics["medial-meniscus-osteophyte-volume"]?.number ?? 0} mm³\n- **Label 6 (Lateral meniscus/osteophyte):** ${knee.metrics["lateral-meniscus-osteophyte-volume"]?.number ?? 0} mm³\n- **Labels 7–12:** Absent in field of view.\n`,
    },
  };
}

function hashGridSimple(tag: string, affine: Affine4x4): string {
  return createHash("sha256").update(JSON.stringify({ tag, affine })).digest("hex").slice(0, 16);
}

async function storeRunFiles(
  store: ObjectStore,
  sample: SampleSpec,
  knee: DemoKneeData,
  textFiles: Record<string, { file: string; text: string }>,
  eventsList: RunEvent[],
) {
  await deletePrefix(store, `runs/${sample.runId}/`);

  await writeVolumeAssets(store, sample.runId, knee.scan);
  await writeVolumeAssets(store, sample.runId, knee.boneLabels);
  await writeVolumeAssets(store, sample.runId, knee.tibiaGrid);
  await writeVolumeAssets(store, sample.runId, knee.removalMask);
  for (const bundle of Object.values(knee.masks)) {
    await writeVolumeAssets(store, sample.runId, bundle);
  }
  for (const surf of Object.values(knee.surfaces)) {
    await writeSurfaceAssets(store, sample.runId, surf);
  }

  // Write published files (JSON, Markdown, and stub binaries) under outputs/<path>/.
  const stubBySha = new Map<string, Uint8Array>([
    [knee.scan.sha256, knee.scan.stubBytes],
    [knee.boneLabels.sha256, knee.boneLabels.stubBytes],
    [knee.tibiaGrid.sha256, knee.tibiaGrid.stubBytes],
    [knee.removalMask.sha256, knee.removalMask.stubBytes],
    ...Object.values(knee.masks).map((m) => [m.sha256, m.stubBytes] as const),
    ...Object.values(knee.surfaces).map((s) => [s.sha256, s.stubBytes] as const),
  ]);
  for (const e of eventsList) {
    if (e.type !== "output.published") continue;
    for (const f of e.payload.files ?? []) {
      const key = `${outputsPrefix(sample.runId)}${e.payload.path}/${f.name}`;
      const textEntry = textFiles[e.payload.outputId];
      if (textEntry && textEntry.file === f.name) {
        await store.put(key, Buffer.from(textEntry.text, "utf8"));
      } else if (f.name.endsWith(".json")) {
        await store.put(key, Buffer.from(JSON.stringify(e.payload.detail ?? {}, null, 2), "utf8"));
      } else {
        await store.put(key, stubBySha.get(f.sha256) ?? new Uint8Array(0));
      }
    }
  }
}

async function seedDatabase(
  url: string,
  labId: string,
  commit: string,
  allRuns: { sample: SampleSpec; events: RunEvent[] }[],
) {
  const { host, pathname } = new URL(url);
  console.log(`seeding database ${host}${pathname} (lab ${labId})`);
  const client = postgres(url);
  const db = drizzle(client, { casing: "snake_case" });
  try {
    await db.transaction(async (tx) => {
      for (const { sample } of allRuns) {
        await tx.delete(piMessages).where(eq(piMessages.runId, sample.runId));
        await tx.delete(events).where(eq(events.runId, sample.runId));
        await tx.delete(runs).where(eq(runs.id, sample.runId));
      }
      await tx.delete(studyMembers).where(eq(studyMembers.studyId, STUDY_ID));
      await tx.delete(studies).where(eq(studies.id, STUDY_ID));

      await tx.insert(studies).values({
        id: STUDY_ID,
        labId,
        name: STUDY_NAME,
        workflowId: "mouse-oa",
        createdBy: EXAMPLES_OPERATOR,
        example: true,
        createdAt: new Date(allRuns[0]?.sample.createdAt ?? Date.now()),
      });

      for (let i = 0; i < allRuns.length; i++) {
        const item = allRuns[i];
        if (!item) continue;
        const { sample, events: runEvents } = item;
        await tx
          .insert(inputs)
          .values({
            id: sample.inputId,
            labId,
            source: "upload",
            uploadedBy: EXAMPLES_OPERATOR,
            name: sample.inputName,
            status: "ready",
          })
          .onConflictDoUpdate({
            target: inputs.id,
            set: { name: sample.inputName },
          });

        await tx.insert(studyMembers).values({
          studyId: STUDY_ID,
          inputId: sample.inputId,
          subject: sample.subject,
          group: sample.group,
          attributes: { knee: sample.knee },
          position: i,
        });

        await tx.insert(runs).values({
          id: sample.runId,
          generation: randomUUID(),
          labId,
          startedBy: EXAMPLES_OPERATOR,
          studyId: STUDY_ID,
          workflows: [{ repo: "voluma-bio/voluma", path: WORKFLOW_PATH, commit }],
          inputId: sample.inputId,
          credentials: "voluma",
          model: "meta/muse-wonder-1.0",
          thinking: "medium",
          harness: "agents",
          example: true,
          createdAt: new Date(sample.createdAt),
          state: "ended",
          startedAt: new Date(Date.parse(sample.createdAt) + 1000),
          endedAt: new Date(Date.parse(sample.createdAt) + 142_000),
          outcome: "completed",
          modelCostUsd: 0,
          sandboxSeconds: 140,
        });

        const rows = runEvents.map(({ createdAt, ...rest }) => ({
          ...rest,
          createdAt: new Date(createdAt),
        }));
        for (let off = 0; off < rows.length; off += 50) {
          await tx.insert(events).values(rows.slice(off, off + 50));
        }
      }
    });
  } finally {
    await client.end();
  }
}

async function main() {
  const labId =
    process.env.GUEST_ORGANIZATION_ID || process.env.WORKOS_LAB_ORGANIZATION_ID || "org_demo";
  const commit = headCommit();
  const catalog = readOutputCatalog(REPO_ROOT, WORKFLOW_PATH);
  const { store, label } = objectStoreFromEnv();
  const urls = targetDatabaseUrls();
  console.log(`writing demo assets to ${label}`);

  const built = await Promise.all(
    SAMPLES.map(async (sample) => {
      const knee = buildDemoKnee(sample.variant);
      const textFiles = buildTextFiles(sample, knee);
      const evs = buildRunEvents(sample, knee, catalog, commit, textFiles);
      await storeRunFiles(store, sample, knee, textFiles, evs);
      return { sample, events: evs };
    }),
  );

  for (const url of urls) {
    await seedDatabase(url, labId, commit, built);
  }
  console.log(`seeded ${STUDY_ID} (${SAMPLES.length} samples)`);
}

await main();
