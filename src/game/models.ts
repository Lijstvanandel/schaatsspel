import * as THREE from 'three';
import { createPS2Material } from './ps2Material';
import { GameTextureSet } from './textures';
import { WORLD } from './types';

export interface SkaterRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  jacketMat: THREE.MeshLambertMaterial;
  shadowDisc: THREE.Mesh;
  longShadow: THREE.Mesh;
}

export interface SkaterPalette {
  jacket: number;
  jacketTrim: number;
  pants: number;
  beanie: number;
  beanieStripe?: number;
  scarf: number;
  skin: number;
}

export const PLAYER_PALETTE: SkaterPalette = {
  jacket: 0xb22620, // Classic quilted crimson winter jacket from reference video
  jacketTrim: 0x8f1c18,
  pants: 0x1b1f26,
  beanie: 0x15171c,
  scarf: 0x26181a,
  skin: 0xd4a98c,
};

export const AI_SKATER_PALETTES: SkaterPalette[] = [
  { jacket: 0x1e2c3e, jacketTrim: 0x131d2a, pants: 0x1c2128, beanie: 0x15181e, scarf: 0x3b4d60, skin: 0xd2a78a },
  { jacket: 0x263428, jacketTrim: 0x19231a, pants: 0x2a2f38, beanie: 0x241c16, scarf: 0x7a342a, skin: 0xcfa385 },
  { jacket: 0x293b52, jacketTrim: 0x1d2b3c, pants: 0x2d333d, beanie: 0x262930, scarf: 0x627484, skin: 0xd9b296 },
  { jacket: 0x652d82, jacketTrim: 0x4b1e62, pants: 0x22252c, beanie: 0xe2e6ec, beanieStripe: 0x20252f, scarf: 0xb93c26, skin: 0xdcb598 },
];

/** Add an angled long low-sun ground shadow stretched diagonally down-left across the canal ice */
function addLongSunShadow(
  parent: THREE.Object3D,
  width: number,
  length: number,
  yOffset = 0.015,
  opacity = 0.24,
  tex?: THREE.CanvasTexture,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, length * 0.5);
  const matParams: THREE.MeshBasicMaterialParameters = {
    color: tex ? 0xffffff : 0x253648,
    transparent: true,
    opacity,
    depthWrite: false,
  };
  if (tex) matParams.map = tex;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial(matParams));
  mesh.position.y = yOffset;
  mesh.rotation.y = -0.55; // Aligned with angled winter sun (32, 13.5, -52)
  parent.add(mesh);
  return mesh;
}

function addShadowDisc(parent: THREE.Object3D, shadowTex: THREE.CanvasTexture, radius: number): THREE.Mesh {
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 12),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.018;
  parent.add(disc);
  return disc;
}

/**
 * Articulated 2004 PS2 / RenderWare low-poly skater rig with vertex-snapped Lambert shading,
 * quilted puffer jacket silhouette, knees/boots/blades, and projected long winter-sun shadow.
 */
