import * as THREE from 'three';
import { LOOP_LENGTH, sampleLoop, sampleTerrainElevation } from './giethoornLoop';
import {
  GIETHOORN_CANAL_POLYGONS,
  GIETHOORN_HOUSES,
  GIETHOORN_ISLANDS,
  GIETHOORN_LAKE_POLYGON,
  GIETHOORN_MAP_BOUNDS,
  GIETHOORN_REED_SHORE_POINTS,
  GIETHOORN_TERRAIN_RES,
  MapHouseData,
} from './giethoornMapData';
import {
  createBankBystander,
  createBankShrubCluster,
  createWinterTree,
} from './models';
import { createPS2Material } from './ps2Material';
import { GameTextureSet } from './textures';
import { WORLD } from './types';

const LOOP_RIBBON_SEGMENTS = 360;

/** 2D point-in-polygon test in XZ coordinates */
function pointInPolygonXZ(
  px: number,
  pz: number,
  poly: ReadonlyArray<readonly [number, number]>,
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Deduplicate consecutive identical points & enforce desired winding in 2D shape coordinates (x, -z) */
function cleanShapePoints(
  pts: ReadonlyArray<readonly [number, number]>,
  wantCCW: boolean,
): Array<[number, number]> {
  const cleaned: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const sx = pts[i][0];
    const sy = -pts[i][1]; // Map world +Z -> shape -Y so rotateX(-PI/2) restores exact (x, 0, z)
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(sx - prev[0], sy - prev[1]) > 0.25) {
      cleaned.push([sx, sy]);
    }
  }
  if (
    cleaned.length > 2 &&
    Math.hypot(cleaned[0][0] - cleaned[cleaned.length - 1][0], cleaned[0][1] - cleaned[cleaned.length - 1][1]) < 0.25
  ) {
    cleaned.pop();
  }

  let shoelace = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const [x1, y1] = cleaned[i];
    const [x2, y2] = cleaned[(i + 1) % cleaned.length];
    shoelace += x1 * y2 - x2 * y1;
  }
  const isCCW = shoelace > 0;
  if (isCCW !== wantCCW) {
    cleaned.reverse();
  }
  return cleaned;
}

