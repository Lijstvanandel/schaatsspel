import * as THREE from 'three';

export interface GameTextureSet {
  ice: THREE.CanvasTexture;
  iceBump: THREE.CanvasTexture;
  snow: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  thatch: THREE.CanvasTexture;
  thatchBump: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  windowRed: THREE.CanvasTexture;
  windowGreen: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  hedge: THREE.CanvasTexture;
  duckSign: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  skaterShadow: THREE.CanvasTexture;
  treeShadow: THREE.CanvasTexture;
  iceScuff: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Deterministic Mulberry32 PRNG for repeatable 2004 PS2 RenderWare procedural textures */
function createTexRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Clean 2004 PS2 / RenderWare bilinear mipmapped texture sampling with anisotropic filtering.
 * Avoids harsh blocky pixel speckles while retaining warm, cohesive mid-2000s painted surface grit.
 */
function finalizeTexture(
  canvas: HTMLCanvasElement,
  {
    repeatX = 1,
    repeatY = 1,
    clamp = false,
    isColor = true,
    anisotropy = 4,
  }: {
    repeatX?: number;
    repeatY?: number;
    clamp?: boolean;
    isColor?: boolean;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Smooth 512x512 frozen Dutch canal ice with delicate crisscrossing skate-blade carvings
 * and subtle bump relief (matches the reference skating video cleanly without blocky noise).
 */
function createScratchedIceMaps(anisotropy: number): {
  ice: THREE.CanvasTexture;
  iceBump: THREE.CanvasTexture;
} {
  const size = 512;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200411);

  // Smooth cool blue-grey frozen canal ice base
  ctx.fillStyle = '#92a5b1';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft cloudy subsurface ice depth pockets (no harsh squares)
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 22 + rand() * 64;
    const isLight = rand() > 0.48;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size;
        const py = y + oy * size;
        if (px + rad < 0 || px - rad > size || py + rad < 0 || py - rad > size) continue;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        if (isLight) {
          g.addColorStop(0, 'rgba(196, 210, 220, 0.16)');
          g.addColorStop(1, 'rgba(196, 210, 220, 0)');
        } else {
          g.addColorStop(0, 'rgba(104, 124, 138, 0.18)');
          g.addColorStop(1, 'rgba(104, 124, 138, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const drawTiledArc = (
    targetCtx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    strokeStyle: string,
    lineWidth: number,
  ) => {
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = lineWidth;
    targetCtx.lineCap = 'round';
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const sx = ox * size;
        const sy = oy * size;
        targetCtx.beginPath();
        targetCtx.moveTo(x0 + sx, y0 + sy);
        targetCtx.quadraticCurveTo(cx + sx, cy + sy, x1 + sx, y1 + sy);
        targetCtx.stroke();
      }
    }
  };

  // Subtle dark deep frozen fractures
  for (let i = 0; i < 18; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const dx = (rand() - 0.5) * 140;
    const dy = 70 + rand() * 140;
    const cx = x0 + dx * 0.5 + (rand() - 0.5) * 48;
    const cy = y0 + dy * 0.5 + (rand() - 0.5) * 32;
    drawTiledArc(ctx, x0, y0, cx, cy, x0 + dx, y0 + dy, 'rgba(68, 86, 100, 0.22)', 1.1);
    drawTiledArc(bCtx, x0, y0, cx, cy, x0 + dx, y0 + dy, 'rgba(54, 54, 54, 0.42)', 1.3);
  }

  // Fine crisscrossing frosted skate-blade carvings across the frozen canal
  for (let i = 0; i < 360; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const len = 48 + rand() * 155;
    const angle = -Math.PI * 0.5 + (rand() - 0.5) * 1.4;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const bend = (rand() - 0.5) * 48;
    const cx = (x0 + x1) * 0.5 + bend;
    const cy = (y0 + y1) * 0.5 + (rand() - 0.5) * 22;

    const alpha = 0.14 + rand() * 0.34;
    const lw = 0.65 + rand() * 1.1;
    drawTiledArc(ctx, x0, y0, cx, cy, x1, y1, `rgba(236, 244, 250, ${alpha.toFixed(2)})`, lw);
    drawTiledArc(
      bCtx,
      x0,
      y0,
      cx,
      cy,
      x1,
      y1,
      `rgba(182, 182, 182, ${(alpha * 0.72).toFixed(2)})`,
      lw,
    );
  }

  // Soft frosted snow dust gathered gently along left & right bank margins
  const leftEdge = ctx.createLinearGradient(0, 0, 52, 0);
  leftEdge.addColorStop(0, 'rgba(226, 234, 240, 0.52)');
  leftEdge.addColorStop(1, 'rgba(226, 234, 240, 0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, 52, size);

  const rightEdge = ctx.createLinearGradient(size, 0, size - 52, 0);
  rightEdge.addColorStop(0, 'rgba(226, 234, 240, 0.52)');
  rightEdge.addColorStop(1, 'rgba(226, 234, 240, 0)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(size - 52, 0, 52, size);

  const repeatX = 1.4;
  const repeatY = 23;
  return {
    ice: finalizeTexture(cColor, { repeatX, repeatY, isColor: true, anisotropy }),
    iceBump: finalizeTexture(cBump, { repeatX, repeatY, isColor: false, anisotropy }),
  };
}

/** Clean, cohesive windblown snow blanket with gentle undulations and zero noisy speckles */
function createSnowMaps(anisotropy: number): {
  snow: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200412);

  ctx.fillStyle = '#dde5ec';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Smooth overlapping snow-drift pillow gradients (seamless 9-tile wrap)
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 28 + rand() * 58;
    const ry = 18 + rand() * 34;
    const light = rand() > 0.45;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size;
        const py = y + oy * size;
        if (px + rx < 0 || px - rx > size || py + ry < 0 || py - ry > size) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
        g.addColorStop(0, light ? 'rgba(248, 251, 254, 0.24)' : 'rgba(184, 198, 212, 0.2)');
        g.addColorStop(1, 'rgba(220, 228, 236, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        bCtx.save();
        bCtx.translate(px, py);
        bCtx.scale(1, ry / rx);
        const bg = bCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
        bg.addColorStop(0, light ? 'rgba(165, 165, 165, 0.24)' : 'rgba(92, 92, 92, 0.22)');
        bg.addColorStop(1, 'rgba(128, 128, 128, 0)');
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.arc(0, 0, rx, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.restore();
      }
    }
  }

  return {
    snow: finalizeTexture(cColor, { repeatX: 2, repeatY: 22, isColor: true, anisotropy }),
    snowBump: finalizeTexture(cBump, { repeatX: 2, repeatY: 22, isColor: false, anisotropy }),
  };
}

/** Smooth cohesive Dutch weathered reed thatch roof with subtle horizontal layering & frost ridge */
function createThatchMaps(anisotropy: number): {
  thatch: THREE.CanvasTexture;
  thatchBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200413);

