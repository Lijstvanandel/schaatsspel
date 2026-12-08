import * as THREE from 'three';
import { LOOP_LENGTH, sampleLoop } from './giethoornLoop';
import { GIETHOORN_HOUSES, MapHouseData } from './giethoornMapData';
import {
  createBankBystander,
  createBankShrubCluster,
  createWinterTree,
} from './models';
import { createPS2Material } from './ps2Material';
import { GameTextureSet } from './textures';
import { WORLD } from './types';

const LOOP_RIBBON_SEGMENTS = 260;

/**
 * Build a closed-loop ribbon geometry sweeping a cross-section profile along the
 * Giethoorn canal circuit. Profile points are [lateralOffset, yHeight, uCoord].
 */
function buildClosedLoopRibbonGeometry(
  profile: ReadonlyArray<readonly [number, number, number]>,
  vRepeatsTotal: number,
  segments = LOOP_RIBBON_SEGMENTS,
): THREE.BufferGeometry {
  const cols = profile.length;
  const rows = segments + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const samp = sampleLoop(0);
  for (let i = 0; i < rows; i++) {
    const frac = i / segments;
    sampleLoop(frac * LOOP_LENGTH, samp);
    const v = frac * vRepeatsTotal;

    for (let j = 0; j < cols; j++) {
      const [lat, py, u] = profile[j];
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
      // CCW winding so surface normals face +Y (upward) & inward toward the canal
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
 * Build the complete 3D Giethoorn Winter Map world directly from the extracted
 * real Giethoorn building footprints (no satellite underlay — clean snow & frozen canal ice).
 */
export function buildGiethoornMapWorld(
  scene: THREE.Scene,
  textures: GameTextureSet,
): THREE.Group {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // 1. Broad Snowy Winter Ground Plane (replaces satellite underlay completely)
  const meadowSnowTex = textures.snow.clone();
  meadowSnowTex.needsUpdate = true;
  meadowSnowTex.wrapS = THREE.RepeatWrapping;
  meadowSnowTex.wrapT = THREE.RepeatWrapping;
  meadowSnowTex.repeat.set(90, 90);

  const meadowSnowBump = textures.snowBump.clone();
  meadowSnowBump.needsUpdate = true;
  meadowSnowBump.wrapS = THREE.RepeatWrapping;
  meadowSnowBump.wrapT = THREE.RepeatWrapping;
  meadowSnowBump.repeat.set(90, 90);

  const meadowMat = createPS2Material({
    map: meadowSnowTex,
    bumpMap: meadowSnowBump,
    bumpScale: 0.016,
    snapStrength: 0.3,
    ditherStrength: 0.12,
  });

  const meadowGeo = new THREE.PlaneGeometry(980, 980, 1, 1);
  meadowGeo.rotateX(-Math.PI / 2);
  const meadowMesh = new THREE.Mesh(meadowGeo, meadowMat);
  meadowMesh.position.set(60, -0.18, 15);
  meadowMesh.receiveShadow = true;
  worldGroup.add(meadowMesh);

  // 2. Closed-Loop Frozen Scratched Canal Ice Surface (y = 0.025, flush over snow meadow)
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
    snapStrength: 0.24,
    ditherStrength: 0.12,
  });

  const hw = WORLD.CANAL_HALF_WIDTH;
  const iceGeo = buildClosedLoopRibbonGeometry(
    [
      [-hw - 0.12, 0.025, 0],
      [-hw * 0.35, 0.025, 0.65],
      [hw * 0.35, 0.025, 1.35],
      [hw + 0.12, 0.025, 2],
    ],
    Math.round(LOOP_LENGTH / 7.5),
  );
  const iceMesh = new THREE.Mesh(iceGeo, iceMat);
  iceMesh.receiveShadow = true;
  worldGroup.add(iceMesh);

  // 3. Wooden Canal Edge Planking (Beschoeiing) & Sloping Snowy Banks on Both Sides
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
    snapStrength: 0.36,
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
    snapStrength: 0.34,
    ditherStrength: 0.12,
  });

  // Left & Right timber kerbs (facing inward toward canal + top cap)
  const leftKerbGeo = buildClosedLoopRibbonGeometry(
    [
      [-hw - 0.44, 0.34, 0],
      [-hw - 0.04, 0.34, 0.5],
      [-hw - 0.04, 0.01, 1.0],
    ],
    Math.round(LOOP_LENGTH / 4.2),
  );
  const leftKerb = new THREE.Mesh(leftKerbGeo, kerbMat);
  leftKerb.castShadow = true;
  leftKerb.receiveShadow = true;
  worldGroup.add(leftKerb);

  const rightKerbGeo = buildClosedLoopRibbonGeometry(
    [
      [hw + 0.04, 0.01, 0],
      [hw + 0.04, 0.34, 0.5],
      [hw + 0.44, 0.34, 1.0],
    ],
    Math.round(LOOP_LENGTH / 4.2),
  );
  const rightKerb = new THREE.Mesh(rightKerbGeo, kerbMat);
  rightKerb.castShadow = true;
  rightKerb.receiveShadow = true;
  worldGroup.add(rightKerb);

  // Soft snow embankment berms flanking the timber kerbs and sloping cleanly down to meadow y=-0.18
  const leftBankGeo = buildClosedLoopRibbonGeometry(
    [
      [-hw - 4.8, -0.18, 0],
      [-hw - 1.9, 0.44, 0.65],
      [-hw - 0.42, 0.3, 1.0],
    ],
    Math.round(LOOP_LENGTH / 8.0),
  );
  const leftBank = new THREE.Mesh(leftBankGeo, bankSnowMat);
  leftBank.receiveShadow = true;
  worldGroup.add(leftBank);

  const rightBankGeo = buildClosedLoopRibbonGeometry(
    [
      [hw + 0.42, 0.3, 0],
      [hw + 1.9, 0.44, 0.35],
      [hw + 4.8, -0.18, 1.0],
    ],
    Math.round(LOOP_LENGTH / 8.0),
  );
  const rightBank = new THREE.Mesh(rightBankGeo, bankSnowMat);
  rightBank.receiveShadow = true;
  worldGroup.add(rightBank);

  // 4. All 274 Real Giethoorn Houses extracted from giethoorn-3d-standalone.html (Instanced PS2 Dutch Village!)
  buildInstancedGiethoornHouses(worldGroup, textures, GIETHOORN_HOUSES);

  // 5. Rustic Wooden Start / Finish Archway positioned at s = 22m down Dorpsgracht
  // (keeps title screen sky completely clear while welcoming skaters through the gate!)
  const startGate = buildStartFinishArch(textures);
  const gatePos = sampleLoop(22);
  startGate.position.set(gatePos.x, 0, gatePos.z);
  startGate.rotation.y = gatePos.yaw;
  worldGroup.add(startGate);

  // 6. Bare Winter Deciduous Trees, Bank Shrubs & Seated Canal Villagers around the Circuit
  populateCircuitFoliage(worldGroup, textures);

  return worldGroup;
}