export function createSkaterRig(
  palette: SkaterPalette,
  textures: GameTextureSet,
  castShadow = true,
): SkaterRig {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const snap = 0.34;
  const dither = 0.14;
  const jacketMat = createPS2Material({ color: palette.jacket, snapStrength: snap, ditherStrength: dither });
  const trimMat = createPS2Material({ color: palette.jacketTrim, snapStrength: snap, ditherStrength: dither });
  const pantsMat = createPS2Material({ color: palette.pants, snapStrength: snap, ditherStrength: dither });
  const beanieMat = createPS2Material({ color: palette.beanie, snapStrength: snap, ditherStrength: dither });
  const scarfMat = createPS2Material({ color: palette.scarf, snapStrength: snap, ditherStrength: dither });
  const skinMat = createPS2Material({ color: palette.skin, snapStrength: snap, ditherStrength: dither });
  const bootMat = createPS2Material({ color: 0x27201b, snapStrength: snap, ditherStrength: dither });
  const bladeMat = createPS2Material({ color: 0xdce6ee, snapStrength: snap, ditherStrength: 0.08 });
  const gloveMat = createPS2Material({ color: 0x171a1f, snapStrength: snap, ditherStrength: dither });

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.15, 0.13, 8), pantsMat);
  pelvis.scale.set(1.02, 1, 0.65);
  pelvis.position.set(0, 0.81, 0);
  pelvis.castShadow = castShadow;
  bodyPivot.add(pelvis);

  const torso = new THREE.Group();
  torso.position.set(0, 0.92, -0.015);
  bodyPivot.add(torso);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.205, 0.56, 9), jacketMat);
  chest.scale.set(1.14, 1, 0.74);
  chest.position.set(0, 0.28, 0);
  chest.castShadow = castShadow;
  torso.add(chest);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 6), jacketMat);
  shoulders.scale.set(1.22, 0.42, 0.72);
  shoulders.position.set(0, 0.53, 0);
  shoulders.castShadow = castShadow;
  torso.add(shoulders);

  for (const ry of [0.12, 0.25, 0.38, 0.48]) {
    const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.246, 0.242, 0.024, 9), trimMat);
    seam.scale.set(1.13, 1, 0.75);
    seam.position.set(0, ry, 0);
    torso.add(seam);
  }

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.17, 0.11, 8), scarfMat);
  collar.position.set(0, 0.58, 0);
  torso.add(collar);

  const head = new THREE.Group();
  head.position.set(0, 0.63, 0.01);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.138, 8, 7), skinMat);
  cranium.scale.set(0.94, 1.05, 0.96);
  cranium.position.set(0, 0.12, -0.01);
  cranium.castShadow = castShadow;
  head.add(cranium);

  const beanieCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.148, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65),
    beanieMat,
  );
  beanieCrown.scale.set(0.98, 1.12, 1.04);
  beanieCrown.position.set(0, 0.15, 0.008);
  beanieCrown.castShadow = castShadow;
  head.add(beanieCrown);

  const beanieCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.148, 0.075, 8), beanieMat);
  beanieCuff.position.set(0, 0.13, 0.012);
  head.add(beanieCuff);

  if (palette.beanieStripe !== undefined) {
    const stripeMat = createPS2Material({ color: palette.beanieStripe, snapStrength: snap, ditherStrength: dither });
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.15, 0.036, 8), stripeMat);
    stripe.position.set(0, 0.18, 0.01);
    head.add(stripe);
  }

  const makeArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.285, 0.5, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.3, 7), jacketMat);
    upper.position.set(side * 0.025, -0.14, 0);
    upper.rotation.z = side * 0.14;
    upper.castShadow = castShadow;
    armPivot.add(upper);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.044, 0.27, 7), jacketMat);
    lower.position.set(side * 0.055, -0.37, -0.05);
    lower.rotation.x = 0.34;
    lower.castShadow = castShadow;
    armPivot.add(lower);

    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.052, 6, 5), gloveMat);
    mitten.scale.set(0.9, 1.1, 1.2);
    mitten.position.set(side * 0.06, -0.52, -0.11);
    armPivot.add(mitten);

    torso.add(armPivot);
    return armPivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.12, 0.81, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.38, 7), pantsMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = castShadow;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.05, 0.33, 7), pantsMat);
    shin.position.set(0, -0.15, 0.01);
    shin.castShadow = castShadow;
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.115, 0.24), bootMat);
    boot.position.set(0, -0.325, -0.04);
    boot.castShadow = castShadow;
    knee.add(boot);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.044, 0.35), bladeMat);
    blade.position.set(0, -0.402, -0.055);
    knee.add(blade);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const left = makeLeg(-1);
  const right = makeLeg(1);
  const shadowDisc = addShadowDisc(group, textures.contactShadow, 0.52);
  const longShadow = addLongSunShadow(group, 1.48, 3.9, 0.014, 0.78, textures.skaterShadow);

  return {
    group,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg: left.hip,
    rightLeg: right.hip,
    leftKnee: left.knee,
    rightKnee: right.knee,
    jacketMat,
    shadowDisc,
    longShadow,
  };
}

export function animateSkaterRig(
  rig: SkaterRig,
  phase: number,
  lean: number,
  crouch: number,
  strideKick: number,
  strideSide: -1 | 1,
  wipeoutProgress = 0,
): void {
  if (wipeoutProgress > 0) {
    rig.bodyPivot.position.y = Math.max(-0.55, -wipeoutProgress * 0.65);
    rig.bodyPivot.rotation.x = -wipeoutProgress * 1.25;
    rig.bodyPivot.rotation.z = wipeoutProgress * 0.9;
    rig.leftArm.rotation.x = -1.2;
    rig.rightArm.rotation.x = -0.8;
    rig.leftLeg.rotation.x = 0.6;
    rig.rightLeg.rotation.x = -0.5;
    rig.leftKnee.rotation.x = 0.25;
    rig.rightKnee.rotation.x = 0.25;
    return;
  }

  const s = Math.sin(phase);
  const kickBoost = strideKick * 0.44;

  rig.bodyPivot.position.y = -0.04 - crouch * 0.36 - Math.abs(s) * 0.035;
  rig.bodyPivot.rotation.z = lean;
  rig.bodyPivot.rotation.x = 0;

  rig.torso.rotation.x = -0.26 - crouch * 0.92 - strideKick * 0.14;
  rig.torso.rotation.y = s * 0.16 * (1 - crouch * 0.72);
  rig.head.rotation.x = 0.12 + crouch * 0.56;

  const armSwing = (s * 0.72 + kickBoost * strideSide) * (1 - crouch * 0.78);
  rig.leftArm.rotation.x = -armSwing - crouch * 0.68;
  rig.rightArm.rotation.x = armSwing - crouch * 0.68;
  rig.leftArm.rotation.z = 0.18 + Math.max(0, -s) * 0.16 + crouch * 0.2;
  rig.rightArm.rotation.z = -0.18 - Math.max(0, s) * 0.16 - crouch * 0.2;

  const legSwing = (s * 0.48 + kickBoost * strideSide) * (1 - crouch * 0.42);
  rig.leftLeg.rotation.x = 0.24 + legSwing + crouch * 0.56;
  rig.rightLeg.rotation.x = 0.24 - legSwing + crouch * 0.56;
  rig.leftKnee.rotation.x = -0.28 - Math.max(0, legSwing) * 0.35 - crouch * 0.68;
  rig.rightKnee.rotation.x = -0.28 - Math.max(0, -legSwing) * 0.35 - crouch * 0.68;

  rig.leftLeg.rotation.z = Math.max(0, -s) * 0.28 + (strideSide < 0 ? kickBoost * 0.42 : 0);
  rig.rightLeg.rotation.z = -Math.max(0, s) * 0.28 - (strideSide > 0 ? kickBoost * 0.42 : 0);

  rig.longShadow.scale.set(1, 1 - crouch * 0.34, 1);
}