  // Smooth top-to-bottom weathered reed tonal gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, '#857862');
  baseGrad.addColorStop(0.5, '#726450');
  baseGrad.addColorStop(1, '#5d503e');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft combed vertical reed strands (blended tones, no harsh dark dots)
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 14 + rand() * 28;
    const tone = rand();
    ctx.strokeStyle =
      tone < 0.32
        ? 'rgba(84, 72, 56, 0.34)'
        : tone < 0.68
          ? 'rgba(132, 118, 98, 0.34)'
          : 'rgba(154, 140, 118, 0.28)';
    ctx.lineWidth = 1.2 + rand() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 2, y + len);
    ctx.stroke();

    bCtx.strokeStyle = tone > 0.5 ? 'rgba(164, 164, 164, 0.34)' : 'rgba(90, 90, 90, 0.34)';
    bCtx.lineWidth = 1.4;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x, y + len);
    bCtx.stroke();
  }

  // Subtle horizontal thatched layering shadows
  for (let y = 32; y < size; y += 44) {
    const courseGrad = ctx.createLinearGradient(0, y - 4, 0, y + 6);
    courseGrad.addColorStop(0, 'rgba(46, 38, 28, 0)');
    courseGrad.addColorStop(0.45, 'rgba(46, 38, 28, 0.22)');
    courseGrad.addColorStop(1, 'rgba(46, 38, 28, 0)');
    ctx.fillStyle = courseGrad;
    ctx.fillRect(0, y - 4, size, 10);
  }

  // Soft frost settling near roof ridge
  const snowGrad = ctx.createLinearGradient(0, 0, 0, 56);
  snowGrad.addColorStop(0, 'rgba(228, 236, 242, 0.84)');
  snowGrad.addColorStop(0.55, 'rgba(222, 230, 236, 0.28)');
  snowGrad.addColorStop(1, 'rgba(222, 230, 236, 0)');
  ctx.fillStyle = snowGrad;
  ctx.fillRect(0, 0, size, 56);

  return {
    thatch: finalizeTexture(cColor, { repeatX: 2, repeatY: 1, isColor: true, anisotropy }),
    thatchBump: finalizeTexture(cBump, { repeatX: 2, repeatY: 1, isColor: false, anisotropy }),
  };
}

