import { GIETHOORN_HOUSES, GIETHOORN_LOOP_WAYPOINTS } from './giethoornMapData';

export interface LoopSample {
  /** Wrapped arc length in [0, LOOP_LENGTH) */
  s: number;
  /** World X coordinate (meters) */
  x: number;
  /** World Z coordinate (meters) */
  z: number;
  /** Unit forward tangent X */
  tx: number;
  /** Unit forward tangent Z */
  tz: number;
  /** Unit right-hand normal X (positive player.x direction) */
  nx: number;
  /** Unit right-hand normal Z */
  nz: number;
  /** Three.js Y-axis yaw for a mesh whose local forward is -Z */
  yaw: number;
}

const TABLE_SAMPLES = 720;

interface TableEntry {
  s: number;
  x: number;
  z: number;
}

function evalClosedCatmullRom(
  pts: ReadonlyArray<readonly [number, number]>,
  tNorm: number,
): [number, number] {
  const n = pts.length;
  const wrapped = ((tNorm % 1) + 1) % 1;
  const u = wrapped * n;
  const i1 = Math.floor(u) % n;
  const f = u - Math.floor(u);
  const p0 = pts[(i1 - 1 + n) % n];
  const p1 = pts[i1];
  const p2 = pts[(i1 + 1) % n];
  const p3 = pts[(i1 + 2) % n];

  const f2 = f * f;
  const f3 = f2 * f;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * f +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3);
  const z =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * f +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3);
  return [x, z];
}

// Build cumulative arc-length table once at module load
const arcTable: TableEntry[] = [];
let accumLen = 0;
let prevPt = evalClosedCatmullRom(GIETHOORN_LOOP_WAYPOINTS, 0);
arcTable.push({ s: 0, x: prevPt[0], z: prevPt[1] });

for (let i = 1; i <= TABLE_SAMPLES; i++) {
  const pt = evalClosedCatmullRom(GIETHOORN_LOOP_WAYPOINTS, i / TABLE_SAMPLES);
  accumLen += Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
  arcTable.push({ s: accumLen, x: pt[0], z: pt[1] });
  prevPt = pt;
}

/** Total circumference of the closed Giethoorn skating circuit in meters */
export const LOOP_LENGTH = accumLen;

/** Wrap any arc-length distance cleanly into [0, LOOP_LENGTH) */
export function wrapLoopS(s: number): number {
  const m = s % LOOP_LENGTH;
  return m < 0 ? m + LOOP_LENGTH : m;
}

/** Binary search arc-length table and interpolate smooth position, tangent, right normal, and yaw */
export function sampleLoop(s: number, out?: LoopSample): LoopSample {
  const target: LoopSample = out ?? {
    s: 0,
    x: 0,
    z: 0,
    tx: 0,
    tz: -1,
    nx: 1,
    nz: 0,
    yaw: 0,
  };

  const sw = wrapLoopS(s);
  let lo = 0;
  let hi = TABLE_SAMPLES;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (arcTable[mid].s <= sw) lo = mid;
    else hi = mid;
  }

  const a = arcTable[lo];
  const b = arcTable[hi];
  const segLen = Math.max(1e-6, b.s - a.s);
  const t = (sw - a.s) / segLen;

  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;

  // Smooth central-difference tangent across a 2-step window so turns feel silky for camera & bridges
  const prevIdx = (lo - 2 + TABLE_SAMPLES) % TABLE_SAMPLES;
  const nextIdx = (hi + 2) % TABLE_SAMPLES;
  const pPrev = arcTable[prevIdx];
  const pNext = arcTable[nextIdx];
  let dx = pNext.x - pPrev.x;
  let dz = pNext.z - pPrev.z;
  const mag = Math.hypot(dx, dz) || 1;
  dx /= mag;
  dz /= mag;

  // Right-hand normal on XZ plane (Y up): forward × up = (-tz, tx)
  const nx = -dz;
  const nz = dx;

  // Yaw for Three.js objects facing local -Z: (-sin(yaw), -cos(yaw)) = (tx, tz)
  const yaw = Math.atan2(-dx, -dz);

  target.s = sw;
  target.x = x;
  target.z = z;
  target.tx = dx;
  target.tz = dz;
  target.nx = nx;
  target.nz = nz;
  target.yaw = yaw;
  return target;
}

/** Convert curvilinear canal coordinates (s along loop, lateralX right of centerline) to 3D world XZ */
export function loopToWorld(
  s: number,
  lateralX: number,
  sampleOut?: LoopSample,
): { x: number; z: number; yaw: number; tx: number; tz: number; nx: number; nz: number } {
  const samp = sampleLoop(s, sampleOut);
  return {
    x: samp.x + samp.nx * lateralX,
    z: samp.z + samp.nz * lateralX,
    yaw: samp.yaw,
    tx: samp.tx,
    tz: samp.tz,
    nx: samp.nx,
    nz: samp.nz,
  };
}

/** Precomputed bounds & normalized [0..1] geometry for the Giethoorn route minimap */
const MAP_MIN_X = -105;
const MAP_MAX_X = 245;
const MAP_MIN_Z = -165;
const MAP_MAX_Z = 205;
const MAP_SPAN_X = MAP_MAX_X - MAP_MIN_X;
const MAP_SPAN_Z = MAP_MAX_Z - MAP_MIN_Z;

export function worldToMinimap(x: number, z: number): { mx: number; my: number } {
  return {
    mx: Math.max(0.02, Math.min(0.98, (x - MAP_MIN_X) / MAP_SPAN_X)),
    my: Math.max(0.02, Math.min(0.98, (z - MAP_MIN_Z) / MAP_SPAN_Z)),
  };
}

/** Normalized polyline points [0..1] for rendering the closed Giethoorn canal loop in the HUD minimap */
export const MINIMAP_LOOP_POINTS: ReadonlyArray<{ mx: number; my: number }> = (() => {
  const pts: Array<{ mx: number; my: number }> = [];
  const count = 96;
  const tmp = sampleLoop(0);
  for (let i = 0; i < count; i++) {
    sampleLoop((i / count) * LOOP_LENGTH, tmp);
    pts.push(worldToMinimap(tmp.x, tmp.z));
  }
  return pts;
})();

/** Normalized footprints of real Giethoorn houses visible inside the minimap bounds */
export const MINIMAP_HOUSES: ReadonlyArray<{ mx: number; my: number; r: number }> = GIETHOORN_HOUSES
  .filter((h) => h.x >= MAP_MIN_X && h.x <= MAP_MAX_X && h.z >= MAP_MIN_Z && h.z <= MAP_MAX_Z)
  .map((h) => {
    const { mx, my } = worldToMinimap(h.x, h.z);
    return {
      mx,
      my,
      r: Math.max(0.75, Math.min(1.65, (h.w + h.d) * 0.055)),
    };
  });