/** Build a Three.js Shape in (x, -z) plane so rotateX(-PI/2) produces flat XZ mesh with +Y normals */
function buildXZShape(
  outerPts: ReadonlyArray<readonly [number, number]>,
  holes?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
): THREE.Shape | null {
  const cleaned = cleanShapePoints(outerPts, true);
  if (cleaned.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(cleaned[0][0], cleaned[0][1]);
  for (let i = 1; i < cleaned.length; i++) {
    shape.lineTo(cleaned[i][0], cleaned[i][1]);
  }
  shape.closePath();

  if (holes) {
    for (const hPts of holes) {
      const ch = cleanShapePoints(hPts, false);
      if (ch.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(ch[0][0], ch[0][1]);
      for (let i = 1; i < ch.length; i++) {
        hole.lineTo(ch[i][0], ch[i][1]);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  return shape;
}

/** Assign consistent world-space planar UVs so lake, canals, and skating ribbon share one seamless scratched ice surface */
function applyWorldPlanarIceUVs(geo: THREE.BufferGeometry, tileMeters = 9.0): void {
  const pos = geo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = pos.getX(i) / tileMeters;
    uvs[i * 2 + 1] = pos.getZ(i) / tileMeters;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Build a variable-width closed-loop skating ribbon sweeping along the Giethoorn Dorpsgracht + Bovenwijde loop.
 * Uses world-space planar ice UVs so the skating corridor merges invisibly into the open Bovenwijde lake ice.
 */
function buildVariableWidthIceRibbon(
  segments = LOOP_RIBBON_SEGMENTS,
  tileMeters = 9.0,
): THREE.BufferGeometry {
  const cols = 5;
  const rows = segments + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const fracs = [-1.0, -0.5, 0.0, 0.5, 1.0];
  const samp = sampleLoop(0);
  for (let i = 0; i < rows; i++) {
    const frac = i / segments;
    sampleLoop(frac * LOOP_LENGTH, samp);
    const hw = samp.halfWidth + 0.16;

    for (let j = 0; j < cols; j++) {
      const lat = fracs[j] * hw;
      const wx = samp.x + samp.nx * lat;
      const wz = samp.z + samp.nz * lat;
      const idx = i * cols + j;
      positions[idx * 3] = wx;
      positions[idx * 3 + 1] = 0.025;
      positions[idx * 3 + 2] = wz;
      uvs[idx * 2] = wx / tileMeters;
      uvs[idx * 2 + 1] = wz / tileMeters;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      // CCW winding so surface normals point strictly +Y
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build variable-width canal banks / wooden beschoeiing kerbs that hug the narrow Dorpsgracht
 * and smoothly sink below the ice as the canal widens out into open Bovenwijde lake (halfWidth > 9.5m).
 */
function buildDynamicBankRibbon(
  side: -1 | 1,
  offsets: ReadonlyArray<readonly [number, number, number]>, // [extraOutFromEdge, yWhenCanal, u]
  vRepeatsTotal: number,
  segments = LOOP_RIBBON_SEGMENTS,
): THREE.BufferGeometry {
  const cols = offsets.length;
  const rows = segments + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const samp = sampleLoop(0);
  for (let i = 0; i < rows; i++) {
    const frac = i / segments;
    sampleLoop(frac * LOOP_LENGTH, samp);
    const v = frac * vRepeatsTotal;

    // Fade canal kerbs/berms smoothly beneath the lake ice when entering wide open Bovenwijde
    const canalWeight = 1 - smoothstep(9.2, 11.4, samp.halfWidth);
    const hw = samp.halfWidth;

    for (let j = 0; j < cols; j++) {
      const [extraOut, yCanal, u] = offsets[j];
      const lat = side * (hw + extraOut);
      const py = -0.34 + (yCanal + 0.34) * canalWeight;
      const idx = i * cols + j;
      positions[idx * 3] = samp.x + samp.nx * lat;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = samp.z + samp.nz * lat;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Merge multiple flat BufferGeometries into a single draw call.
 */
function mergeFlatGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.getAttribute('position').count;
    totalIdx += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let k = 0; k < pos.count; k++) {
      positions[(vOff + k) * 3] = pos.getX(k);
      positions[(vOff + k) * 3 + 1] = pos.getY(k);
      positions[(vOff + k) * 3 + 2] = pos.getZ(k);
      uvs[(vOff + k) * 2] = uv.getX(k);
      uvs[(vOff + k) * 2 + 1] = uv.getY(k);
    }
    if (g.index) {
      for (let k = 0; k < g.index.count; k++) {
        indices[iOff + k] = g.index.getX(k) + vOff;
      }
      iOff += g.index.count;
    } else {
      for (let k = 0; k < pos.count; k++) {
        indices[iOff + k] = vOff + k;
      }
      iOff += pos.count;
    }
    vOff += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeVertexNormals();
  return merged;
}

/**
 * Load /assets/giethoorn-3.jpg asynchronously, crop exact geographic playbox bounds,
 * and winterize the aerial photography into snow-frosted 2004 PS2 Dutch winter polders
 * while keeping real ditches, fields, paths & shoreline contours intact.
 */
function loadWinterizedOrthoTexture(targetMat: THREE.MeshLambertMaterial): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { minX, maxX, minZ, maxZ, siteHalfExtent } = GIETHOORN_MAP_BOUNDS;
    const fullSize = siteHalfExtent * 2;
    const sx = ((minX + siteHalfExtent) / fullSize) * img.width;
    const sy = ((minZ + siteHalfExtent) / fullSize) * img.height;
    const sw = ((maxX - minX) / fullSize) * img.width;
    const sh = ((maxZ - minZ) / fullSize) * img.height;

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 512, 512);

    const imgData = ctx.getImageData(0, 0, 512, 512);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Detect water/dark ditches vs vegetation/polder fields vs roofs/paths
      const isWaterLike = lum < 62 && b >= r - 6;
      const isGreenField = g > r + 4 && g > b;

      if (isWaterLike) {
        // Frozen dark slate-blue ditch / peat water edge
        d[i] = Math.round(118 + lum * 0.45);
        d[i + 1] = Math.round(138 + lum * 0.48);
        d[i + 2] = Math.round(154 + lum * 0.5);
      } else if (isGreenField) {
        // Snow-blanketed Dutch winter polder meadow preserving subtle parcel lines & texture
        const frost = Math.min(1, lum / 175);
        d[i] = Math.round(196 + frost * 44);
        d[i + 1] = Math.round(206 + frost * 38);
        d[i + 2] = Math.round(216 + frost * 32);
      } else {
        // Winterized gardens, earthen banks, reed edges & frosty lanes
        const t = Math.min(1, lum / 210);
        d[i] = Math.round(172 + t * 62);
        d[i + 1] = Math.round(180 + t * 60);
        d[i + 2] = Math.round(188 + t * 58);
      }
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);

    const winterTex = new THREE.CanvasTexture(canvas);
    winterTex.colorSpace = THREE.SRGBColorSpace;
    winterTex.minFilter = THREE.LinearFilter;
    winterTex.magFilter = THREE.NearestFilter;
    winterTex.wrapS = THREE.ClampToEdgeWrapping;
    winterTex.wrapT = THREE.ClampToEdgeWrapping;
    winterTex.needsUpdate = true;

    targetMat.map = winterTex;
    targetMat.needsUpdate = true;
  };
  img.src = '/assets/giethoorn-3.jpg';
}

/**
 * Build the complete 3D Giethoorn Village + Bovenwijde Open Lake Winter World
 * directly from /giethoorn-1.dae (LiDAR DTM + 545 buildings), /giethoorn-2.svg
 * (Bovenwijde lake, islands & branching canals), and /giethoorn-3.jpg (winterized ortho ground).
 */
export function buildGiethoornMapWorld(
  scene: THREE.Scene,
  textures: GameTextureSet,
): THREE.Group {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // Pre-sample loop stations once so terrain depression under the skating corridor is fast & exact
  const loopCheckPts: Array<{ x: number; z: number; rSq: number }> = [];
  const tmpS = sampleLoop(0);
  for (let i = 0; i < 240; i++) {
    sampleLoop((i / 240) * LOOP_LENGTH, tmpS);
    const pad = tmpS.halfWidth + 1.8;
    loopCheckPts.push({ x: tmpS.x, z: tmpS.z, rSq: pad * pad });
  }

  // 1. Displaced Real LiDAR Terrain Mesh (/giethoorn-1.dae) + Winterized /giethoorn-3.jpg Ground
  const { minX, maxX, minZ, maxZ } = GIETHOORN_MAP_BOUNDS;
  const mapW = maxX - minX; // 1100m
  const mapD = maxZ - minZ; // 900m
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;

  const fallbackSnow = textures.snow.clone();
  fallbackSnow.needsUpdate = true;
  fallbackSnow.wrapS = THREE.RepeatWrapping;
  fallbackSnow.wrapT = THREE.RepeatWrapping;
  fallbackSnow.repeat.set(95, 78);

  const terrainMat = createPS2Material({
    map: fallbackSnow,
    bumpMap: textures.snowBump,
    bumpScale: 0.014,
    snapStrength: 0.28,
    ditherStrength: 0.12,
  });

  // Load winterized orthoimage asynchronously onto terrainMat (exact 1:1 geographic UVs)
  loadWinterizedOrthoTexture(terrainMat);

  const terrainGeo = new THREE.PlaneGeometry(
    mapW,
    mapD,
    GIETHOORN_TERRAIN_RES - 1,
    GIETHOORN_TERRAIN_RES - 1,
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const tPos = terrainGeo.getAttribute('position');
  for (let i = 0; i < tPos.count; i++) {
    const wx = tPos.getX(i) + centerX;
    const wz = tPos.getZ(i) + centerZ;

    const inIsland = GIETHOORN_ISLANDS.some((isl) => pointInPolygonXZ(wx, wz, isl.pts));
    const inLake = !inIsland && pointInPolygonXZ(wx, wz, GIETHOORN_LAKE_POLYGON);

    let nearCorridor = false;
    if (!inLake) {
      for (let k = 0; k < loopCheckPts.length; k++) {
        const lp = loopCheckPts[k];
        const dx = wx - lp.x;
        const dz = wz - lp.z;
        if (dx * dx + dz * dz < lp.rSq) {
          nearCorridor = true;
          break;
        }
      }
    }

    if (inLake || nearCorridor) {
      // Depress terrain cleanly beneath all ice surfaces so PS2 vertex snapping never Z-fights
      tPos.setY(i, -0.42);
    } else {
      const rawElev = sampleTerrainElevation(wx, wz);
      // Natural gentle Dutch polder relief grounded slightly above canal water
      const y = rawElev < -0.05 ? -0.28 : Math.max(0.06, Math.min(1.35, 0.06 + rawElev * 0.36));
      tPos.setY(i, y);
    }
  }
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.set(centerX, 0, centerZ);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // Outer snowy horizon skirt outside the 1100x900m playbox so far fog blends seamlessly
  const outerSkirtGeo = new THREE.PlaneGeometry(2400, 2400, 1, 1);
  outerSkirtGeo.rotateX(-Math.PI / 2);
  const outerSkirt = new THREE.Mesh(
    outerSkirtGeo,
    createPS2Material({
      color: 0xd4dfe8,
      snapStrength: 0.2,
      ditherStrength: 0.1,
    }),
  );
  outerSkirt.position.set(centerX, -0.58, centerZ);
  worldGroup.add(outerSkirt);

  // 2. Unified Scratched Winter Ice Material (shared seamlessly across Bovenwijde lake, side canals & skating corridor!)
  const iceTex = textures.ice.clone();
  iceTex.needsUpdate = true;
  iceTex.wrapS = THREE.RepeatWrapping;
  iceTex.wrapT = THREE.RepeatWrapping;
  iceTex.repeat.set(1, 1);

  const iceBump = textures.iceBump.clone();
  iceBump.needsUpdate = true;
  iceBump.wrapS = THREE.RepeatWrapping;
  iceBump.wrapT = THREE.RepeatWrapping;
  iceBump.repeat.set(1, 1);

  const iceMat = createPS2Material({
    map: iceTex,
    bumpMap: iceBump,
    bumpScale: 0.016,
    iceGlint: true,
    snapStrength: 0.22,
    ditherStrength: 0.12,
  });

  // 2A. Real Open Bovenwijde Lake Frozen Ice Sheet (from /giethoorn-2.svg with Hoofdeiland & Zuideiland holes!)
  const lakeShape = buildXZShape(
    GIETHOORN_LAKE_POLYGON,
    GIETHOORN_ISLANDS.map((isl) => isl.pts),
  );
  if (lakeShape) {
    const lakeGeo = new THREE.ShapeGeometry(lakeShape, 1);
    lakeGeo.rotateX(-Math.PI / 2);
    applyWorldPlanarIceUVs(lakeGeo, 9.0);
    lakeGeo.computeVertexNormals();
    const lakeMesh = new THREE.Mesh(lakeGeo, iceMat);
    lakeMesh.position.y = 0.016;
    lakeMesh.receiveShadow = true;
    worldGroup.add(lakeMesh);
  }

  // 2B. Real Branching Village Canals & Ditches (22 polygons from /giethoorn-2.svg merged into 1 draw call)
  const canalGeos: THREE.BufferGeometry[] = [];
  for (const poly of GIETHOORN_CANAL_POLYGONS) {
    const sh = buildXZShape(poly);
    if (!sh) continue;
    const g = new THREE.ShapeGeometry(sh, 1);
    g.rotateX(-Math.PI / 2);
    applyWorldPlanarIceUVs(g, 9.0);
    canalGeos.push(g);
  }
  const mergedCanalsGeo = mergeFlatGeometries(canalGeos);
  if (mergedCanalsGeo) {
    const canalsMesh = new THREE.Mesh(mergedCanalsGeo, iceMat);
    canalsMesh.position.y = 0.012;
    canalsMesh.receiveShadow = true;
    worldGroup.add(canalsMesh);
  }

  // 2C. Variable-Width Continuous Skating Corridor Ice Ribbon (Dorpsgracht 5.2m -> Bovenwijde 19.0m half-width)
  const corridorIceGeo = buildVariableWidthIceRibbon(LOOP_RIBBON_SEGMENTS, 9.0);
  const corridorIceMesh = new THREE.Mesh(corridorIceGeo, iceMat);
  corridorIceMesh.receiveShadow = true;
  worldGroup.add(corridorIceMesh);

  // 3. Dynamic Wooden Canal Kerbs (Beschoeiing) & Snow Embankments (taper smoothly below ice on open Bovenwijde!)
  const kerbTex = textures.wood.clone();
  kerbTex.needsUpdate = true;
  kerbTex.wrapS = THREE.RepeatWrapping;
  kerbTex.wrapT = THREE.RepeatWrapping;
  kerbTex.repeat.set(1, 1);

  const kerbBump = textures.woodBump.clone();
  kerbBump.needsUpdate = true;
  kerbBump.wrapS = THREE.RepeatWrapping;
  kerbBump.wrapT = THREE.RepeatWrapping;
  kerbBump.repeat.set(1, 1);

  const kerbMat = createPS2Material({
    map: kerbTex,
    bumpMap: kerbBump,
    bumpScale: 0.024,
    snapStrength: 0.34,
    ditherStrength: 0.14,
  });

  const bankSnowTex = textures.snow.clone();
  bankSnowTex.needsUpdate = true;
  bankSnowTex.wrapS = THREE.RepeatWrapping;
  bankSnowTex.wrapT = THREE.RepeatWrapping;
  bankSnowTex.repeat.set(1, 1);

  const bankSnowMat = createPS2Material({
    map: bankSnowTex,
    bumpMap: textures.snowBump,
    bumpScale: 0.018,
    snapStrength: 0.32,
    ditherStrength: 0.12,
  });

  const leftKerb = new THREE.Mesh(
    buildDynamicBankRibbon(
      -1,
      [
        [0.44, 0.34, 0],
        [0.04, 0.34, 0.5],
        [0.04, 0.01, 1.0],
      ],
      Math.round(LOOP_LENGTH / 4.2),
    ),
    kerbMat,
  );
  leftKerb.castShadow = true;
  leftKerb.receiveShadow = true;
  worldGroup.add(leftKerb);

  const rightKerb = new THREE.Mesh(
    buildDynamicBankRibbon(
      1,
      [
        [0.04, 0.01, 0],
        [0.04, 0.34, 0.5],
        [0.44, 0.34, 1.0],
      ],
      Math.round(LOOP_LENGTH / 4.2),
    ),
    kerbMat,
  );
  rightKerb.castShadow = true;
  rightKerb.receiveShadow = true;
  worldGroup.add(rightKerb);

  const leftBank = new THREE.Mesh(
    buildDynamicBankRibbon(
      -1,
      [
        [4.8, -0.16, 0],
        [1.9, 0.44, 0.65],
        [0.42, 0.30, 1.0],
      ],
      Math.round(LOOP_LENGTH / 8.0),
    ),
    bankSnowMat,
  );
  leftBank.receiveShadow = true;
  worldGroup.add(leftBank);

  const rightBank = new THREE.Mesh(
    buildDynamicBankRibbon(
      1,
      [
        [0.42, 0.30, 0],
        [1.9, 0.44, 0.35],
        [4.8, -0.16, 1.0],
      ],
      Math.round(LOOP_LENGTH / 8.0),
    ),
    bankSnowMat,
  );
  rightBank.receiveShadow = true;
  worldGroup.add(rightBank);

  // 4. Real Snow-Covered Bovenwijde Islands (Hoofdeiland & Zuideiland from /giethoorn-2.svg)
  buildBovenwijdeIslands(worldGroup, textures, bankSnowMat, kerbMat);

  // 5. Golden-Brown Winter Shoreline Reeds (Rietkraag along Bovenwijde shores & island edges, 1 InstancedMesh)
  buildShorelineReeds(worldGroup);

  // 6. All 545 Real Buildings from /giethoorn-1.dae (Instanced 2004 PS2 Dutch Village & Lakefront!)
  buildInstancedGiethoornHouses(worldGroup, textures, GIETHOORN_HOUSES);

  // 7. Rustic Wooden Start / Finish Gate Archway positioned at s = 22m down Dorpsgracht
  const startGate = buildStartFinishArch(textures);
  const gatePos = sampleLoop(22);
  startGate.position.set(gatePos.x, 0, gatePos.z);
  startGate.rotation.y = gatePos.yaw;
  worldGroup.add(startGate);

  // 8. Zone-Aware Foliage (village trees/shrubs/bystanders on narrow canals + Dutch tour flags on open Bovenwijde!)
  populateCircuitFoliageAndLakeMarkers(worldGroup, textures);

  return worldGroup;
}

/**
 * Extrude both real Bovenwijde islands (Hoofdeiland & Zuideiland) with beveled snow terrain,
 * bare winter trees, and rustic wooden mooring posts facing the lake route.
 */
function buildBovenwijdeIslands(
  parent: THREE.Group,
  textures: GameTextureSet,
  snowMat: THREE.MeshLambertMaterial,
  woodMat: THREE.MeshLambertMaterial,
): void {
  const bankEarthMat = createPS2Material({
    color: 0x5c5346,
    snapStrength: 0.36,
    ditherStrength: 0.14,
  });

  GIETHOORN_ISLANDS.forEach((isl, idx) => {
    const sh = buildXZShape(isl.pts);
    if (!sh) return;

    const extGeo = new THREE.ExtrudeGeometry(sh, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 1.4,
      bevelSegments: 2,
      curveSegments: 1,
    });
    extGeo.rotateX(-Math.PI / 2);
    applyWorldPlanarIceUVs(extGeo, 12.0);
    extGeo.computeVertexNormals();

    const mesh = new THREE.Mesh(extGeo, [snowMat, bankEarthMat]);
    mesh.position.y = -0.14;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);

    // Populate bare winter trees on each island for unmistakable horizon silhouettes across Bovenwijde
    const treeOffsets =
      idx === 1
        ? [
            // Hoofdeiland (640, 90) — closest prominent landmark right beside the open lake sweep!
            [-32, -26],
            [-14, -30],
            [6, -24],
            [26, -34],
            [24, 2],
            [18, 28],
            [-4, -14],
          ]
        : [
            // Zuideiland (490, 410) — southern Bovenwijde island silhouette
            [-18, 4],
            [0, -2],
            [16, 4],
          ];

    treeOffsets.forEach(([ox, oz], tIdx) => {
      const tree = createWinterTree(textures, idx * 17 + tIdx * 3 + 5, false);
      tree.position.set(isl.cx + ox, 0.72, isl.cz + oz);
      parent.add(tree);
    });

    // Small wooden Dutch mooring jetty posts on the skating-facing western edge of Hoofdeiland
    if (idx === 1) {
      const jettyX = 594;
      const jettyZ = 68;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.22, 2.2), woodMat);
      deck.position.set(jettyX - 2.2, 0.42, jettyZ);
      deck.castShadow = true;
      parent.add(deck);
      for (const [px, pz] of [
        [-4.5, -0.9],
        [-4.5, 0.9],
        [-1.8, -0.9],
        [-1.8, 0.9],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.35, 6), woodMat);
        post.position.set(jettyX + px, 0.56, jettyZ + pz);
        post.castShadow = true;
        parent.add(post);
      }
    }
  });
}

/**
 * Render golden-brown winter Dutch shoreline reeds ('rietkraag') along Bovenwijde shores
 * and island perimeters using a single InstancedMesh draw call.
 */
function buildShorelineReeds(parent: THREE.Group): void {
  const stalksPerCluster = 4;
  const total = GIETHOORN_REED_SHORE_POINTS.length * stalksPerCluster;
  if (total === 0) return;

  const reedGeo = new THREE.ConeGeometry(0.28, 1.85, 4);
  reedGeo.translate(0, 0.92, 0);

  const reedMat = createPS2Material({
    color: 0xa48c62,
    snapStrength: 0.42,
    ditherStrength: 0.16,
  });

  const inst = new THREE.InstancedMesh(reedGeo, reedMat, total);
  inst.castShadow = false;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let cursor = 0;

  GIETHOORN_REED_SHORE_POINTS.forEach(([rx, rz], idx) => {
    for (let k = 0; k < stalksPerCluster; k++) {
      const h = (idx * 31 + k * 17) % 100;
      const ang = (h / 100) * Math.PI * 2;
      const rad = 0.6 + ((idx * 13 + k * 7) % 24) * 0.14;
      const sx = 0.75 + ((idx + k * 3) % 5) * 0.22;
      const sy = 0.72 + ((idx * 5 + k * 11) % 7) * 0.14;

      dummy.position.set(rx + Math.cos(ang) * rad, -0.02, rz + Math.sin(ang) * rad);
      dummy.rotation.set(
        (((idx + k) % 5) - 2) * 0.08,
        ang,
        (((idx * 3 + k) % 5) - 2) * 0.08,
      );
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      inst.setMatrixAt(cursor, dummy.matrix);

      // Subtle natural dried reed straw color variation
      const v = 0.82 + ((idx * 19 + k * 13) % 26) * 0.01;
      tint.setRGB(v, v * 0.94, v * 0.82);
      inst.setColorAt(cursor, tint);
      cursor++;
    }
  });

  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  parent.add(inst);
}

/**
 * Render all 545 real buildings extracted from /giethoorn-1.dae at their authentic geographic coordinates,
 * grounded onto the LiDAR DTM relief using low-draw-call InstancedMeshes styled as 2004 PS2 Dutch cottages.
 */
function buildInstancedGiethoornHouses(
  parent: THREE.Group,
  textures: GameTextureSet,
  houses: readonly MapHouseData[],
): void {
  const count = houses.length;
  if (count === 0) return;

  const snap = 0.42;
  const dither = 0.14;

  const brickMat = createPS2Material({
    map: textures.brick,
    bumpMap: textures.brickBump,
    bumpScale: 0.024,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const thatchMat = createPS2Material({
    map: textures.thatch,
    bumpMap: textures.thatchBump,
    bumpScale: 0.032,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const slateMat = createPS2Material({
    color: 0x45403d,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.016,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const redWinMat = createPS2Material({
    map: textures.windowRed,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const greenWinMat = createPS2Material({
    map: textures.windowGreen,
    snapStrength: snap,
    ditherStrength: dither,
  });

  const groundYs = houses.map((h) => {
    const raw = sampleTerrainElevation(h.x, h.z);
    return Math.max(0.04, Math.min(1.1, 0.04 + Math.max(0, raw) * 0.34));
  });

  const thatchIndices: number[] = [];
  const slateIndices: number[] = [];
  houses.forEach((h, i) => {
    const isSlate = h.cat === 2 || (h.cat === 1 && i % 2 === 0) || (h.cat === 0 && i % 3 === 2);
    if (isSlate) slateIndices.push(i);
    else thatchIndices.push(i);
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.CylinderGeometry(0.12, Math.SQRT1_2, 1, 4);
  roofGeo.rotateY(Math.PI / 4);

  const wallsInst = new THREE.InstancedMesh(boxGeo, brickMat, count);
  wallsInst.castShadow = true;
  wallsInst.receiveShadow = true;

  const snowBaseInst = new THREE.InstancedMesh(boxGeo, snowMat, count);
  snowBaseInst.receiveShadow = true;

  const chimneyInst = new THREE.InstancedMesh(boxGeo, brickMat, count);
  chimneyInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const wallTint = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const h = houses[i];
    const gy = groundYs[i];
    const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
    const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));

    const shade = 0.88 + ((i * 37) % 21) * 0.01;
    wallTint.setRGB(shade, shade * (0.97 + ((i * 13) % 5) * 0.01), shade * 0.96);

    dummy.position.set(h.x, gy + wallH * 0.5, h.z);
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(h.w, wallH, h.d);
    dummy.updateMatrix();
    wallsInst.setMatrixAt(i, dummy.matrix);
    wallsInst.setColorAt(i, wallTint);

    // Snow foundation plinth grounding every house cleanly into the LiDAR terrain
    const plinthH = gy + 0.55;
    dummy.position.set(h.x, gy - plinthH * 0.5 + 0.22, h.z);
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(h.w + 0.5, plinthH, h.d + 0.5);
    dummy.updateMatrix();
    snowBaseInst.setMatrixAt(i, dummy.matrix);

    const cosY = Math.cos(h.yaw);
    const sinY = Math.sin(h.yaw);
    const chOffX = ((i % 2 === 0 ? 1 : -1) * h.w) * 0.12;
    dummy.position.set(
      h.x + chOffX * cosY,
      gy + wallH + roofH * 0.68,
      h.z - chOffX * sinY,
    );
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(0.64, 1.35, 0.64);
    dummy.updateMatrix();
    chimneyInst.setMatrixAt(i, dummy.matrix);
  }

  wallsInst.instanceMatrix.needsUpdate = true;
  if (wallsInst.instanceColor) wallsInst.instanceColor.needsUpdate = true;
  snowBaseInst.instanceMatrix.needsUpdate = true;
  chimneyInst.instanceMatrix.needsUpdate = true;

  parent.add(wallsInst, snowBaseInst, chimneyInst);

  if (thatchIndices.length > 0) {
    const thatchInst = new THREE.InstancedMesh(roofGeo, thatchMat, thatchIndices.length);
    thatchInst.castShadow = true;
    thatchInst.receiveShadow = true;
    for (let k = 0; k < thatchIndices.length; k++) {
      const idx = thatchIndices[k];
      const h = houses[idx];
      const gy = groundYs[idx];
      const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
      const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));
      dummy.position.set(h.x, gy + wallH + roofH * 0.5 - 0.18, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(h.w + 1.15, roofH, h.d + 1.15);
      dummy.updateMatrix();
      thatchInst.setMatrixAt(k, dummy.matrix);
    }
    thatchInst.instanceMatrix.needsUpdate = true;
    parent.add(thatchInst);
  }

  if (slateIndices.length > 0) {
    const slateInst = new THREE.InstancedMesh(roofGeo, slateMat, slateIndices.length);
    slateInst.castShadow = true;
    slateInst.receiveShadow = true;
    for (let k = 0; k < slateIndices.length; k++) {
      const idx = slateIndices[k];
      const h = houses[idx];
      const gy = groundYs[idx];
      const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
      const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));
      dummy.position.set(h.x, gy + wallH + roofH * 0.5 - 0.16, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(h.w + 0.95, roofH, h.d + 0.95);
      dummy.updateMatrix();
      slateInst.setMatrixAt(k, dummy.matrix);
    }
    slateInst.instanceMatrix.needsUpdate = true;
    parent.add(slateInst);
  }

  // Shuttered Dutch windows (red/white & green/white) mounted along facades of houses within 85m of the loop
  const redWinMatrices: THREE.Matrix4[] = [];
  const greenWinMatrices: THREE.Matrix4[] = [];

  houses.forEach((h, idx) => {
    if (h.dist >= 85) return;
    const gy = groundYs[idx];
    const targetList = idx % 3 === 1 ? greenWinMatrices : redWinMatrices;
    const cosY = Math.cos(h.yaw);
    const sinY = Math.sin(h.yaw);
    const winY = gy + 1.48;
    const numLong = Math.max(1, Math.min(3, Math.floor(h.w / 4.2)));

    for (const side of [-1, 1]) {
      const localZ = side * (h.d * 0.5 + 0.05);
      for (let k = 0; k < numLong; k++) {
        const frac = numLong === 1 ? 0 : (k / (numLong - 1) - 0.5) * (h.w * 0.62);
        const wx = h.x + frac * cosY + localZ * sinY;
        const wz = h.z - frac * sinY + localZ * cosY;
        dummy.position.set(wx, winY, wz);
        dummy.rotation.set(0, h.yaw, 0);
        dummy.scale.set(1.65, 1.32, 0.09);
        dummy.updateMatrix();
        targetList.push(dummy.matrix.clone());
      }
    }

    for (const side of [-1, 1]) {
      const localX = side * (h.w * 0.5 + 0.05);
      const wx = h.x + localX * cosY;
      const wz = h.z - localX * sinY;
      dummy.position.set(wx, winY, wz);
      dummy.rotation.set(0, h.yaw + Math.PI / 2, 0);
      dummy.scale.set(1.55, 1.28, 0.09);
      dummy.updateMatrix();
      targetList.push(dummy.matrix.clone());
    }
  });

  if (redWinMatrices.length > 0) {
    const redInst = new THREE.InstancedMesh(boxGeo, redWinMat, redWinMatrices.length);
    redWinMatrices.forEach((m, i) => redInst.setMatrixAt(i, m));
    redInst.instanceMatrix.needsUpdate = true;
    parent.add(redInst);
  }
  if (greenWinMatrices.length > 0) {
    const greenInst = new THREE.InstancedMesh(boxGeo, greenWinMat, greenWinMatrices.length);
    greenWinMatrices.forEach((m, i) => greenInst.setMatrixAt(i, m));
    greenInst.instanceMatrix.needsUpdate = true;
    parent.add(greenInst);
  }
}

/** Rustic wooden Start / Finish Gate Archway spanning the Dorpsgracht at s = 22m */
function buildStartFinishArch(textures: GameTextureSet): THREE.Group {
  const group = new THREE.Group();
  const woodMat = createPS2Material({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.025,
    snapStrength: 0.4,
    ditherStrength: 0.14,
  });
  const postX = WORLD.CANAL_HALF_WIDTH + 0.65;

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.1, 0.45), woodMat);
    post.position.set(side * postX, 2.55, 0);
    post.castShadow = true;
    group.add(post);
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 1.2, 0.42, 0.42), woodMat);
  beam.position.set(0, 4.95, 0);
  beam.castShadow = true;
  group.add(beam);

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f2e3d';
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = '#e7d7b4';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 100);
  ctx.fillStyle = '#c82b24';
  ctx.fillRect(14, 14, 484, 24);
  ctx.fillStyle = '#f8f2e4';
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GIETHOORN · BOVENWIJDE RONDE', 256, 27);
  ctx.font = 'bold 42px sans-serif';
  ctx.fillStyle = '#fff8e2';
  ctx.fillText('START  ·  FINISH', 256, 74);

  const bannerTex = new THREE.CanvasTexture(c);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.minFilter = THREE.LinearFilter;
  bannerTex.magFilter = THREE.LinearFilter;

  const bannerMat = createPS2Material({ map: bannerTex, snapStrength: 0.34, ditherStrength: 0.12 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.96, 0.16), bannerMat);
  banner.position.set(0, 4.35, 0);
  banner.castShadow = true;
  group.add(banner);

  const lineCanvas = document.createElement('canvas');
  lineCanvas.width = 256;
  lineCanvas.height = 32;
  const lctx = lineCanvas.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    lctx.fillStyle = i % 2 === 0 ? 'rgba(210, 46, 38, 0.58)' : 'rgba(244, 248, 252, 0.62)';
    lctx.fillRect(i * 16, 0, 16, 32);
  }
  const lineTex = new THREE.CanvasTexture(lineCanvas);
  lineTex.colorSpace = THREE.SRGBColorSpace;
  const lineMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.CANAL_HALF_WIDTH * 2 - 0.3, 0.85),
    new THREE.MeshBasicMaterial({ map: lineTex, transparent: true, depthWrite: false }),
  );
  lineMesh.rotation.x = -Math.PI / 2;
  lineMesh.position.y = 0.036;
  group.add(lineMesh);

  return group;
}