/**
 * Iconic Giethoorn Dutch farmhouses — thatched-roof boerderij & gabled brick cottages
 * rendered with PS2 RenderWare NearestFilter pixelated textures & subtle vertex snapping.
 */
export function createDutchCottage(
  textures: GameTextureSet,
  variant: number,
  facingSign: -1 | 1,
): THREE.Group {
  const group = new THREE.Group();
  const isGabledHouse = variant % 3 === 2;

  const w = isGabledHouse ? 6.4 : 6.8 + (variant % 2) * 1.1;
  const d = isGabledHouse ? 7.8 : 9.4 + ((variant >> 1) % 2) * 1.4;
  const wallH = isGabledHouse ? 3.2 : 2.55;

  const snap = 0.42;
  const dither = 0.14;
  const brickMat = createPS2Material({
    map: textures.brick,
    bumpMap: textures.brickBump,
    bumpScale: 0.025,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const thatchMat = createPS2Material({
    map: textures.thatch,
    bumpMap: textures.thatchBump,
    bumpScale: 0.035,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.018,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const woodMat = createPS2Material({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.024,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const winMat = createPS2Material({
    map: variant % 3 === 1 ? textures.windowGreen : textures.windowRed,
    snapStrength: snap,
    ditherStrength: dither,
  });
  const whiteTrimMat = createPS2Material({ color: 0xe6e1d6, snapStrength: snap, ditherStrength: dither });
  const darkSlateRoofMat = createPS2Material({ color: 0x45403d, snapStrength: snap, ditherStrength: dither });
  const hedgeMat = createPS2Material({ map: textures.hedge, snapStrength: snap, ditherStrength: dither });

  // Main brick masonry walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), brickMat);
  walls.position.set(0, wallH / 2, 0);
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  const snowBase = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.28, d + 0.4), snowMat);
  snowBase.position.set(0, 0.14, 0);
  group.add(snowBase);

  if (isGabledHouse) {
    const gableH = 3.1;
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-d / 2, 0);
    gableShape.lineTo(d / 2, 0);
    gableShape.lineTo(0, gableH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: w, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-w / 2, wallH, 0);
    const gableBrick = new THREE.Mesh(gableGeo, brickMat);
    gableBrick.castShadow = true;
    group.add(gableBrick);

    const slopeLen = Math.hypot(d / 2 + 0.45, gableH + 0.25);
    const slopeAngle = Math.atan2(gableH, d / 2);
    for (const side of [-1, 1]) {
      const roofSlope = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.85, 0.22, slopeLen),
        darkSlateRoofMat,
      );
      roofSlope.position.set(0, wallH + gableH / 2 + 0.08, side * (d / 4 + 0.1));
      roofSlope.rotation.x = side * slopeAngle;
      roofSlope.castShadow = true;
      group.add(roofSlope);

      const roofSnow = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.65, 0.08, slopeLen * 0.92),
        snowMat,
      );
      roofSnow.position.set(0, wallH + gableH / 2 + 0.21, side * (d / 4 + 0.1));
      roofSnow.rotation.x = side * slopeAngle;
      group.add(roofSnow);
    }

    const atticWin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 1.15), winMat);
    atticWin.position.set(facingSign * (w / 2 + 0.04), wallH + 1.15, 0);
    group.add(atticWin);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.4, 0.68), brickMat);
    chimney.position.set(-facingSign * 0.7, wallH + gableH + 0.25, 0);
    chimney.castShadow = true;
    group.add(chimney);
  } else {
    const roofH = 3.45;
    const roofGeo = new THREE.CylinderGeometry(0.9, Math.max(w, d) * 0.74, roofH, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, thatchMat);
    roof.scale.set((w + 1.45) / (Math.max(w, d) * 1.02), 1, (d + 1.45) / (Math.max(w, d) * 1.02));
    roof.position.set(0, wallH + roofH / 2 - 0.28, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, d * 0.44), snowMat);
    ridge.position.set(0, wallH + roofH - 0.24, 0);
    group.add(ridge);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.4, 0.68), brickMat);
    chimney.position.set(-facingSign * 0.55, wallH + roofH - 0.3, -d * 0.16);
    chimney.castShadow = true;
    group.add(chimney);
    const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.82), snowMat);
    chimneyCap.position.set(-facingSign * 0.55, wallH + roofH + 0.42, -d * 0.16);
    group.add(chimneyCap);

    // Signature Giethoorn triangular white dormer window
    const dormer = new THREE.Group();
    dormer.position.set(facingSign * (w * 0.36), wallH + 0.98, 0);
    const dormerBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.86, 1.75), whiteTrimMat);
    dormer.add(dormerBody);
    const dormerGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.54, 1.24),
      createPS2Material({ color: 0x2a3642, snapStrength: snap, ditherStrength: dither }),
    );
    dormerGlass.position.set(facingSign * 0.53, 0, 0);
    dormer.add(dormerGlass);
    const dormerRoof = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.68, 4), thatchMat);
    dormerRoof.rotation.y = Math.PI / 4;
    dormerRoof.position.set(0, 0.72, 0);
    dormer.add(dormerRoof);
    group.add(dormer);
  }

  // Shuttered multi-pane farmhouse windows along canal facade
  const faceX = facingSign * (w / 2 + 0.04);
  for (const wz of [-d * 0.28, d * 0.26]) {
    const winPlane = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.38, 1.68), winMat);
    winPlane.position.set(faceX, 1.42, wz);
    group.add(winPlane);
  }

  // Shuttered window on the approaching +Z end gable wall so head-on approaches show Dutch shutters!
  const endWin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.36, 0.09), winMat);
  endWin.position.set(facingSign * (w * 0.14), 1.42, d / 2 + 0.04);
  group.add(endWin);

  // Front wooden Dutch door with white casing
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.92, 1.08), whiteTrimMat);
  doorFrame.position.set(faceX, 0.96, 0);
  group.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.8, 0.9), woodMat);
  door.position.set(faceX + facingSign * 0.02, 0.9, 0);
  group.add(door);

  // Trimmed winter garden hedge + snowy garden boulders
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.88, d * 0.88), hedgeMat);
  hedge.position.set(facingSign * (w / 2 + 1.45), 0.44, 0);
  hedge.castShadow = true;
  hedge.receiveShadow = true;
  group.add(hedge);

  const rockMat = createPS2Material({ color: 0x625d58, snapStrength: snap, ditherStrength: dither });
  for (const [rz, scale] of [
    [d * 0.34, 1.0],
    [-d * 0.36, 0.72],
  ] as const) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * scale, 1), rockMat);
    rock.scale.set(1.2, 0.78, 1.0);
    rock.position.set(facingSign * (w / 2 + 2.25), 0.34 * scale, rz);
    rock.castShadow = true;
    group.add(rock);

    const rockSnow = new THREE.Mesh(new THREE.SphereGeometry(0.46 * scale, 6, 5), snowMat);
    rockSnow.scale.set(1.15, 0.42, 0.95);
    rockSnow.position.set(facingSign * (w / 2 + 2.25), 0.62 * scale, rz);
    group.add(rockSnow);
  }

  // Warm vintage canal-side Dutch lantern post (blooms softly on GPU EffectComposer!)
  if (variant % 2 === 0) {
    const lanternGroup = new THREE.Group();
    lanternGroup.position.set(facingSign * (w / 2 + 2.85), 0, -d * 0.44);
    const postMat = createPS2Material({ color: 0x1e2226, snapStrength: snap, ditherStrength: dither });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.75, 6), postMat);
    post.position.y = 1.37;
    post.castShadow = true;
    lanternGroup.add(post);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.12, 0.34, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff0ba }),
    );
    glass.position.y = 2.85;
    lanternGroup.add(glass);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 6), postMat);
    cap.position.y = 3.1;
    lanternGroup.add(cap);
    group.add(lanternGroup);
  }

  return group;
}