/**
 * Render all real buildings from giethoorn-3d-standalone.html at their authentic map coordinates,
 * footprints, heights, and rotations using low-draw-call InstancedMeshes styled as 2004 PS2
 * thatched & gabled Dutch cottages with red/white & green/white shutters.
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

  const thatchHouses: MapHouseData[] = [];
  const slateHouses: MapHouseData[] = [];
  houses.forEach((h, i) => {
    // Classic Giethoorn mix: ~68% warm thatched Dutch farmhouses, ~32% dark gabled brick houses
    const isSlate = h.cat === 2 || (h.cat === 1 && i % 2 === 0) || (h.cat === 0 && i % 3 === 2);
    if (isSlate) slateHouses.push(h);
    else thatchHouses.push(h);
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  // 4-sided pyramid/hip roof aligned so bottom square spans [-0.5..+0.5] x [-0.5..+0.5]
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
    const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
    const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));

    // Subtle natural Dutch brick variation across village cottages
    const shade = 0.88 + ((i * 37) % 21) * 0.01;
    wallTint.setRGB(shade, shade * (0.97 + ((i * 13) % 5) * 0.01), shade * 0.96);

    dummy.position.set(h.x, wallH * 0.5, h.z);
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(h.w, wallH, h.d);
    dummy.updateMatrix();
    wallsInst.setMatrixAt(i, dummy.matrix);
    wallsInst.setColorAt(i, wallTint);

    // Snow foundation plinth grounding every house cleanly down to the snow meadow at y=-0.18
    dummy.position.set(h.x, 0.06, h.z);
    dummy.rotation.set(0, h.yaw, 0);
    dummy.scale.set(h.w + 0.5, 0.52, h.d + 0.5);
    dummy.updateMatrix();
    snowBaseInst.setMatrixAt(i, dummy.matrix);

    // Brick chimney anchored snugly through the roof slope
    const cosY = Math.cos(h.yaw);
    const sinY = Math.sin(h.yaw);
    const chOffX = ((i % 2 === 0 ? 1 : -1) * h.w) * 0.12;
    dummy.position.set(
      h.x + chOffX * cosY,
      wallH + roofH * 0.68,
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

  // Thatched Dutch roofs
  if (thatchHouses.length > 0) {
    const thatchInst = new THREE.InstancedMesh(roofGeo, thatchMat, thatchHouses.length);
    thatchInst.castShadow = true;
    thatchInst.receiveShadow = true;
    for (let i = 0; i < thatchHouses.length; i++) {
      const h = thatchHouses[i];
      const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
      const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));
      dummy.position.set(h.x, wallH + roofH * 0.5 - 0.18, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(h.w + 1.15, roofH, h.d + 1.15);
      dummy.updateMatrix();
      thatchInst.setMatrixAt(i, dummy.matrix);
    }
    thatchInst.instanceMatrix.needsUpdate = true;
    parent.add(thatchInst);
  }

  // Dark slate gabled roofs
  if (slateHouses.length > 0) {
    const slateInst = new THREE.InstancedMesh(roofGeo, slateMat, slateHouses.length);
    slateInst.castShadow = true;
    slateInst.receiveShadow = true;
    for (let i = 0; i < slateHouses.length; i++) {
      const h = slateHouses[i];
      const wallH = Math.max(2.3, Math.min(3.7, h.h * 0.48));
      const roofH = Math.max(2.5, Math.min(4.2, h.h * 0.56));
      dummy.position.set(h.x, wallH + roofH * 0.5 - 0.16, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(h.w + 0.95, roofH, h.d + 0.95);
      dummy.updateMatrix();
      slateInst.setMatrixAt(i, dummy.matrix);
    }
    slateInst.instanceMatrix.needsUpdate = true;
    parent.add(slateInst);
  }

  // Shuttered Dutch windows (red/white & green/white) mounted along facades of houses within 85m of the loop
  const nearHouses = houses.filter((h) => h.dist < 85);
  const redWinMatrices: THREE.Matrix4[] = [];
  const greenWinMatrices: THREE.Matrix4[] = [];

  nearHouses.forEach((h, idx) => {
    const targetList = idx % 3 === 1 ? greenWinMatrices : redWinMatrices;
    const cosY = Math.cos(h.yaw);
    const sinY = Math.sin(h.yaw);
    const winY = 1.48;
    const numLong = Math.max(1, Math.min(3, Math.floor(h.w / 4.2)));

    // Windows along BOTH long facades (+d/2 and -d/2 in local building space)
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

    // End-gable window on both short sides (+w/2 and -w/2)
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

/** Rustic wooden Start / Finish Gate Archway spanning the Dorpsgracht at s = 0 */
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

  // Retro painted wooden banner sign: GIETHOORN RONDE — START / FINISH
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
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GIETHOORN DORPSRONDE', 256, 27);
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

  // Subtle painted start line across the scratched ice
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