/**
 * Place bare winter deciduous trees, low shrubs/reeds & canal villagers along narrow village/canal banks ONLY,
 * and place authentic Dutch winter skating-tour marker pennants along the wide open Bovenwijde lake corridor!
 */
function populateCircuitFoliageAndLakeMarkers(parent: THREE.Group, textures: GameTextureSet): void {
  const samp = sampleLoop(0);
  const spacing = 26;
  const count = Math.floor(LOOP_LENGTH / spacing);

  const poleMat = createPS2Material({ color: 0x4b3624, snapStrength: 0.38, ditherStrength: 0.14 });
  const flagOrangeMat = createPS2Material({ color: 0xd9481f, snapStrength: 0.38, ditherStrength: 0.14 });
  const flagWhiteMat = createPS2Material({ color: 0xf2f4f8, snapStrength: 0.38, ditherStrength: 0.14 });
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.15, 5);
  const flagGeo = new THREE.BoxGeometry(0.75, 0.38, 0.05);

  for (let i = 0; i < count; i++) {
    const s = i * spacing + 9;
    sampleLoop(s, samp);

    if (samp.halfWidth < 9.0) {
      // Narrow Dorpsgracht & connecting village canals: bare winter trees, shrubs & seated villagers
      const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
      const lat = side * (samp.halfWidth + 1.55 + (i % 3) * 0.35);
      const wx = samp.x + samp.nx * lat;
      const wz = samp.z + samp.nz * lat;

      const blocked =
        pointInPolygonXZ(wx, wz, GIETHOORN_LAKE_POLYGON) ||
        GIETHOORN_HOUSES.some(
          (h) => Math.abs(h.x - wx) < h.w * 0.5 + 1.8 && Math.abs(h.z - wz) < h.d * 0.5 + 1.8,
        );
      if (!blocked) {
        const tree = createWinterTree(textures, i * 3 + 1, side > 0);
        tree.position.set(wx, 0.32, wz);
        tree.rotation.y = samp.yaw;
        parent.add(tree);
      }

      const oppSide = -side;
      const sLat = oppSide * (samp.halfWidth + 1.0);
      const swx = samp.x + samp.nx * sLat;
      const swz = samp.z + samp.nz * sLat;
      if (!pointInPolygonXZ(swx, swz, GIETHOORN_LAKE_POLYGON)) {
        const shrub = createBankShrubCluster(textures, i * 5 + 2);
        shrub.position.set(swx, 0.28, swz);
        shrub.rotation.y = samp.yaw;
        parent.add(shrub);
      }

      if (samp.zone === 'village' && i % 4 === 1) {
        const bLat = oppSide * (samp.halfWidth + 0.24);
        const bystander = createBankBystander(i, side);
        bystander.position.set(samp.x + samp.nx * bLat, 0.24, samp.z + samp.nz * bLat);
        bystander.rotation.y = samp.yaw;
        parent.add(bystander);
      }
    } else if (i % 2 === 0) {
      // Open Bovenwijde lake: Dutch natuurijs tour marker poles & orange/white pennants along corridor edges
      for (const side of [-1, 1] as const) {
        const mLat = side * (samp.halfWidth + 0.55);
        const mx = samp.x + samp.nx * mLat;
        const mz = samp.z + samp.nz * mLat;
        const marker = new THREE.Group();
        marker.position.set(mx, 0.025, mz);
        marker.rotation.y = samp.yaw;

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 1.07;
        pole.castShadow = true;
        marker.add(pole);

        const pennant = new THREE.Mesh(flagGeo, i % 4 === 0 ? flagOrangeMat : flagWhiteMat);
        pennant.position.set(-side * 0.36, 1.9, 0);
        marker.add(pennant);

        parent.add(marker);
      }
    }
  }
}
