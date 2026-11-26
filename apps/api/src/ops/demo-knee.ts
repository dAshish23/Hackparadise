/**
 * Synthetic 3D mouse-knee micro-CT volume, anatomical labels, ROI masks, growth-plate surfaces,
 * Zarr v2 multiscale pyramids, and smooth triangle meshes for local hackathon demo seeding.
 */
import { createHash } from "node:crypto";

export type DemoVariant = "control" | "oa" | "treated";
export type Zyx = [number, number, number];
export type Affine4x4 = [
  [number, number, number, number],
  [number, number, number, number],
  [number, number, number, number],
  [number, number, number, number],
];

export interface ZarrFile {
  path: string;
  bytes: Uint8Array;
}

export interface MeshAsset {
  label?: number;
  path: string;
  vertices: number;
  indices: number;
  bytes: Uint8Array;
}

export interface VolumeBundle {
  sha256: string;
  gridId: string;
  shapeZyx: Zyx;
  affine: Affine4x4;
  levels: { path: string; shapeZyx: Zyx; scaleZyx: Zyx }[];
  zarrFiles: ZarrFile[];
  meshes: MeshAsset[];
  stubBytes: Uint8Array;
}

export interface SurfaceBundle {
  sha256: string;
  mesh: MeshAsset;
  stubBytes: Uint8Array;
}

export interface DemoKneeData {
  scan: VolumeBundle;
  boneLabels: VolumeBundle;
  tibiaGrid: VolumeBundle;
  removalMask: VolumeBundle;
  masks: Record<
    | "roi-iioc"
    | "roi-iioc-trabecular"
    | "roi-metaphyseal"
    | "roi-subchondral-plate-medial"
    | "roi-subchondral-plate-lateral"
    | "roi-cortex-100um"
    | "roi-cortex-1000um"
    | "cortex",
    VolumeBundle
  >;
  surfaces: Record<
    | "articular-surface"
    | "growth-plate-proximal-face"
    | "growth-plate-distal-face"
    | "under-plate-boundary",
    SurfaceBundle
  >;
  rulers: Record<
    | "dfl-ruler"
    | "dfw-ruler"
    | "iioc-height-ruler"
    | "iioc-medial-ruler"
    | "iioc-lateral-ruler"
    | "tibial-width-ruler",
    [[number, number, number], [number, number, number]]
  >;
  metrics: Record<string, { number: number; unit: string }>;
}

const VOXEL_MM = 0.021;
const SCAN_SHAPE: Zyx = [96, 80, 80];
const TIBIA_SHAPE: Zyx = [64, 64, 64];
const CHUNK = 64;

const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function toWorld(affine: Affine4x4, [z, y, x]: Zyx): [number, number, number] {
  return [
    affine[0][0] * x + affine[0][1] * y + affine[0][2] * z + affine[0][3],
    affine[1][0] * x + affine[1][1] * y + affine[1][2] * z + affine[1][3],
    affine[2][0] * x + affine[2][1] * y + affine[2][2] * z + affine[2][3],
  ];
}

function makeStubNpy(tag: string, shape: readonly number[]): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ demo: tag, shape }));
}

function hashGrid(tag: string, shape: Zyx, affine: Affine4x4): string {
  return createHash("sha256")
    .update(JSON.stringify({ tag, shape, affine }))
    .digest("hex")
    .slice(0, 16);
}

/** Smooth deterministic hash noise in [0, 1] for realistic trabecular bone texture. */
function trabecularNoise(z: number, y: number, x: number): number {
  const v =
    Math.sin(x * 0.68 + y * 0.37 + z * 0.29) +
    Math.sin(y * 0.74 - x * 0.31 + z * 0.52) +
    Math.cos(z * 0.79 + x * 0.27 - y * 0.41);
  return (v + 3) / 6;
}

function ellipsoidDist(
  z: number,
  y: number,
  x: number,
  cz: number,
  cy: number,
  cx: number,
  rz: number,
  ry: number,
  rx: number,
): number {
  return ((z - cz) / rz) ** 2 + ((y - cy) / ry) ** 2 + ((x - cx) / rx) ** 2;
}

function downsampleImage(src: Int16Array, [nz, ny, nx]: Zyx): { data: Int16Array; shape: Zyx } {
  const hz = Math.ceil(nz / 2);
  const hy = Math.ceil(ny / 2);
  const hx = Math.ceil(nx / 2);
  const out = new Int16Array(hz * hy * hx);
  for (let z = 0; z < hz; z++) {
    for (let y = 0; y < hy; y++) {
      for (let x = 0; x < hx; x++) {
        let sum = 0;
        let count = 0;
        for (let dz = 0; dz < 2; dz++) {
          const sz = Math.min(nz - 1, z * 2 + dz);
          for (let dy = 0; dy < 2; dy++) {
            const sy = Math.min(ny - 1, y * 2 + dy);
            for (let dx = 0; dx < 2; dx++) {
              const sx = Math.min(nx - 1, x * 2 + dx);
              sum += src[(sz * ny + sy) * nx + sx] ?? 0;
              count++;
            }
          }
        }
        out[(z * hy + y) * hx + x] = Math.round(sum / count);
      }
    }
  }
  return { data: out, shape: [hz, hy, hx] };
}