/**
 * Organic multi-segment bare winter deciduous tree with curved tapered trunk,
 * natural forked limbs, fine upper branches, and PS2 pixelated bark.
 */
export function createWinterTree(
  textures: GameTextureSet,
  seed: number,
  onRightBank = true,
): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.42;
  const barkMat = createPS2Material({
    map: textures.bark,
    bumpMap: textures.barkBump,
    bumpScale: 0.03,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.018,
    snapStrength: snap,
    ditherStrength: 0.14,
  });

  const makeBranchGeo = (topR: number, botR: number, len: number, segs: number) => {
    const geo = new THREE.CylinderGeometry(topR, botR, len, segs);
    geo.translate(0, len * 0.5, 0);
    return geo;
  };

  const lowerH = 2.4 + (seed % 3) * 0.45;
  const upperH = 2.2 + ((seed + 1) % 3) * 0.42;
  const leanX = ((seed % 2) === 0 ? 1 : -1) * 0.055;
  const leanZ = (((seed >> 1) % 2) === 0 ? 1 : -1) * 0.04;

  const lowerTrunk = new THREE.Mesh(makeBranchGeo(0.25, 0.4, lowerH, 7), barkMat);
  lowerTrunk.rotation.set(leanZ, 0, leanX);
  lowerTrunk.castShadow = true;
  lowerTrunk.receiveShadow = true;
  group.add(lowerTrunk);

  const collar = new THREE.Mesh(new THREE.SphereGeometry(0.68, 7, 5), snowMat);
  collar.scale.set(1.1, 0.36, 1.1);
  collar.position.y = 0.08;
  group.add(collar);

  const upperPivot = new THREE.Group();
  upperPivot.position.set(
    -Math.sin(leanX) * lowerH,
    Math.cos(leanX) * lowerH - 0.08,
    Math.sin(leanZ) * lowerH,
  );
  upperPivot.rotation.set(-leanZ * 0.7, 0, -leanX * 0.65);
  group.add(upperPivot);

  const upperTrunk = new THREE.Mesh(makeBranchGeo(0.18, 0.255, upperH, 7), barkMat);
  upperTrunk.castShadow = true;
  upperPivot.add(upperTrunk);

  // Distinct forked winter tree shadow sweeping diagonally across the canal ice (right bank) or snow bank (left bank)
  addLongSunShadow(
    group,
    3.6,
    13.2,
    onRightBank ? -0.342 : 0.38,
    onRightBank ? 0.66 : 0.48,
    textures.treeShadow,
  );

  const forkCount = 4;
  for (let i = 0; i < forkCount; i++) {
    const yaw = (i / forkCount) * Math.PI * 2 + seed * 1.1;
    const primaryLen = 2.45 + ((seed + i) % 3) * 0.58;
    const primaryPivot = new THREE.Group();
    primaryPivot.position.y = upperH * (0.72 + (i % 2) * 0.24);
    primaryPivot.rotation.y = yaw;
    primaryPivot.rotation.z = 0.32 + (i % 3) * 0.11;

    const primaryMesh = new THREE.Mesh(makeBranchGeo(0.095, 0.175, primaryLen, 5), barkMat);
    primaryMesh.castShadow = true;
    primaryPivot.add(primaryMesh);

    for (const subSide of [-1, 1]) {
      const subLen = primaryLen * (0.62 + ((seed + i + (subSide > 0 ? 1 : 0)) % 2) * 0.18);
      const subPivot = new THREE.Group();
      subPivot.position.y = primaryLen - 0.08;
      subPivot.rotation.z = subSide * (0.34 + (i % 2) * 0.1);
      subPivot.rotation.x = subSide * 0.2;

      const subMesh = new THREE.Mesh(makeBranchGeo(0.042, 0.092, subLen, 5), barkMat);
      subMesh.castShadow = true;
      subPivot.add(subMesh);

      const twigLen = subLen * 0.58;
      const twigPivot = new THREE.Group();
      twigPivot.position.y = subLen - 0.05;
      twigPivot.rotation.z = -subSide * 0.36;
      twigPivot.rotation.x = 0.18;
      const twigMesh = new THREE.Mesh(makeBranchGeo(0.018, 0.04, twigLen, 4), barkMat);
      twigPivot.add(twigMesh);
      subPivot.add(twigPivot);

      primaryPivot.add(subPivot);
    }

    upperPivot.add(primaryPivot);
  }

  return group;
}

