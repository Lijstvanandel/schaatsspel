import {
  GIETHOORN_HOUSES,
  GIETHOORN_ISLANDS,
  GIETHOORN_LAKE_POLYGON,
  GIETHOORN_LOOP_WAYPOINTS,
  GIETHOORN_MAP_BOUNDS,
  GIETHOORN_TERRAIN_HEIGHTS,
  GIETHOORN_TERRAIN_RES,
  LoopWaypointData,
  RouteZone,
} from './giethoornMapData';

export interface LoopSample {
  /** Wrapped arc length in [0, LOOP_LENGTH) */
  s: number;
  /** World X coordinate (meters East) */
  x: number;
  /** World Z coordinate (meters South) */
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
  /** Dynamically varying navigable ice half-width at this station (meters) */
  halfWidth: number;
  /** Geographic route zone at this station */
  zone: RouteZone;
}

const TABLE_SAMPLES = 960;

interface TableEntry {
  s: number;
  x: number;
  z: number;
  halfWidth: number;
}

function evalClosedCatmullRom(
  pts: readonly LoopWaypointData[],
  tNorm: number,
): [number, number, number] {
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
  const cr = (v0: number, v1: number, v2: number, v3: number) =>
    0.5 *
    (2 * v1 +
      (-v0 + v2) * f +
      (2 * v0 - 5 * v1 + 4 * v2 - v3) * f2 +
      (-v0 + 3 * v1 - 3 * v2 + v3) * f3);

  const x = cr(p0.x, p1.x, p2.x, p3.x);
  const z = cr(p0.z, p1.z, p2.z, p3.z);
  const hw = Math.max(5.0, Math.min(20.5, cr(p0.halfWidth, p1.halfWidth, p2.halfWidth, p3.halfWidth)));
  return [x, z, hw];
}

// Build cumulative arc-length table once at module load
const arcTable: TableEntry[] = [];
let accumLen = 0;
let prevPt = evalClosedCatmullRom(GIETHOORN_LOOP_WAYPOINTS, 0);
arcTable.push({ s: 0, x: prevPt[0], z: prevPt[1], halfWidth: prevPt[2] });

for (let i = 1; i <= TABLE_SAMPLES; i++) {
  const pt = evalClosedCatmullRom(GIETHOORN_LOOP_WAYPOINTS, i / TABLE_SAMPLES);
  accumLen += Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
  arcTable.push({ s: accumLen, x: pt[0], z: pt[1], halfWidth: pt[2] });
  prevPt = pt;
}

/** Total circumference of the closed Giethoorn Dorpsgracht + Bovenwijde skating circuit (meters) */
export const LOOP_LENGTH = accumLen;

/** Classify geographic route zone from dynamically interpolated ice half-width */
export function classifyRouteZone(halfWidth: number): RouteZone {
  if (halfWidth >= 11.5) return 'lake';
  if (halfWidth <= 5.55) return 'village';
  return 'canal';
}

/** Wrap any arc-length distance cleanly into [0, LOOP_LENGTH) */
export function wrapLoopS(s: number): number {
  const m = s % LOOP_LENGTH;
  return m < 0 ? m + LOOP_LENGTH : m;
}

/** Binary search arc-length table and interpolate smooth position, tangent, right normal, yaw, width & zone */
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
    halfWidth: 5.2,
    zone: 'village',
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
  const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;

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
  target.halfWidth = halfWidth;
  target.zone = classifyRouteZone(halfWidth);
  return target;
}

/** Navigable lateral skating limit (|x| <= limit) at arc-length s */
export function getSkateLimitAt(s: number, scratch?: LoopSample): number {
  const samp = sampleLoop(s, scratch);
  const margin = samp.halfWidth > 8.5 ? 1.35 : 0.9;
  return Math.max(4.0, samp.halfWidth - margin);
}

/** Convert curvilinear canal/lake coordinates (s along loop, lateralX right of centerline) to 3D world XZ */
export function loopToWorld(
  s: number,
  lateralX: number,
  sampleOut?: LoopSample,
): {
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  zone: RouteZone;
} {
  const samp = sampleLoop(s, sampleOut);
  return {
    x: samp.x + samp.nx * lateralX,
    z: samp.z + samp.nz * lateralX,
    yaw: samp.yaw,
    tx: samp.tx,
    tz: samp.tz,
    nx: samp.nx,
    nz: samp.nz,
    halfWidth: samp.halfWidth,
    zone: samp.zone,
  };
}

/**
 * Sample real LiDAR terrain height (meters relative to ice baseline) extracted from /giethoorn-1.dae.
 */