function downsampleLabels(src: Uint8Array, [nz, ny, nx]: Zyx): { data: Uint8Array; shape: Zyx } {
  const hz = Math.ceil(nz / 2);
  const hy = Math.ceil(ny / 2);
  const hx = Math.ceil(nx / 2);
  const out = new Uint8Array(hz * hy * hx);
  const vals = new Uint8Array(8);
  for (let z = 0; z < hz; z++) {
    for (let y = 0; y < hy; y++) {
      for (let x = 0; x < hx; x++) {
        let k = 0;
        for (let dz = 0; dz < 2; dz++) {
          const sz = Math.min(nz - 1, z * 2 + dz);
          for (let dy = 0; dy < 2; dy++) {
            const sy = Math.min(ny - 1, y * 2 + dy);
            for (let dx = 0; dx < 2; dx++) {
              const sx = Math.min(nx - 1, x * 2 + dx);
              vals[k++] = src[(sz * ny + sy) * nx + sx] ?? 0;
            }
          }
        }
        let best = 0;
        let bestScore = -1;
        for (let i = 0; i < 8; i++) {
          const v = vals[i] ?? 0;
          let hits = 0;
          for (let j = 0; j < 8; j++) if (vals[j] === v) hits++;
          const score = hits * 2 + (v !== 0 ? 1 : 0);
          if (score > bestScore) {
            bestScore = score;
            best = v;
          }
        }
        out[(z * hy + y) * hx + x] = best;
      }
    }
  }
  return { data: out, shape: [hz, hy, hx] };
}

/** Encodes a 3D typed array as an uncompressed OME-Zarr 0.4 pyramid (levels 0 and 1). */
function encodeZarrV2(
  level0: Int16Array | Uint8Array,
  shape0: Zyx,
  kind: "image" | "labels" | "mask",
  fillValue: number,
): { levels: VolumeBundle["levels"]; zarrFiles: ZarrFile[] } {
  const isInt16 = level0 instanceof Int16Array;
  const dtype = isInt16 ? "<i2" : "|u1";
  const bpe = isInt16 ? 2 : 1;
  const level1 = isInt16 ? downsampleImage(level0, shape0) : downsampleLabels(level0, shape0);

  const entries: { data: Int16Array | Uint8Array; shape: Zyx; scale: Zyx }[] = [
    { data: level0, shape: shape0, scale: [1, 1, 1] },
    { data: level1.data, shape: level1.shape, scale: [2, 2, 2] },
  ];

  const enc = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj));
  const files: ZarrFile[] = [
    { path: "image.zarr/.zgroup", bytes: enc({ zarr_format: 2 }) },
    {
      path: "image.zarr/.zattrs",
      bytes: enc({
        multiscales: [
          {
            version: "0.4",
            name: kind,
            axes: [
              { name: "z", type: "space" },
              { name: "y", type: "space" },
              { name: "x", type: "space" },
            ],
            datasets: entries.map((e, k) => ({
              path: String(k),
              coordinateTransformations: [
                { type: "scale", scale: [...e.scale] },
                { type: "translation", translation: e.scale.map((s) => (s - 1) / 2) },
              ],
            })),
          },
        ],
      }),
    },
  ];

  const levels: VolumeBundle["levels"] = [];
  for (let k = 0; k < entries.length; k++) {
    const entry = entries[k];
    if (!entry) continue;
    const { data, shape, scale } = entry;
    const [nz, ny, nx] = shape;
    const chunks: Zyx =
      k === 1 ? [nz, ny, nx] : [Math.min(CHUNK, nz), Math.min(CHUNK, ny), Math.min(CHUNK, nx)];
    const [cz, cy, cx] = chunks;
    files.push({
      path: `image.zarr/${k}/.zarray`,
      bytes: enc({
        chunks: [...chunks],
        compressor: null,
        dimension_separator: "/",
        dtype,
        fill_value: fillValue,
        filters: null,
        order: "C",
        shape: [...shape],
        zarr_format: 2,
      }),
    });
    const gz = Math.ceil(nz / cz);
    const gy = Math.ceil(ny / cy);
    const gx = Math.ceil(nx / cx);
    for (let kz = 0; kz < gz; kz++) {
      for (let ky = 0; ky < gy; ky++) {
        for (let kx = 0; kx < gx; kx++) {
          const raw = new Uint8Array(cz * cy * cx * bpe);
          const view = isInt16 ? new Int16Array(raw.buffer) : raw;
          if (fillValue !== 0) view.fill(fillValue);
          const z0 = kz * cz;
          const y0 = ky * cy;
          const x0 = kx * cx;
          const zLim = Math.min(cz, nz - z0);
          const yLim = Math.min(cy, ny - y0);
          const xLim = Math.min(cx, nx - x0);
          for (let lz = 0; lz < zLim; lz++) {
            for (let ly = 0; ly < yLim; ly++) {
              const srcOff = ((z0 + lz) * ny + (y0 + ly)) * nx + x0;
              const dstOff = (lz * cy + ly) * cx;
              for (let lx = 0; lx < xLim; lx++) {
                view[dstOff + lx] = data[srcOff + lx] ?? 0;
              }
            }
          }
          files.push({ path: `image.zarr/${k}/${kz}/${ky}/${kx}`, bytes: raw });
        }
      }
    }
    levels.push({ path: `image.zarr/${k}`, shapeZyx: shape, scaleZyx: scale });
  }
  return { levels, zarrFiles: files };
}