/**
 * Low winter canal-bank shrubs, reeds & dark frozen twigs poking through the snowy bank edge.
 */
export function createBankShrubCluster(textures: GameTextureSet, seed: number): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.72;
  const twigMat = createPS2Material({ color: 0x3b3127, snapStrength: snap, ditherStrength: 0.28 });
  const shrubMat = createPS2Material({ map: textures.hedge, snapStrength: snap, ditherStrength: 0.28 });
  const snowMat = createPS2Material({ map: textures.snow, snapStrength: snap, ditherStrength: 0.26 });

  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), shrubMat);
  bush.scale.set(1.3, 0.72, 1.5);
  bush.position.set(0, 0.32, 0);
  bush.castShadow = true;
  group.add(bush);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 6, 5), snowMat);
  cap.scale.set(1.2, 0.35, 1.35);
  cap.position.set(0, 0.58, 0);
  group.add(cap);

  for (let i = 0; i < 6; i++) {
    const h = 0.42 + ((seed + i) % 3) * 0.2;
    const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, h, 4), twigMat);
    reed.position.set(
      (((seed + i * 7) % 10) - 5) * 0.14,
      h * 0.45,
      (((seed + i * 13) % 10) - 5) * 0.32,
    );
    reed.rotation.z = (((seed + i) % 5) - 2) * 0.15;
    reed.rotation.x = (((seed + i * 3) % 5) - 2) * 0.12;
    group.add(reed);
  }

  return group;
}