/** Clean weathered historic Dutch brickwork with muted mortar & gentle bump relief */
function createBrickMaps(anisotropy: number): {
  brick: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200414);

  // Soft warm-grey historic lime mortar
  ctx.fillStyle = '#978f86';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#565656';
  bCtx.fillRect(0, 0, size, size);

  const brickH = 14;
  const brickW = 32;
  for (let row = 0; row < Math.ceil(size / brickH); row++) {
    const y = row * brickH;
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < Math.ceil(size / brickW) + 1; col++) {
      const x = col * brickW + offset;
      const r = rand();
      ctx.fillStyle =
        r < 0.28
          ? '#764336'
          : r < 0.58
            ? '#844c3d'
            : r < 0.82
              ? '#6b3b30'
              : '#8f5544';
      ctx.fillRect(x + 1.5, y + 1.5, brickW - 2.6, brickH - 2.6);

      // Soft top highlight bevel on brick course
      ctx.fillStyle = 'rgba(230, 212, 198, 0.08)';
      ctx.fillRect(x + 2, y + 2, brickW - 3.6, 3);

      bCtx.fillStyle = '#bebebe';
      bCtx.fillRect(x + 1.5, y + 1.5, brickW - 2.6, brickH - 2.6);
    }
  }

  // Gentle foundation dampness & subtle eave shadow at top
  const damp = ctx.createLinearGradient(0, size - 44, 0, size);
  damp.addColorStop(0, 'rgba(42, 36, 32, 0)');
  damp.addColorStop(1, 'rgba(42, 36, 32, 0.28)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, size - 44, size, 44);

  return {
    brick: finalizeTexture(cColor, { repeatX: 2.0, repeatY: 1.15, isColor: true, anisotropy }),
    brickBump: finalizeTexture(cBump, { repeatX: 2.0, repeatY: 1.15, isColor: false, anisotropy }),
  };
}

/** Iconic Giethoorn Dutch shuttered farmhouse window (smooth 128x128 RenderWare texture) */
function createShutteredWindowTexture(
  shutterPrimary: string,
  shutterSecondary: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);

  ctx.fillStyle = '#794638';
  ctx.fillRect(0, 0, size, size);

  const drawShutter = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = shutterPrimary;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = shutterSecondary;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 3);
    ctx.lineTo(x + w - 2, y + 3);
    ctx.lineTo(x + w / 2, y + h / 2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x + 2, y + h - 3);
    ctx.lineTo(x + w - 2, y + h - 3);
    ctx.lineTo(x + w / 2, y + h / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#332018';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };

  drawShutter(6, 12, 28, 102);
  drawShutter(94, 12, 28, 102);

  // Cream-white wooden window casing
  ctx.fillStyle = '#ece7dc';
  ctx.fillRect(34, 12, 60, 102);

  // Cool winter window glass with warm candlelit room depth
  const glassGrad = ctx.createLinearGradient(39, 17, 89, 108);
  glassGrad.addColorStop(0, '#2a3947');
  glassGrad.addColorStop(0.55, '#424940');
  glassGrad.addColorStop(1, '#846844');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(39, 17, 50, 92);

  // White multi-pane Dutch mullions
  ctx.fillStyle = '#ece7dc';
  ctx.fillRect(62, 17, 4, 92);
  ctx.fillRect(39, 46, 50, 4);
  ctx.fillRect(39, 78, 50, 4);

  // Soft snow sill along bottom ledge
  ctx.fillStyle = '#e6eef4';
  ctx.fillRect(28, 111, 72, 9);

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy });
}