/**
 * Extracts a smooth closed surface mesh from a binary mask using exposed voxel faces and two
 * passes of Laplacian smoothing. Vertex positions are full-resolution (x, y, z) source voxels.
 */
function extractMaskMesh(
  labels: Uint8Array,
  [nz, ny, nx]: Zyx,
  targetValue: number,
  path: string,
  label?: number,
): MeshAsset {
  const vxStride = nx + 1;
  const vyStride = (ny + 1) * vxStride;
  const vertIndex = new Int32Array((nz + 1) * vyStride).fill(-1);
  const coords: number[] = [];
  const tris: number[] = [];

  const at = (z: number, y: number, x: number) =>
    z >= 0 && z < nz && y >= 0 && y < ny && x >= 0 && x < nx
      ? labels[(z * ny + y) * nx + x] === targetValue
      : false;

  const vtx = (x: number, y: number, z: number): number => {
    const key = z * vyStride + y * vxStride + x;
    let id = vertIndex[key] ?? -1;
    if (id === -1) {
      id = coords.length / 3;
      vertIndex[key] = id;
      coords.push(x - 0.5, y - 0.5, z - 0.5);
    }
    return id;
  };

  const quad = (a: number, b: number, c: number, d: number) => {
    tris.push(a, b, c, a, c, d);
  };

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        if (!at(z, y, x)) continue;
        if (!at(z, y, x - 1))
          quad(vtx(x, y, z), vtx(x, y, z + 1), vtx(x, y + 1, z + 1), vtx(x, y + 1, z));
        if (!at(z, y, x + 1))
          quad(
            vtx(x + 1, y, z),
            vtx(x + 1, y + 1, z),
            vtx(x + 1, y + 1, z + 1),
            vtx(x + 1, y, z + 1),
          );
        if (!at(z, y - 1, x))
          quad(vtx(x, y, z), vtx(x + 1, y, z), vtx(x + 1, y, z + 1), vtx(x, y, z + 1));
        if (!at(z, y + 1, x))
          quad(
            vtx(x, y + 1, z),
            vtx(x, y + 1, z + 1),
            vtx(x + 1, y + 1, z + 1),
            vtx(x + 1, y + 1, z),
          );
        if (!at(z - 1, y, x))
          quad(vtx(x, y, z), vtx(x, y + 1, z), vtx(x + 1, y + 1, z), vtx(x + 1, y, z));
        if (!at(z + 1, y, x))
          quad(
            vtx(x, y, z + 1),
            vtx(x + 1, y, z + 1),
            vtx(x + 1, y + 1, z + 1),
            vtx(x, y + 1, z + 1),
          );
      }
    }
  }

  const nVerts = coords.length / 3;
  // Two gentle Laplacian smoothing passes round voxel corners while staying inside ~0.5 voxels.
  const neighbors: number[][] = Array.from({ length: nVerts }, () => []);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] ?? 0;
    const b = tris[i + 1] ?? 0;
    const c = tris[i + 2] ?? 0;
    neighbors[a]?.push(b, c);
    neighbors[b]?.push(a, c);
    neighbors[c]?.push(a, b);
  }
  let cur = new Float32Array(coords);
  let next = new Float32Array(coords.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < nVerts; i++) {
      const nb = neighbors[i] ?? [];
      if (nb.length === 0) continue;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const j of nb) {
        sx += cur[j * 3] ?? 0;
        sy += cur[j * 3 + 1] ?? 0;
        sz += cur[j * 3 + 2] ?? 0;
      }
      const inv = 1 / nb.length;
      const w = pass === 0 ? 0.45 : -0.35; // Taubin-like shrink-resist smoothing
      const cx = cur[i * 3] ?? 0;
      const cy = cur[i * 3 + 1] ?? 0;
      const cz = cur[i * 3 + 2] ?? 0;
      next[i * 3] = cx + w * (sx * inv - cx);
      next[i * 3 + 1] = cy + w * (sy * inv - cy);
      next[i * 3 + 2] = cz + w * (sz * inv - cz);
    }
    [cur, next] = [next, cur];
  }

  const idxArr = new Uint32Array(tris);
  const bytes = new Uint8Array(cur.byteLength + idxArr.byteLength);
  bytes.set(new Uint8Array(cur.buffer), 0);
  bytes.set(new Uint8Array(idxArr.buffer), cur.byteLength);
  return {
    ...(label !== undefined && { label }),
    path,
    vertices: nVerts,
    indices: idxArr.length,
    bytes,
  };
}