/**
 * Giethoorn high wooden arched footbridge with weathered PS2 timber planks & cross-braced canal piers.
 */
export function createHighBridge(
  textures: GameTextureSet,
  pillarXs: number[],
): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.42;
  const woodMat = createPS2Material({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const darkWoodMat = createPS2Material({ color: 0x3b2d20, snapStrength: snap, ditherStrength: 0.14 });
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.018,
    snapStrength: snap,
    ditherStrength: 0.14,
  });

  const spanW = WORLD.CANAL_HALF_WIDTH * 2 + 1.4;
  const deckY = 3.08;
  const deckD = 2.65;

  const centerDeck = new THREE.Mesh(new THREE.BoxGeometry(spanW * 0.62, 0.34, deckD), woodMat);
  centerDeck.position.set(0, deckY, 0);
  centerDeck.castShadow = true;
  centerDeck.receiveShadow = true;
  group.add(centerDeck);

  // Diagonal low-sun cast shadow of bridge deck falling across the scratched ice
  const bridgeShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.CANAL_HALF_WIDTH * 2 - 0.1, deckD + 1.8),
    new THREE.MeshBasicMaterial({
      color: 0x1d2e40,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  bridgeShadow.rotation.x = -Math.PI / 2;
  bridgeShadow.position.set(-1.35, 0.014, 2.5);
  group.add(bridgeShadow);

  const deckSnow = new THREE.Mesh(new THREE.BoxGeometry(spanW * 0.62, 0.07, deckD - 0.24), snowMat);
  deckSnow.position.set(0, deckY + 0.2, 0);
  group.add(deckSnow);

  for (const side of [-1, 1]) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.3, deckD), woodMat);
    ramp.position.set(side * (spanW * 0.31 + 1.88), deckY - 1.05, 0);
    ramp.rotation.z = -side * 0.48;
    ramp.castShadow = true;
    group.add(ramp);

    for (const zOff of [-deckD / 2 + 0.14, deckD / 2 - 0.14]) {
      const bankPost = new THREE.Mesh(new THREE.BoxGeometry(0.32, deckY + 1.15, 0.32), darkWoodMat);
      bankPost.position.set(side * (WORLD.CANAL_HALF_WIDTH - 0.22), (deckY + 1.15) / 2, zOff);
      bankPost.castShadow = true;
      group.add(bankPost);
    }

    for (const zOff of [-deckD / 2 + 0.12, deckD / 2 - 0.12]) {
      const topRampRail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.13, 0.12), woodMat);
      topRampRail.position.set(side * (spanW * 0.31 + 1.88), deckY - 0.06, zOff);
      topRampRail.rotation.z = -side * 0.48;
      group.add(topRampRail);

      const midRampRail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.09, 0.1), woodMat);
      midRampRail.position.set(side * (spanW * 0.31 + 1.88), deckY - 0.52, zOff);
      midRampRail.rotation.z = -side * 0.48;
      group.add(midRampRail);
    }
  }

  for (const zOff of [-deckD / 2 + 0.12, deckD / 2 - 0.12]) {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(spanW * 0.64, 0.14, 0.14), woodMat);
    topRail.position.set(0, deckY + 1.08, zOff);
    topRail.castShadow = true;
    group.add(topRail);

    const midRail = new THREE.Mesh(new THREE.BoxGeometry(spanW * 0.64, 0.1, 0.1), woodMat);
    midRail.position.set(0, deckY + 0.58, zOff);
    group.add(midRail);

    for (let px = -3.4; px <= 3.41; px += 1.7) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.08, 0.14), darkWoodMat);
      post.position.set(px, deckY + 0.54, zOff);
      group.add(post);
    }
  }

  for (const px of pillarXs) {
    const pier = new THREE.Group();
    pier.position.set(px, 0, 0);

    for (const zOff of [-0.72, 0.72]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, deckY + 0.1, 0.4), darkWoodMat);
      post.position.set(0, deckY / 2, zOff);
      post.castShadow = true;
      pier.add(post);
    }
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 1.72), woodMat);
    brace.position.set(0, 1.48, 0);
    brace.rotation.x = 0.62;
    pier.add(brace);

    const iceBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 2.02), snowMat);
    iceBase.position.set(0, 0.07, 0);
    pier.add(iceBase);

    // Distinct long diagonal shadow cast by each bridge support pier across the ice
    addLongSunShadow(pier, 0.92, 6.2, 0.015, 0.32);

    group.add(pier);
  }

  return group;
}

/**
 * Low wooden Giethoorn footbridge requiring the skater to duck (clearance y = 1.24m).
 */