/** Smooth weathered dark Dutch oak bridge timber planks with subtle woodgrain relief */
function createWoodMaps(anisotropy: number): {
  wood: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200415);

  ctx.fillStyle = '#5a4735';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let p = 0; p < size / plankH; p++) {
    const py = p * plankH;
    const shift = Math.floor((rand() - 0.5) * 14);
    ctx.fillStyle = `rgb(${90 + shift}, ${72 + shift}, ${54 + shift})`;
    ctx.fillRect(0, py + 1, size, plankH - 2);

    // Smooth longitudinal woodgrain bands
    for (let i = 0; i < 26; i++) {
      const gy = py + 3 + rand() * (plankH - 6);
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(46, 35, 24, 0.24)' : 'rgba(136, 116, 94, 0.18)';
      ctx.lineWidth = 1.4 + rand() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(size, gy + (rand() - 0.5) * 2.5);
      ctx.stroke();

      bCtx.strokeStyle = rand() > 0.5 ? 'rgba(148, 148, 148, 0.34)' : 'rgba(92, 92, 92, 0.34)';
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(size, gy);
      bCtx.stroke();
    }

    // Crisp plank seam
    ctx.fillStyle = '#2d2218';
    ctx.fillRect(0, py, size, 2);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, py, size, 2);
  }

  // Soft frost dusting along top edges of planks
  const frost = ctx.createLinearGradient(0, 0, 0, 20);
  frost.addColorStop(0, 'rgba(220, 230, 238, 0.18)');
  frost.addColorStop(1, 'rgba(220, 230, 238, 0)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, 0, size, 20);

  return {
    wood: finalizeTexture(cColor, { repeatX: 1, repeatY: 1, isColor: true, anisotropy }),
    woodBump: finalizeTexture(cBump, { repeatX: 1, repeatY: 1, isColor: false, anisotropy }),
  };
}

/** Smooth weathered grey-brown deciduous winter tree bark (cohesive vertical ridges, no speckle) */
function createBarkMaps(anisotropy: number): {
  bark: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
} {
  const size = 256;
  const [cColor, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const rand = createTexRng(200416);

  ctx.fillStyle = '#6f6254';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft vertical bark furrows & warm grey-taupe ridges matching the reference video trunks
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 42 + rand() * 96;
    const lw = 2.5 + rand() * 4.5;
    const isLight = rand() > 0.45;
    ctx.strokeStyle = isLight ? 'rgba(136, 124, 110, 0.28)' : 'rgba(72, 62, 52, 0.32)';
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    for (let oy = -1; oy <= 1; oy++) {
      ctx.beginPath();
      ctx.moveTo(x, y + oy * size);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 6, y + h * 0.5 + oy * size, x + (rand() - 0.5) * 4, y + h + oy * size);
      ctx.stroke();
    }

    bCtx.strokeStyle = isLight ? 'rgba(156, 156, 156, 0.34)' : 'rgba(84, 84, 84, 0.34)';
    bCtx.lineWidth = lw;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x, y + h);
    bCtx.stroke();
  }

  return {
    bark: finalizeTexture(cColor, { repeatX: 1, repeatY: 2.2, isColor: true, anisotropy }),
    barkBump: finalizeTexture(cBump, { repeatX: 1, repeatY: 2.2, isColor: false, anisotropy }),
  };
}

function createHedgeTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createTexRng(200417);

  ctx.fillStyle = '#364632';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rand();
    ctx.fillStyle =
      r < 0.35
        ? 'rgba(38, 52, 34, 0.55)'
        : r < 0.72
          ? 'rgba(66, 84, 58, 0.55)'
          : 'rgba(92, 106, 78, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, 2.2 + rand() * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const topSnow = ctx.createLinearGradient(0, 0, 0, 26);
  topSnow.addColorStop(0, 'rgba(232, 239, 244, 0.92)');
  topSnow.addColorStop(1, 'rgba(232, 239, 244, 0)');
  ctx.fillStyle = topSnow;
  ctx.fillRect(0, 0, size, 26);

  return finalizeTexture(canvas, { repeatX: 2, repeatY: 1, isColor: true, anisotropy });
}

function createDuckSignTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 80);

  ctx.fillStyle = '#2a2017';
  ctx.fillRect(0, 0, 256, 80);
  ctx.fillStyle = '#b92b22';
  ctx.fillRect(6, 6, 244, 68);
  ctx.fillStyle = '#efd070';
  ctx.fillRect(12, 12, 232, 56);

  ctx.fillStyle = '#b92b22';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(18 + i * 10, 16, 5, 48);
    ctx.fillRect(214 + i * 10, 16, 5, 48);
  }

  ctx.fillStyle = '#191c22';
  ctx.font = 'bold 34px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('▼ DUCK! ▼', 128, 42);

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy });
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(22, 36, 52, 0.5)');
  grad.addColorStop(0.55, 'rgba(28, 44, 60, 0.24)');
  grad.addColorStop(1, 'rgba(28, 44, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy: 1 });
}