/** Triangulates a 2D height field `heights[y * nx + x]` along Z into `mesh.bin`. */
function extractSurfaceMesh(heights: Float32Array, ny: number, nx: number): MeshAsset {
  const ids = new Int32Array(ny * nx).fill(-1);
  const coords: number[] = [];
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const h = heights[y * nx + x] ?? Number.NaN;
      if (!Number.isFinite(h)) continue;
      ids[y * nx + x] = coords.length / 3;
      coords.push(x, y, h);
    }
  }
  const tris: number[] = [];
  for (let y = 0; y < ny - 1; y++) {
    for (let x = 0; x < nx - 1; x++) {
      const a = ids[y * nx + x] ?? -1;
      const b = ids[(y + 1) * nx + x] ?? -1;
      const c = ids[(y + 1) * nx + (x + 1)] ?? -1;
      const d = ids[y * nx + (x + 1)] ?? -1;
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
        tris.push(a, b, c, a, c, d);
      }
    }
  }
  const vertArr = new Float32Array(coords);
  const idxArr = new Uint32Array(tris);
  const bytes = new Uint8Array(vertArr.byteLength + idxArr.byteLength);
  bytes.set(new Uint8Array(vertArr.buffer), 0);
  bytes.set(new Uint8Array(idxArr.buffer), vertArr.byteLength);
  return { path: "mesh.bin", vertices: vertArr.length / 3, indices: idxArr.length, bytes };
}

function buildVolumeBundle(
  tag: string,
  data: Int16Array | Uint8Array,
  shape: Zyx,
  affine: Affine4x4,
  kind: "image" | "labels" | "mask",
  fillValue: number,
  meshes: MeshAsset[],
): VolumeBundle {
  const stubBytes = makeStubNpy(tag, shape);
  const sha256 = sha256Hex(stubBytes);
  const { levels, zarrFiles } = encodeZarrV2(data, shape, kind, fillValue);
  return {
    sha256,
    gridId: hashGrid(tag, shape, affine),
    shapeZyx: shape,
    affine,
    levels,
    zarrFiles,
    meshes,
    stubBytes,
  };
}