export function createLowBridge(textures: GameTextureSet): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.42;
  const woodMat = createPS2Material({
    map: textures.wood,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const darkWoodMat = createPS2Material({ color: 0x38291b, snapStrength: snap, ditherStrength: 0.14 });
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.018,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const signMat = createPS2Material({ map: textures.duckSign, snapStrength: 0.32, ditherStrength: 0.12 });

  const spanW = WORLD.CANAL_HALF_WIDTH * 2 + 2.8;
  const beamBottomY = WORLD.LOW_BRIDGE_CLEARANCE;
  const deckThickness = 0.42;
  const deckD = 2.45;
  const deckCenterY = beamBottomY + deckThickness / 2;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(spanW, deckThickness, deckD), woodMat);
  deck.position.set(0, deckCenterY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  const lowShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.CANAL_HALF_WIDTH * 2 - 0.1, deckD + 1.0),
    new THREE.MeshBasicMaterial({
      color: 0x1d2d3e,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  lowShadow.rotation.x = -Math.PI / 2;
  lowShadow.position.set(0, 0.014, 1.2);
  group.add(lowShadow);

  const snowTop = new THREE.Mesh(new THREE.BoxGeometry(spanW - 0.3, 0.08, deckD - 0.22), snowMat);
  snowTop.position.set(0, deckCenterY + deckThickness / 2 + 0.04, 0);
  group.add(snowTop);

  const dangerStripe = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD.CANAL_HALF_WIDTH * 2 - 0.6, 0.14, 0.08),
    createPS2Material({ color: 0xc23026, snapStrength: snap, ditherStrength: 0.22 }),
  );
  dangerStripe.position.set(0, beamBottomY + 0.09, deckD / 2 + 0.04);
  group.add(dangerStripe);

  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 0.12), signMat);
  signBoard.position.set(0, deckCenterY + 0.72, deckD / 2 + 0.08);
  group.add(signBoard);

  for (const zOff of [-deckD / 2 + 0.12, deckD / 2 - 0.12]) {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(spanW, 0.12, 0.12), woodMat);
    topRail.position.set(0, deckCenterY + 1.08, zOff);
    group.add(topRail);

    for (let px = -5.4; px <= 5.41; px += 2.7) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.16), darkWoodMat);
      post.position.set(px, deckCenterY + 0.56, zOff);
      group.add(post);
    }
  }

  for (const side of [-1, 1]) {
    for (const zOff of [-0.95, 0.95]) {
      const bankPier = new THREE.Mesh(new THREE.BoxGeometry(0.52, deckCenterY + 0.3, 0.52), darkWoodMat);
      bankPier.position.set(side * (WORLD.CANAL_HALF_WIDTH - 0.2), (deckCenterY + 0.3) / 2, zOff);
      bankPier.castShadow = true;
      group.add(bankPier);
    }
  }

  return group;
}

/**
 * Windblown natural snowdrift jutting onto the canal ice from the bank.
 */
export function createSnowdrift(
  textures: GameTextureSet,
  width: number,
  depth: number,
): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.42;
  const snowMat = createPS2Material({
    map: textures.snow,
    bumpMap: textures.snowBump,
    bumpScale: 0.025,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const iceCrustMat = createPS2Material({ color: 0xb4c6d6, snapStrength: snap, ditherStrength: 0.14 });

  const mainMound = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), snowMat);
  mainMound.scale.set(width * 0.54, 0.72, depth * 0.44);
  mainMound.position.set(0, 0.34, 0);
  mainMound.castShadow = true;
  mainMound.receiveShadow = true;
  group.add(mainMound);

  const subMoundA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), snowMat);
  subMoundA.scale.set(width * 0.38, 0.52, depth * 0.34);
  subMoundA.position.set(-width * 0.18, 0.22, depth * 0.22);
  subMoundA.castShadow = true;
  group.add(subMoundA);

  const subMoundB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 1), iceCrustMat);
  subMoundB.scale.set(width * 0.34, 0.38, depth * 0.32);
  subMoundB.position.set(width * 0.16, 0.18, -depth * 0.2);
  group.add(subMoundB);

  return group;
}

/**
 * Open-water 'wak' (dark unfrozen ice crack/hole) with jagged white ice rim shards
 * and traditional Dutch red-and-white wooden warning stakes flanking each side.
 */