/** Place bare winter deciduous trees, low shrubs/reeds & canal villagers cleanly along the loop banks */
function populateCircuitFoliage(parent: THREE.Group, textures: GameTextureSet): void {
  const samp = sampleLoop(0);
  const treeSpacing = 24;
  const treeCount = Math.floor(LOOP_LENGTH / treeSpacing);

  for (let i = 0; i < treeCount; i++) {
    const s = i * treeSpacing + 9;
    sampleLoop(s, samp);
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const lat = side * (WORLD.CANAL_HALF_WIDTH + 1.45 + (i % 3) * 0.35);
    const wx = samp.x + samp.nx * lat;
    const wz = samp.z + samp.nz * lat;

    // Skip if right inside a house footprint
    const blocked = GIETHOORN_HOUSES.some(
      (h) => Math.abs(h.x - wx) < h.w * 0.5 + 1.6 && Math.abs(h.z - wz) < h.d * 0.5 + 1.6,
    );
    if (!blocked) {
      const tree = createWinterTree(textures, i * 3 + 1, side > 0);
      tree.position.set(wx, 0.32, wz);
      tree.rotation.y = samp.yaw;
      parent.add(tree);
    }

    // Bank shrub & reed cluster on opposite bank
    const oppSide = -side;
    const sLat = oppSide * (WORLD.CANAL_HALF_WIDTH + 0.95);
    const shrub = createBankShrubCluster(textures, i * 5 + 2);
    shrub.position.set(samp.x + samp.nx * sLat, 0.28, samp.z + samp.nz * sLat);
    shrub.rotation.y = samp.yaw;
    parent.add(shrub);

    // Seated canal villagers watching skaters glide past every ~96m
    if (i % 4 === 1) {
      const bLat = oppSide * (WORLD.CANAL_HALF_WIDTH + 0.24);
      const bystander = createBankBystander(i, side);
      bystander.position.set(samp.x + samp.nx * bLat, 0.24, samp.z + samp.nz * bLat);
      bystander.rotation.y = samp.yaw;
      parent.add(bystander);
    }
  }
}