/** Builds a complete synthetic mouse-knee anatomy, tibia grid, ROIs, surfaces, and metrics. */
export function buildDemoKnee(variant: DemoVariant): DemoKneeData {
  const [sz, sy, sx] = SCAN_SHAPE;
  const scanHu = new Int16Array(sz * sy * sx).fill(-1000);
  const labels = new Uint8Array(sz * sy * sx);
  const removalMask = new Uint8Array(sz * sy * sx);

  // Variant geometry tweaks so Control, OA Vehicle, and Treated visibly & numerically differ.
  const oaBoost = variant === "oa" ? 1 : variant === "treated" ? 0.45 : 0;
  const osteophyteScale = 1 + oaBoost * 0.65;

  for (let z = 0; z < sz; z++) {
    for (let y = 0; y < sy; y++) {
      for (let x = 0; x < sx; x++) {
        const idx = (z * sy + y) * sx + x;
        const dx = x - 40;
        const dy = y - 40;
        const r = Math.hypot(dx, dy);

        // Soft tissue cylinder surrounding the knee joint (0 to 250 HU), air outside (-1000 HU).
        if (r < 32 && z >= 2 && z < sz - 2) {
          scanHu[idx] = 120 + Math.round(60 * trabecularNoise(z, y, x));
        }
        // Small corner holder speck on the edge (set to air in scan, recorded in removal-mask).
        if (z < 12 && x < 10 && y < 10) {
          removalMask[idx] = 1;
        }

        // 1) Femur: shaft (z 64..90) + medial/lateral condyles (z 50..66) with intercondylar notch.
        const inFemurShaft =
          z >= 63 && z <= 90 && ellipsoidDist(z, y, x, 77, 41, 40, 22, 13, 14) <= 1;
        const inMedCondyle =
          z >= 49 && z <= 67 && ellipsoidDist(z, y, x, 58, 42, 28, 9.5, 11.5, 9.5) <= 1;
        const inLatCondyle =
          z >= 49 && z <= 67 && ellipsoidDist(z, y, x, 58, 42, 52, 9.5, 11.5, 9.5) <= 1;
        // Intercondylar notch carved between condyles on posterior-distal side.
        const inNotch = z >= 49 && z <= 58 && Math.abs(x - 40) < 5.2 && y > 37;
        const inFemur = (inFemurShaft || inMedCondyle || inLatCondyle) && !inNotch;

        if (inFemur) {
          labels[idx] = 1;
          const shell =
            ellipsoidDist(z, y, x, 58, 42, x < 40 ? 28 : 52, 9.5, 11.5, 9.5) > 0.62 ||
            (z > 64 && r > 9.5);
          const trab = trabecularNoise(z, y, x);
          scanHu[idx] = shell
            ? 5100 + Math.round(700 * trab)
            : trab > 0.44 - oaBoost * 0.08
              ? 2600 + Math.round(1100 * trab)
              : 320;
          continue;
        }

        // 2) Tibia: plateau (z 35..46) + curved growth plate cartilage (z ~31..34) + metaphysis/shaft (z 6..31).
        const plateauRx = 20;
        const plateauRy = 15;
        const shaftR = z < 28 ? 11 + ((z - 6) / 22) * 5 : 16 + ((z - 28) / 18) * 3;
        const inTibiaPlateau =
          z >= 29 && z <= 46 && ellipsoidDist(z, y, x, 37, 40, 40, 10.5, plateauRy, plateauRx) <= 1;
        const inTibiaShaft =
          z >= 6 && z <= 32 && (dx / shaftR) ** 2 + (dy / (shaftR * 0.85)) ** 2 <= 1;
        const inTibia = inTibiaPlateau || inTibiaShaft;

        if (inTibia) {
          labels[idx] = 2;
          // Curved growth plate band centered near z = 32.5 (dips slightly in the middle).
          const gpZ = 32.5 - 1.4 * Math.exp(-(dx * dx + dy * dy) / 220);
          const inGrowthPlate = Math.abs(z - gpZ) < 1.35;
          if (inGrowthPlate) {
            scanHu[idx] = 240 + Math.round(120 * trabecularNoise(z, y, x));
          } else {
            const normD =
              z >= 33
                ? ellipsoidDist(z, y, x, 37, 40, 40, 10.5, plateauRy, plateauRx)
                : (dx / shaftR) ** 2 + (dy / (shaftR * 0.85)) ** 2;
            const trab = trabecularNoise(z, y, x);
            const isCortex = normD > 0.68 || z >= 44;
            const densityBias = variant === "oa" ? 0.52 : variant === "treated" ? 0.46 : 0.42;
            scanHu[idx] = isCortex
              ? 5200 + Math.round(900 * trab)
              : trab > densityBias
                ? 2500 + Math.round(1200 * trab)
                : 280;
          }
          continue;
        }

        // 3) Patella (anterior kneecap).
        if (ellipsoidDist(z, y, x, 58, 19, 40, 7.5, 4.2, 6.2) <= 1) {
          labels[idx] = 3;
          scanHu[idx] = 4400 + Math.round(800 * trabecularNoise(z, y, x));
          continue;
        }

        // 4) Fibula (lateral slender bone beside tibia).
        if (z >= 6 && z <= 38 && ellipsoidDist(z, y, x, 22, 46, 61, 18, 3.6, 3.6) <= 1) {
          labels[idx] = 4;
          scanHu[idx] = 4900 + Math.round(600 * trabecularNoise(z, y, x));
          continue;
        }

        // 5) Medial meniscus / osteophyte (grows larger in OA).
        if (
          ellipsoidDist(
            z,
            y,
            x,
            48,
            39,
            23 - oaBoost * 1.8,
            2.6 * osteophyteScale,
            6.2 * osteophyteScale,
            4.2 * osteophyteScale,
          ) <= 1
        ) {
          labels[idx] = 5;
          scanHu[idx] = 3100 + Math.round(900 * trabecularNoise(z, y, x));
          continue;
        }

        // 6) Lateral meniscus / osteophyte.
        if (ellipsoidDist(z, y, x, 48, 40, 56, 2.3, 5.2, 3.6) <= 1) {
          labels[idx] = 6;
          scanHu[idx] = 2900 + Math.round(800 * trabecularNoise(z, y, x));
        }
      }
    }
  }

  // Posed scan affine (world origin at center of knee so `posed()` is true).
  const scanAffine: Affine4x4 = [
    [VOXEL_MM, 0, 0, -40 * VOXEL_MM],
    [0, VOXEL_MM, 0, -40 * VOXEL_MM],
    [0, 0, VOXEL_MM, -48 * VOXEL_MM],
    [0, 0, 0, 1],
  ];

  // Build tibia-grid [64, 64, 64] centered on the proximal tibia (scan z=4..67, y=8..71, x=8..71)
  // with a small 3° Y-rotation so `posed(tibiaGrid)` is true and scan 3D bone meshes overlay in 3D.
  const [tz, ty, tx] = TIBIA_SHAPE;
  const tibiaHu = new Int16Array(tz * ty * tx);
  const roiIioc = new Uint8Array(tz * ty * tx);
  const roiIiocTrab = new Uint8Array(tz * ty * tx);
  const roiMeta = new Uint8Array(tz * ty * tx);
  const roiSubMed = new Uint8Array(tz * ty * tx);
  const roiSubLat = new Uint8Array(tz * ty * tx);
  const roiCortex100 = new Uint8Array(tz * ty * tx);
  const roiCortex1000 = new Uint8Array(tz * ty * tx);
  const cortex = new Uint8Array(tz * ty * tx);

  const artSurf = new Float32Array(ty * tx).fill(Number.NaN);
  const gpProx = new Float32Array(ty * tx).fill(Number.NaN);
  const gpDist = new Float32Array(ty * tx).fill(Number.NaN);
  const underPlate = new Float32Array(ty * tx).fill(Number.NaN);

  const zOff = 4;
  const yOff = 8;
  const xOff = 8;

  for (let z = 0; z < tz; z++) {
    for (let y = 0; y < ty; y++) {
      for (let x = 0; x < tx; x++) {
        const sIdx = ((z + zOff) * sy + (y + yOff)) * sx + (x + xOff);
        const tIdx = (z * ty + y) * tx + x;
        tibiaHu[tIdx] = scanHu[sIdx] ?? -1000;
        const lbl = labels[sIdx] ?? 0;
        if (lbl !== 2) continue;

        const dx = x + xOff - 40;
        const dy = y + yOff - 40;
        const gpZ = 32.5 - zOff - 1.4 * Math.exp(-(dx * dx + dy * dy) / 220);
        const artZ = 43.0 - zOff - 1.0 * Math.exp(-(dx * dx + dy * dy) / 400);
        const distZ = gpZ - 2.6;
        const underZ = artZ - 2.4;

        // Record height surfaces once per (y, x) column inside tibia plateau.
        const colIdx = y * tx + x;
        if ((dx / 18) ** 2 + (dy / 13.5) ** 2 <= 0.92) {
          if (Number.isNaN(gpProx[colIdx])) {
            gpProx[colIdx] = gpZ;
            gpDist[colIdx] = distZ;
            artSurf[colIdx] = artZ;
            underPlate[colIdx] = underZ;
          }
        }

        // ROI-1 (IIOC): proximal growth plate to articular surface.
        if (z >= gpZ && z <= artZ && (dx / 18) ** 2 + (dy / 13.5) ** 2 <= 0.92) {
          roiIioc[tIdx] = 1;
          if (z <= underZ && (dx / 15.5) ** 2 + (dy / 11.2) ** 2 <= 0.85) {
            roiIiocTrab[tIdx] = 1;
          }
        }
        // Subchondral bone plate slabs (medial x < 32, lateral x > 32).
        if (z >= underZ && z <= artZ) {
          if (dx >= -14 && dx <= -3 && Math.abs(dy) <= 6) roiSubMed[tIdx] = 1;
          if (dx >= 3 && dx <= 14 && Math.abs(dy) <= 6) roiSubLat[tIdx] = 1;
        }
        // ROI-3 (metaphyseal trabecular band below growth plate, clear of cortex).
        if (z >= distZ - 11 && z <= distZ - 2.5 && (dx / 9.5) ** 2 + (dy / 8) ** 2 <= 1) {
          roiMeta[tIdx] = 1;
        }
        // Cortex below growth plate and 100 / 1000 um slabs.
        const shaftR = z + zOff < 28 ? 11 + ((z + zOff - 6) / 22) * 5 : 16;
        const normR = (dx / shaftR) ** 2 + (dy / (shaftR * 0.85)) ** 2;
        if (z <= distZ && z >= 6 && normR > 0.65) {
          cortex[tIdx] = 1;
          if (z >= distZ - 6 && z <= distZ - 3) roiCortex100[tIdx] = 1;
          if (z >= 10 && z <= 13) roiCortex1000[tIdx] = 1;
        }
      }
    }
  }

  const theta = (3 * Math.PI) / 180;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const tibiaAffine: Affine4x4 = [
    [VOXEL_MM * cosT, 0, VOXEL_MM * sinT, (xOff - 40) * VOXEL_MM],
    [0, VOXEL_MM, 0, (yOff - 40) * VOXEL_MM],
    [-VOXEL_MM * sinT, 0, VOXEL_MM * cosT, (zOff - 48) * VOXEL_MM],
    [0, 0, 0, 1],
  ];

  // Extract 3D meshes for all 6 bone labels, all ROI masks, and all 4 height surfaces.
  const boneMeshes: MeshAsset[] = [1, 2, 3, 4, 5, 6].map((lbl) =>
    extractMaskMesh(labels, SCAN_SHAPE, lbl, `mesh-${lbl}.bin`, lbl),
  );

  const scan = buildVolumeBundle("scan", scanHu, SCAN_SHAPE, scanAffine, "image", -1000, []);
  const boneLabels = buildVolumeBundle(
    "bone-labels",
    labels,
    SCAN_SHAPE,
    scanAffine,
    "labels",
    0,
    boneMeshes,
  );
  const tibiaGrid = buildVolumeBundle(
    "tibia-grid",
    tibiaHu,
    TIBIA_SHAPE,
    tibiaAffine,
    "image",
    -1000,
    [],
  );
  const removalBundle = buildVolumeBundle(
    "removal-mask",
    removalMask,
    SCAN_SHAPE,
    scanAffine,
    "mask",
    0,
    [extractMaskMesh(removalMask, SCAN_SHAPE, 1, "mesh.bin")],
  );

  const maskEntry = (id: string, arr: Uint8Array) =>
    buildVolumeBundle(id, arr, TIBIA_SHAPE, tibiaAffine, "mask", 0, [
      extractMaskMesh(arr, TIBIA_SHAPE, 1, "mesh.bin"),
    ]);

  const surfaceEntry = (id: string, heights: Float32Array): SurfaceBundle => {
    const stubBytes = makeStubNpy(id, [ty, tx]);
    return {
      sha256: sha256Hex(stubBytes),
      mesh: extractSurfaceMesh(heights, ty, tx),
      stubBytes,
    };
  };

  // World-mm ruler endpoints anchored directly onto the synthetic anatomy.
  const rulers: DemoKneeData["rulers"] = {
    "dfl-ruler": [toWorld(scanAffine, [64, 38, 40]), toWorld(scanAffine, [50, 42, 40])],
    "dfw-ruler": [toWorld(scanAffine, [57, 42, 19]), toWorld(scanAffine, [57, 42, 61])],
    "iioc-height-ruler": [toWorld(tibiaAffine, [28, 32, 32]), toWorld(tibiaAffine, [39, 32, 32])],
    "iioc-medial-ruler": [toWorld(tibiaAffine, [28, 32, 23]), toWorld(tibiaAffine, [39, 32, 23])],
    "iioc-lateral-ruler": [toWorld(tibiaAffine, [28, 32, 41]), toWorld(tibiaAffine, [39, 32, 41])],
    "tibial-width-ruler": [toWorld(tibiaAffine, [29, 32, 16]), toWorld(tibiaAffine, [29, 32, 48])],
  };

  // Realistic mouse knee OA cohort measurements per group.
  const metricsByVariant: Record<DemoVariant, DemoKneeData["metrics"]> = {
    control: {
      "patella-volume": { number: 1.42, unit: "mm3" },
      "lateral-meniscus-osteophyte-volume": { number: 0.48, unit: "mm3" },
      "medial-meniscus-osteophyte-volume": { number: 0.56, unit: "mm3" },
      "bone-threshold": { number: 2500, unit: "[hnsf'U]" },
      "tv-tibial-iioc": { number: 1.68, unit: "mm3" },
      "bv-tibial-iioc": { number: 0.89, unit: "mm3" },
      "bv-tv-tibial-iioc": { number: 52.9, unit: "%" },
      "iioc-height": { number: 0.34, unit: "mm" },
      "iioc-height-medial-compartment": { number: 0.36, unit: "mm" },
      "iioc-height-lateral-compartment": { number: 0.32, unit: "mm" },
      "tibial-width-at-the-growth-plate": { number: 2.38, unit: "mm" },
      "subchondral-bone-plate-thickness-medial": { number: 0.118, unit: "mm" },
      "subchondral-bone-plate-thickness-lateral": { number: 0.105, unit: "mm" },
      "tv-iioc-trab": { number: 1.04, unit: "mm3" },
      "bv-iioc-trab": { number: 0.44, unit: "mm3" },
      "bv-tv-iioc-trab": { number: 42.3, unit: "%" },
      "metaphyseal-tv": { number: 1.32, unit: "mm3" },
      "metaphyseal-bv": { number: 0.31, unit: "mm3" },
      "metaphyseal-bv-tv": { number: 23.5, unit: "%" },
      "metaphyseal-tb-n": { number: 4.18, unit: "1/mm" },
      "metaphyseal-tb-th": { number: 0.056, unit: "mm" },
      "metaphyseal-tb-sp": { number: 0.183, unit: "mm" },
      "metaphyseal-tb-nd": { number: 64.2, unit: "1/mm3" },
      "metaphyseal-tb-tm": { number: 19.4, unit: "1/mm3" },
      "cortical-thickness-100-um-below-the-growth-plate": { number: 0.162, unit: "mm" },
      "cortical-thickness-1000-um-below-the-growth-plate": { number: 0.214, unit: "mm" },
      "distal-femoral-length-dfl": { number: 2.09, unit: "mm" },
      "distal-femoral-width-dfw": { number: 3.12, unit: "mm" },
      "width-length-ratio": { number: 1.49, unit: "1" },
    },
    oa: {
      "patella-volume": { number: 1.54, unit: "mm3" },
      "lateral-meniscus-osteophyte-volume": { number: 0.62, unit: "mm3" },
      "medial-meniscus-osteophyte-volume": { number: 1.48, unit: "mm3" },
      "bone-threshold": { number: 2480, unit: "[hnsf'U]" },
      "tv-tibial-iioc": { number: 1.94, unit: "mm3" },
      "bv-tibial-iioc": { number: 1.32, unit: "mm3" },
      "bv-tv-tibial-iioc": { number: 68.1, unit: "%" },
      "iioc-height": { number: 0.44, unit: "mm" },
      "iioc-height-medial-compartment": { number: 0.49, unit: "mm" },
      "iioc-height-lateral-compartment": { number: 0.39, unit: "mm" },
      "tibial-width-at-the-growth-plate": { number: 2.52, unit: "mm" },
      "subchondral-bone-plate-thickness-medial": { number: 0.172, unit: "mm" },
      "subchondral-bone-plate-thickness-lateral": { number: 0.129, unit: "mm" },
      "tv-iioc-trab": { number: 1.12, unit: "mm3" },
      "bv-iioc-trab": { number: 0.61, unit: "mm3" },
      "bv-tv-iioc-trab": { number: 54.5, unit: "%" },
      "metaphyseal-tv": { number: 1.29, unit: "mm3" },
      "metaphyseal-bv": { number: 0.21, unit: "mm3" },
      "metaphyseal-bv-tv": { number: 16.3, unit: "%" },
      "metaphyseal-tb-n": { number: 3.12, unit: "1/mm" },
      "metaphyseal-tb-th": { number: 0.052, unit: "mm" },
      "metaphyseal-tb-sp": { number: 0.268, unit: "mm" },
      "metaphyseal-tb-nd": { number: 41.8, unit: "1/mm3" },
      "metaphyseal-tb-tm": { number: 29.7, unit: "1/mm3" },
      "cortical-thickness-100-um-below-the-growth-plate": { number: 0.141, unit: "mm" },
      "cortical-thickness-1000-um-below-the-growth-plate": { number: 0.181, unit: "mm" },
      "distal-femoral-length-dfl": { number: 1.94, unit: "mm" },
      "distal-femoral-width-dfw": { number: 3.28, unit: "mm" },
      "width-length-ratio": { number: 1.69, unit: "1" },
    },
    treated: {
      "patella-volume": { number: 1.46, unit: "mm3" },
      "lateral-meniscus-osteophyte-volume": { number: 0.53, unit: "mm3" },
      "medial-meniscus-osteophyte-volume": { number: 0.79, unit: "mm3" },
      "bone-threshold": { number: 2510, unit: "[hnsf'U]" },
      "tv-tibial-iioc": { number: 1.75, unit: "mm3" },
      "bv-tibial-iioc": { number: 0.99, unit: "mm3" },
      "bv-tv-tibial-iioc": { number: 56.6, unit: "%" },
      "iioc-height": { number: 0.37, unit: "mm" },
      "iioc-height-medial-compartment": { number: 0.39, unit: "mm" },
      "iioc-height-lateral-compartment": { number: 0.35, unit: "mm" },
      "tibial-width-at-the-growth-plate": { number: 2.41, unit: "mm" },
      "subchondral-bone-plate-thickness-medial": { number: 0.132, unit: "mm" },
      "subchondral-bone-plate-thickness-lateral": { number: 0.114, unit: "mm" },
      "tv-iioc-trab": { number: 1.07, unit: "mm3" },
      "bv-iioc-trab": { number: 0.48, unit: "mm3" },
      "bv-tv-iioc-trab": { number: 44.9, unit: "%" },
      "metaphyseal-tv": { number: 1.31, unit: "mm3" },
      "metaphyseal-bv": { number: 0.28, unit: "mm3" },
      "metaphyseal-bv-tv": { number: 21.4, unit: "%" },
      "metaphyseal-tb-n": { number: 3.88, unit: "1/mm" },
      "metaphyseal-tb-th": { number: 0.055, unit: "mm" },
      "metaphyseal-tb-sp": { number: 0.203, unit: "mm" },
      "metaphyseal-tb-nd": { number: 58.6, unit: "1/mm3" },
      "metaphyseal-tb-tm": { number: 22.1, unit: "1/mm3" },
      "cortical-thickness-100-um-below-the-growth-plate": { number: 0.156, unit: "mm" },
      "cortical-thickness-1000-um-below-the-growth-plate": { number: 0.203, unit: "mm" },
      "distal-femoral-length-dfl": { number: 2.05, unit: "mm" },
      "distal-femoral-width-dfw": { number: 3.16, unit: "mm" },
      "width-length-ratio": { number: 1.54, unit: "1" },
    },
  };

  return {
    scan,
    boneLabels,
    tibiaGrid,
    removalMask: removalBundle,
    masks: {
      "roi-iioc": maskEntry("roi-iioc", roiIioc),
      "roi-iioc-trabecular": maskEntry("roi-iioc-trabecular", roiIiocTrab),
      "roi-metaphyseal": maskEntry("roi-metaphyseal", roiMeta),
      "roi-subchondral-plate-medial": maskEntry("roi-subchondral-plate-medial", roiSubMed),
      "roi-subchondral-plate-lateral": maskEntry("roi-subchondral-plate-lateral", roiSubLat),
      "roi-cortex-100um": maskEntry("roi-cortex-100um", roiCortex100),
      "roi-cortex-1000um": maskEntry("roi-cortex-1000um", roiCortex1000),
      cortex: maskEntry("cortex", cortex),
    },
    surfaces: {
      "articular-surface": surfaceEntry("articular-surface", artSurf),
      "growth-plate-proximal-face": surfaceEntry("growth-plate-proximal-face", gpProx),
      "growth-plate-distal-face": surfaceEntry("growth-plate-distal-face", gpDist),
      "under-plate-boundary": surfaceEntry("under-plate-boundary", underPlate),
    },
    rulers,
    metrics: metricsByVariant[variant],
  };
}