export function createIceCrack(
  textures: GameTextureSet,
  width: number,
  depth: number,
): THREE.Group {
  const group = new THREE.Group();
  const snap = 0.38;

  const darkWaterMat = new THREE.MeshBasicMaterial({
    color: 0x0d1c29,
  });
  const rimIceMat = createPS2Material({
    map: textures.snow,
    color: 0xdcebf7,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const stakeWoodMat = createPS2Material({
    color: 0x4c3726,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const redBandMat = createPS2Material({
    color: 0xc82b24,
    snapStrength: snap,
    ditherStrength: 0.14,
  });
  const whiteBandMat = createPS2Material({
    color: 0xf2f4f7,
    snapStrength: snap,
    ditherStrength: 0.14,
  });

  // Irregular jagged polygonal dark-water opening flush on the ice surface (y = 0.014)
  const holeShape = new THREE.Shape();
  const pts = 10;
  for (let i = 0; i < pts; i++) {
    const ang = (i / pts) * Math.PI * 2;
    const jitter = i % 2 === 0 ? 1.0 : 0.78;
    const px = Math.cos(ang) * (width * 0.48) * jitter;
    const py = Math.sin(ang) * (depth * 0.46) * jitter;
    if (i === 0) holeShape.moveTo(px, py);
    else holeShape.lineTo(px, py);
  }
  holeShape.closePath();

  const holeGeo = new THREE.ShapeGeometry(holeShape);
  holeGeo.rotateX(-Math.PI / 2);
  const holeMesh = new THREE.Mesh(holeGeo, darkWaterMat);
  holeMesh.position.y = 0.014;
  group.add(holeMesh);

  // Broken frosted ice chunks ringing the dark wak edge
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.2;
    const rx = Math.cos(ang) * (width * 0.47);
    const rz = Math.sin(ang) * (depth * 0.44);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.46), rimIceMat);
    slab.position.set(rx, 0.055, rz);
    slab.rotation.set((i % 2 ? 0.12 : -0.1), ang + 0.4, 0.08);
    group.add(slab);
  }

  // Pair of traditional Dutch red/white warning stakes ('wak-baken') flanking the hazard
  for (const side of [-1, 1]) {
    const sx = side * (width * 0.52);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 1.45, 5), stakeWoodMat);
    post.position.set(sx, 0.72, 0);
    post.rotation.z = -side * 0.08;
    post.castShadow = true;
    group.add(post);

    const redTop = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.28, 6), redBandMat);
    redTop.position.set(sx + side * 0.03, 1.24, 0);
    redTop.rotation.z = -side * 0.08;
    group.add(redTop);

    const whiteMid = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.22, 6), whiteBandMat);
    whiteMid.position.set(sx + side * 0.015, 0.99, 0);
    whiteMid.rotation.z = -side * 0.08;
    group.add(whiteMid);
  }

  return group;
}

export interface MugVisual {
  group: THREE.Group;
  mugBody: THREE.Group;
  steamPuffs: THREE.Mesh[];
}

/**
 * Collectible warm steaming 'Koek en Zopie' ceramic mug.
 */
export function createKoekEnZopieMug(textures: GameTextureSet): MugVisual {
  const group = new THREE.Group();
  const mugBody = new THREE.Group();
  mugBody.position.y = 0.78;
  group.add(mugBody);

  const snap = 0.55;
  const mugMat = createPS2Material({ color: 0xc23e24, snapStrength: snap, ditherStrength: 0.22 });
  const rimMat = createPS2Material({ color: 0xf4ead8, snapStrength: snap, ditherStrength: 0.22 });
  const cocoaMat = createPS2Material({ color: 0x452314, snapStrength: snap, ditherStrength: 0.22 });
  const glowRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd278,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
  });

  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 0.5, 9), mugMat);
  cup.castShadow = true;
  mugBody.add(cup);

  const creamBand = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.28, 0.11, 9), rimMat);
  creamBand.position.y = 0.16;
  mugBody.add(creamBand);

  const cocoa = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 9), cocoaMat);
  cocoa.position.y = 0.24;
  mugBody.add(cocoa);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.036, 5, 9, Math.PI), rimMat);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.27, 0.0, 0);
  mugBody.add(handle);

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 14), glowRingMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);

  addShadowDisc(group, textures.contactShadow, 0.42);

  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.64,
  });
  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 0), steamMat);
    puff.position.set((i - 1) * 0.08, 1.15 + i * 0.22, 0);
    group.add(puff);
    steamPuffs.push(puff);
  }

  return { group, mugBody, steamPuffs };
}

/**
 * Ambient low-poly villager sitting on the wooden canal edge lacing skates.
 */
export function createBankBystander(variant: number, facingSign: -1 | 1): THREE.Group {
  const group = new THREE.Group();
  const pal = AI_SKATER_PALETTES[variant % AI_SKATER_PALETTES.length];
  const snap = 0.65;
  const coatMat = createPS2Material({ color: pal.jacket, snapStrength: snap, ditherStrength: 0.26 });
  const pantsMat = createPS2Material({ color: pal.pants, snapStrength: snap, ditherStrength: 0.26 });
  const hatMat = createPS2Material({ color: pal.beanie, snapStrength: snap, ditherStrength: 0.26 });
  const skinMat = createPS2Material({ color: pal.skin, snapStrength: snap, ditherStrength: 0.26 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.52, 7), coatMat);
  torso.scale.set(1.05, 1, 0.8);
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 7, 6), skinMat);
  head.position.set(0, 0.99, 0);
  group.add(head);

  const hat = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.65),
    hatMat,
  );
  hat.position.set(0, 1.03, 0);
  group.add(hat);

  for (const lz of [-0.1, 0.1]) {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.36, 6), pantsMat);
    thigh.rotation.z = Math.PI / 2;
    thigh.position.set(facingSign * 0.22, 0.36, lz);
    group.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.38, 6), pantsMat);
    shin.position.set(facingSign * 0.4, 0.18, lz);
    group.add(shin);
  }

  return group;
}