/** Articulated human-shaped low-sun cast shadow silhouette for skaters on the ice */
function createSkaterShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  ctx.filter = 'blur(3px)';
  ctx.fillStyle = 'rgba(24, 38, 54, 0.48)';

  ctx.beginPath();
  ctx.moveTo(52, 14);
  ctx.lineTo(62, 14);
  ctx.lineTo(58, 124);
  ctx.lineTo(42, 124);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(68, 18);
  ctx.lineTo(78, 18);
  ctx.lineTo(86, 124);
  ctx.lineTo(68, 124);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(64, 158, 24, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(24, 38, 54, 0.42)';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 148);
  ctx.lineTo(22, 182);
  ctx.moveTo(82, 148);
  ctx.lineTo(106, 174);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(64, 218, 15, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy: 2 });
}

/** Long forked bare-tree winter shadow cast across the ice and snow banks */
function createTreeShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  ctx.filter = 'blur(2.5px)';
  ctx.strokeStyle = 'rgba(26, 40, 56, 0.44)';
  ctx.lineCap = 'round';

  // Main trunk shadow stretching from base (y = 8) to crown forks (y = 148)
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(64, 8);
  ctx.lineTo(64, 148);
  ctx.stroke();

  // Primary forked winter branches
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(64, 134);
  ctx.lineTo(34, 206);
  ctx.moveTo(64, 140);
  ctx.lineTo(94, 212);
  ctx.moveTo(64, 144);
  ctx.lineTo(62, 232);
  ctx.stroke();

  // Finer twigs
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(42, 188);
  ctx.lineTo(18, 232);
  ctx.moveTo(86, 192);
  ctx.lineTo(112, 236);
  ctx.stroke();

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy: 2 });
}

/** Soft chalky skate scuff / carve trail stamp left behind blades */
function createIceScuffTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(244, 250, 255, 0)');
  g.addColorStop(0.22, 'rgba(244, 250, 255, 0.82)');
  g.addColorStop(0.75, 'rgba(234, 244, 252, 0.5)');
  g.addColorStop(1, 'rgba(234, 244, 252, 0)');
  ctx.strokeStyle = g;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(26, 8);
  ctx.quadraticCurveTo(36, 64, 30, 120);
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(38, 16);
  ctx.quadraticCurveTo(44, 68, 36, 114);
  ctx.stroke();

  return finalizeTexture(canvas, { clamp: true, isColor: true, anisotropy: 2 });
}

export function createGameTextures(maxAnisotropy = 4): GameTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const { ice, iceBump } = createScratchedIceMaps(aniso);
  const { snow, snowBump } = createSnowMaps(aniso);
  const { thatch, thatchBump } = createThatchMaps(aniso);
  const { brick, brickBump } = createBrickMaps(aniso);
  const { wood, woodBump } = createWoodMaps(aniso);
  const { bark, barkBump } = createBarkMaps(aniso);
  const windowRed = createShutteredWindowTexture('#9b2720', '#ebe6dc', aniso);
  const windowGreen = createShutteredWindowTexture('#244733', '#ebe6dc', aniso);
  const hedge = createHedgeTexture(aniso);
  const duckSign = createDuckSignTexture(aniso);
  const contactShadow = createContactShadowTexture();
  const skaterShadow = createSkaterShadowTexture();
  const treeShadow = createTreeShadowTexture();
  const iceScuff = createIceScuffTexture();

  const all = [
    ice,
    iceBump,
    snow,
    snowBump,
    thatch,
    thatchBump,
    brick,
    brickBump,
    windowRed,
    windowGreen,
    wood,
    woodBump,
    bark,
    barkBump,
    hedge,
    duckSign,
    contactShadow,
    skaterShadow,
    treeShadow,
    iceScuff,
  ];

  return {
    ice,
    iceBump,
    snow,
    snowBump,
    thatch,
    thatchBump,
    brick,
    brickBump,
    windowRed,
    windowGreen,
    wood,
    woodBump,
    bark,
    barkBump,
    hedge,
    duckSign,
    contactShadow,
    skaterShadow,
    treeShadow,
    iceScuff,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