export function sampleTerrainElevation(x: number, z: number): number {
  const { minX, maxX, minZ, maxZ } = GIETHOORN_MAP_BOUNDS;
  const u = Math.max(0, Math.min(1, (x - minX) / (maxX - minX))) * (GIETHOORN_TERRAIN_RES - 1);
  const v = Math.max(0, Math.min(1, (z - minZ) / (maxZ - minZ))) * (GIETHOORN_TERRAIN_RES - 1);
  const ix0 = Math.floor(u);
  const iz0 = Math.floor(v);
  const ix1 = Math.min(GIETHOORN_TERRAIN_RES - 1, ix0 + 1);
  const iz1 = Math.min(GIETHOORN_TERRAIN_RES - 1, iz0 + 1);
  const fu = u - ix0;
  const fv = v - iz0;

  const h00 = GIETHOORN_TERRAIN_HEIGHTS[iz0 * GIETHOORN_TERRAIN_RES + ix0] * 0.05;
  const h10 = GIETHOORN_TERRAIN_HEIGHTS[iz0 * GIETHOORN_TERRAIN_RES + ix1] * 0.05;
  const h01 = GIETHOORN_TERRAIN_HEIGHTS[iz1 * GIETHOORN_TERRAIN_RES + ix0] * 0.05;
  const h11 = GIETHOORN_TERRAIN_HEIGHTS[iz1 * GIETHOORN_TERRAIN_RES + ix1] * 0.05;

  const top = h00 + (h10 - h00) * fu;
  const bot = h01 + (h11 - h01) * fu;
  return top + (bot - top) * fv;
}

/**
 * Expanded geographic minimap bounds showing BOTH Giethoorn Dorpsgracht village (west)
 * AND the open Bovenwijde lake with Hoofdeiland & Zuideiland (east) at isotropic 1:1 scale.
 */
const MAP_MIN_X = -150;
const MAP_MAX_X = 770;
const MAP_MIN_Z = -240;
const MAP_MAX_Z = 500;
const MAP_SPAN = Math.max(MAP_MAX_X - MAP_MIN_X, MAP_MAX_Z - MAP_MIN_Z); // 920m square aspect
const MAP_CENTER_X = (MAP_MIN_X + MAP_MAX_X) * 0.5;
const MAP_CENTER_Z = (MAP_MIN_Z + MAP_MAX_Z) * 0.5;

export function worldToMinimap(x: number, z: number): { mx: number; my: number } {
  const nx = (x - (MAP_CENTER_X - MAP_SPAN * 0.5)) / MAP_SPAN;
  const ny = (z - (MAP_CENTER_Z - MAP_SPAN * 0.5)) / MAP_SPAN;
  return {
    mx: Math.max(0.01, Math.min(0.99, nx)),
    my: Math.max(0.01, Math.min(0.99, ny)),
  };
}

/** Normalized polyline points [0..1] for rendering the closed Giethoorn + Bovenwijde loop */
export const MINIMAP_LOOP_POINTS: ReadonlyArray<{ mx: number; my: number; zone: RouteZone }> = (() => {
  const pts: Array<{ mx: number; my: number; zone: RouteZone }> = [];
  const count = 128;
  const tmp = sampleLoop(0);
  for (let i = 0; i < count; i++) {
    sampleLoop((i / count) * LOOP_LENGTH, tmp);
    const { mx, my } = worldToMinimap(tmp.x, tmp.z);
    pts.push({ mx, my, zone: tmp.zone });
  }
  return pts;
})();

/** Normalized Bovenwijde open lake polygon for rendering true water area in the HUD minimap */
export const MINIMAP_LAKE_POINTS: ReadonlyArray<{ mx: number; my: number }> =
  GIETHOORN_LAKE_POLYGON.map(([x, z]) => worldToMinimap(x, z));

/** Normalized Bovenwijde island polygons (Hoofdeiland & Zuideiland) for the HUD minimap */
export const MINIMAP_ISLANDS: ReadonlyArray<ReadonlyArray<{ mx: number; my: number }>> =
  GIETHOORN_ISLANDS.map((isl) => isl.pts.map(([x, z]) => worldToMinimap(x, z)));

/** Normalized footprints of real Giethoorn houses visible inside the minimap */
export const MINIMAP_HOUSES: ReadonlyArray<{ mx: number; my: number; r: number }> = GIETHOORN_HOUSES
  .filter((h) => h.x >= MAP_MIN_X && h.x <= MAP_MAX_X && h.z >= MAP_MIN_Z && h.z <= MAP_MAX_Z)
  .map((h) => {
    const { mx, my } = worldToMinimap(h.x, h.z);
    return {
      mx,
      my,
      r: Math.max(0.55, Math.min(1.25, (h.w + h.d) * 0.036)),
    };
  });
