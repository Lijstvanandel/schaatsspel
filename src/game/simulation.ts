import {
  getSkateLimitAt,
  LOOP_LENGTH,
  loopToWorld,
  sampleLoop,
  worldToMinimap,
} from './giethoornLoop';
import {
  GamePhase,
  HudSnapshot,
  InputState,
  MugEntity,
  ObstacleEntity,
  ObstacleKind,
  PlayerState,
  SimEvent,
  WORLD,
} from './types';

export interface SimulationState {
  phase: GamePhase;
  time: number;
  distance: number;
  lap: number;
  lapTime: number;
  bestLapTime: number | null;
  score: number;
  bestScore: number;
  mugsCollected: number;
  combo: number;
  comboTimer: number;
  hitstopTimer: number;
  trauma: number;
  isNewBest: boolean;
  feedbackText: string;
  feedbackTimer: number;
  feedbackKey: number;
  player: PlayerState;
  obstacles: ObstacleEntity[];
  mugs: MugEntity[];
  nextEntityId: number;
  nextSpawnDist: number;
  rngState: number;
  frozenSnapshot: HudSnapshot | null;
}

/** Deterministic Mulberry32 PRNG for reproducible tests and balanced runs */
export function nextRand(sim: SimulationState): number {
  let t = (sim.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createInitialPlayer(): PlayerState {
  return {
    x: 0,
    vx: 0,
    speed: WORLD.BASE_CRUISE_SPEED,
    lean: 0,
    crouch: 0,
    strideTimer: 0.52,
    strideSide: 1,
    strideAnimPhase: 0,
    strideKick: 0,
    strideBuffer: 0,
    lives: 3,
    maxLives: 3,
    invulnTimer: 0,
    wipeoutTimer: 0,
    hitFlashTimer: 0,
  };
}

export function createSimulation(bestScore = 0, seed = 20041208): SimulationState {
  const sim: SimulationState = {
    phase: 'title',
    time: 0,
    distance: 0,
    lap: 1,
    lapTime: 0,
    bestLapTime: null,
    score: 0,
    bestScore,
    mugsCollected: 0,
    combo: 1,
    comboTimer: 0,
    hitstopTimer: 0,
    trauma: 0,
    isNewBest: false,
    feedbackText: '',
    feedbackTimer: 0,
    feedbackKey: 0,
    player: createInitialPlayer(),
    obstacles: [],
    mugs: [],
    nextEntityId: 1,
    nextSpawnDist: 56,
    rngState: seed >>> 0,
    frozenSnapshot: null,
  };
  seedOpeningRunway(sim);
  return sim;
}

/**
 * Populate an inviting opening canal vista so the skater has a clean
 * >= 4 seconds straight runway without input plus visible Koek en Zopie mugs
 * and scenic bridges/skaters in the distance.
 */
function seedOpeningRunway(sim: SimulationState): void {
  // 3 welcoming Koek en Zopie mugs gently curving from center to right
  const mugCoords: Array<[number, number]> = [
    [0.0, -24],
    [0.8, -32],
    [1.6, -40],
  ];
  for (const [mx, mz] of mugCoords) {
    sim.mugs.push({
      id: sim.nextEntityId++,
      x: mx,
      z: mz,
      bobPhase: Math.abs(mz) * 0.25,
      collected: false,
    });
  }

  // First scenic high bridge with wide center lane clear (pillars at outer edges)
  sim.obstacles.push({
    id: sim.nextEntityId++,
    kind: 'bridge_pillars',
    x: 0,
    baseX: 0,
    z: -62,
    width: WORLD.CANAL_HALF_WIDTH * 2,
    depth: 3.4,
    height: 3.3,
    pillarXs: [-2.7, 2.7],
    pillarRadius: 0.45,
    speed: 0,
    weaveAmp: 0,
    weaveFreq: 0,
    weavePhase: 0,
    variant: 0,
    passed: false,
    hit: false,
  });

  // First steady AI skater well off to the left lane ahead
  sim.obstacles.push({
    id: sim.nextEntityId++,
    kind: 'skater_glide',
    x: -2.2,
    baseX: -2.2,
    z: -86,
    width: 0.85,
    depth: 0.85,
    height: 1.72,
    speed: 6.2,
    weaveAmp: 0,
    weaveFreq: 0,
    weavePhase: 0,
    variant: 1,
    passed: false,
    hit: false,
  });

  // First snowdrift on right bank far ahead
  sim.obstacles.push({
    id: sim.nextEntityId++,
    kind: 'snowdrift',
    x: 3.4,
    baseX: 3.4,
    z: -108,
    width: 2.5,
    depth: 3.2,
    height: 0.95,
    speed: 0,
    weaveAmp: 0,
    weaveFreq: 0,
    weavePhase: 0,
    variant: 0,
    passed: false,
    hit: false,
  });

  // First low wooden bridge far enough ahead to read the sign and duck
  sim.obstacles.push({
    id: sim.nextEntityId++,
    kind: 'bridge_low',
    x: 0,
    baseX: 0,
    z: -130,
    width: WORLD.CANAL_HALF_WIDTH * 2,
    depth: 3.0,
    height: 2.3,
    clearanceY: WORLD.LOW_BRIDGE_CLEARANCE,
    speed: 0,
    weaveAmp: 0,
    weaveFreq: 0,
    weavePhase: 0,
    variant: 0,
    passed: false,
    hit: false,
  });
}

export function startRun(sim: SimulationState, seed?: number): void {
  const keepBest = sim.bestScore;
  sim.phase = 'playing';
  sim.time = 0;
  sim.distance = 0;
  sim.lap = 1;
  sim.lapTime = 0;
  sim.bestLapTime = null;
  sim.score = 0;
  sim.bestScore = keepBest;
  sim.mugsCollected = 0;
  sim.combo = 1;
  sim.comboTimer = 0;
  sim.hitstopTimer = 0;
  sim.trauma = 0;
  sim.isNewBest = false;
  sim.feedbackText = '';
  sim.feedbackTimer = 0;
  sim.feedbackKey = 0;
  sim.player = createInitialPlayer();
  sim.obstacles = [];
  sim.mugs = [];
  sim.nextEntityId = 1;
  sim.nextSpawnDist = 26;
  sim.rngState = (seed ?? ((Date.now() ^ 0x2004cafe) >>> 0)) >>> 0;
  sim.frozenSnapshot = null;
  seedOpeningRunway(sim);
}

export function setFeedback(sim: SimulationState, text: string, duration = 1.15): void {
  sim.feedbackText = text;
  sim.feedbackTimer = duration;
  sim.feedbackKey += 1;
}

export function getDifficultyLevel(distance: number): number {
  // Smooth 0..1 difficulty curve over the first 900 meters
  return Math.min(1, Math.max(0, distance / 900));
}

export function getCruiseSpeed(distance: number): number {
  const diff = getDifficultyLevel(distance);
  return WORLD.BASE_CRUISE_SPEED + (WORLD.MAX_CRUISE_SPEED - WORLD.BASE_CRUISE_SPEED) * diff;
}

function spawnWave(sim: SimulationState): void {
  const diff = getDifficultyLevel(sim.distance);
  const roll = nextRand(sim);
  const z = WORLD.SPAWN_Z;

  // Query geographic zone & navigable ice half-width at the spawn point ahead along the loop
  const spawnS = sim.distance - z;
  const spawnInfo = sampleLoop(spawnS);
  const halfW = spawnInfo.halfWidth;
  const skateSpan = Math.max(4.0, halfW - (halfW > 8.5 ? 1.6 : 0.9));
  const zone = spawnInfo.zone;

  // Choose zone-appropriate obstacle archetype:
  // - Narrow Dorpsgracht ('village'): wooden footbridges (low duck & pillar arches), bank snowdrifts, canal skaters
  // - Transition canals ('canal'): bank reed/snowdrifts, ice cracks (wakken), skaters (no wide-span bridges)
  // - Open Bovenwijde ('lake'): open-water ice cracks/wakken, windblown snow hummocks, wide tour skaters (NO canal bridges!)
  let kind: ObstacleKind;
  if (zone === 'lake') {
    if (roll < 0.30) {
      kind = 'ice_crack';
    } else if (roll < 0.54) {
      kind = 'snowdrift';
    } else if (roll < 0.74) {
      kind = 'skater_glide';
    } else if (roll < 0.90) {
      kind = 'skater_weave';
    } else {
      kind = 'skater_oncoming';
    }
  } else if (zone === 'canal') {
    if (roll < 0.24) {
      kind = 'ice_crack';
    } else if (roll < 0.50) {
      kind = 'snowdrift';
    } else if (roll < 0.72) {
      kind = 'skater_glide';
    } else if (roll < 0.88) {
      kind = 'skater_weave';
    } else {
      kind = diff > 0.12 ? 'skater_oncoming' : 'skater_glide';
    }
  } else {
    if (roll < 0.22) {
      kind = 'bridge_low';
    } else if (roll < 0.42) {
      kind = 'bridge_pillars';
    } else if (roll < 0.60) {
      kind = 'snowdrift';
    } else if (roll < 0.76) {
      kind = 'skater_glide';
    } else if (roll < 0.90) {
      kind = 'skater_weave';
    } else {
      kind = diff > 0.12 ? 'skater_oncoming' : 'skater_glide';
    }
  }

  if (kind === 'bridge_low') {
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'bridge_low',
      x: 0,
      baseX: 0,
      z,
      width: WORLD.CANAL_HALF_WIDTH * 2,
      depth: 3.0,
      height: 2.3,
      clearanceY: WORLD.LOW_BRIDGE_CLEARANCE,
      speed: 0,
      weaveAmp: 0,
      weaveFreq: 0,
      weavePhase: 0,
      variant: Math.floor(nextRand(sim) * 3),
      passed: false,
      hit: false,
    });
    const mugX = (nextRand(sim) - 0.5) * 4.4;
    sim.mugs.push({
      id: sim.nextEntityId++,
      x: mugX,
      z: z - 0.5,
      bobPhase: nextRand(sim) * Math.PI * 2,
      collected: false,
    });
  } else if (kind === 'bridge_pillars') {
    const pattern = nextRand(sim) < 0.5 ? 'twin' : 'center';
    const pillarXs = pattern === 'twin' ? [-2.2, 2.2] : [0];
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'bridge_pillars',
      x: 0,
      baseX: 0,
      z,
      width: WORLD.CANAL_HALF_WIDTH * 2,
      depth: 3.4,
      height: 3.4,
      pillarXs,
      pillarRadius: 0.46,
      speed: 0,
      weaveAmp: 0,
      weaveFreq: 0,
      weavePhase: 0,
      variant: pattern === 'twin' ? 0 : 1,
      passed: false,
      hit: false,
    });
    const mugX = pattern === 'twin' ? 0 : nextRand(sim) < 0.5 ? -2.4 : 2.4;
    sim.mugs.push({
      id: sim.nextEntityId++,
      x: mugX,
      z: z - 2,
      bobPhase: nextRand(sim) * Math.PI * 2,
      collected: false,
    });
  } else if (kind === 'ice_crack') {
    // Open-water wak / dark pressure crack on open lake or wide canal with ample room to carve around
    const crackW = zone === 'lake' ? 4.8 + nextRand(sim) * 3.4 : 3.0 + nextRand(sim) * 1.4;
    const maxOffset = Math.max(1.2, skateSpan - crackW * 0.5 - 1.2);
    const x = (nextRand(sim) - 0.5) * 2 * maxOffset;
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'ice_crack',
      x,
      baseX: x,
      z,
      width: crackW,
      depth: 2.8,
      height: 0.35,
      speed: 0,
      weaveAmp: 0,
      weaveFreq: 0,
      weavePhase: 0,
      variant: Math.floor(nextRand(sim) * 3),
      passed: false,
      hit: false,
    });
    // Reward carving cleanly past the wak with a mug on the safe open-ice flank
    const mugSide = x > 0 ? -1 : 1;
    const mugX = Math.max(
      -skateSpan + 1.0,
      Math.min(skateSpan - 1.0, x + mugSide * (crackW * 0.5 + 2.4)),
    );
    sim.mugs.push({
      id: sim.nextEntityId++,
      x: mugX,
      z: z - 1.5,
      bobPhase: nextRand(sim) * Math.PI * 2,
      collected: false,
    });
  } else if (kind === 'snowdrift') {
    const side = nextRand(sim) < 0.5 ? -1 : 1;
    if (zone === 'lake') {
      // Windblown snow hummocks / reed tufts scattered across wide open lake ice
      const width = 3.2 + nextRand(sim) * 2.2;
      const x = (nextRand(sim) - 0.5) * (skateSpan * 1.35);
      sim.obstacles.push({
        id: sim.nextEntityId++,
        kind: 'snowdrift',
        x,
        baseX: x,
        z,
        width,
        depth: 3.6,
        height: 1.0,
        speed: 0,
        weaveAmp: 0,
        weaveFreq: 0,
        weavePhase: 0,
        variant: Math.floor(nextRand(sim) * 3),
        passed: false,
        hit: false,
      });
    } else {
      const width = 2.4 + nextRand(sim) * 1.1;
      const x = side * (halfW - width * 0.5 - 0.15);
      sim.obstacles.push({
        id: sim.nextEntityId++,
        kind: 'snowdrift',
        x,
        baseX: x,
        z,
        width,
        depth: 3.2,
        height: 0.95,
        speed: 0,
        weaveAmp: 0,
        weaveFreq: 0,
        weavePhase: 0,
        variant: Math.floor(nextRand(sim) * 3),
        passed: false,
        hit: false,
      });
    }
    if (diff > 0.2 && nextRand(sim) < 0.55) {
      const oppX = -side * Math.min(skateSpan - 1.2, 1.4 + nextRand(sim) * (zone === 'lake' ? 5.5 : 1.8));
      sim.mugs.push({
        id: sim.nextEntityId++,
        x: oppX,
        z: z - 1.5,
        bobPhase: nextRand(sim) * Math.PI * 2,
        collected: false,
      });
    }
  } else if (kind === 'skater_glide') {
    const laneSpread = zone === 'lake' ? skateSpan * 1.35 : 6.4;
    const laneX = (nextRand(sim) - 0.5) * laneSpread;
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'skater_glide',
      x: laneX,
      baseX: laneX,
      z,
      width: 0.84,
      depth: 0.84,
      height: 1.72,
      speed: 5.5 + nextRand(sim) * 2.5,
      weaveAmp: 0,
      weaveFreq: 0,
      weavePhase: nextRand(sim) * Math.PI * 2,
      variant: Math.floor(nextRand(sim) * 4),
      passed: false,
      hit: false,
    });
    // On wide open Bovenwijde lake, spawn a second companion tour skater in another lane
    if (zone === 'lake') {
      const mateX = Math.max(
        -skateSpan + 1.5,
        Math.min(skateSpan - 1.5, laneX + (laneX > 0 ? -5.8 : 5.8)),
      );
      sim.obstacles.push({
        id: sim.nextEntityId++,
        kind: 'skater_glide',
        x: mateX,
        baseX: mateX,
        z: z - 7,
        width: 0.84,
        depth: 0.84,
        height: 1.72,
        speed: 6.0 + nextRand(sim) * 2.2,
        weaveAmp: 0,
        weaveFreq: 0,
        weavePhase: nextRand(sim) * Math.PI * 2,
        variant: Math.floor(nextRand(sim) * 4),
        passed: false,
        hit: false,
      });
    }
    if (nextRand(sim) < 0.6) {
      const mugX = laneX > 0 ? laneX - 2.4 : laneX + 2.4;
      sim.mugs.push({
        id: sim.nextEntityId++,
        x: Math.max(-skateSpan + 0.8, Math.min(skateSpan - 0.8, mugX)),
        z: z - 4,
        bobPhase: nextRand(sim) * Math.PI * 2,
        collected: false,
      });
    }
  } else if (kind === 'skater_weave') {
    const baseSpread = zone === 'lake' ? skateSpan * 1.0 : 3.4;
    const baseX = (nextRand(sim) - 0.5) * baseSpread;
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'skater_weave',
      x: baseX,
      baseX,
      z,
      width: 0.84,
      depth: 0.84,
      height: 1.72,
      speed: 4.8 + nextRand(sim) * 2.0,
      weaveAmp: zone === 'lake' ? 2.8 + nextRand(sim) * 1.4 : 1.5 + nextRand(sim) * 0.7,
      weaveFreq: 1.4 + nextRand(sim) * 0.6,
      weavePhase: nextRand(sim) * Math.PI * 2,
      variant: Math.floor(nextRand(sim) * 4),
      passed: false,
      hit: false,
    });
  } else {
    const laneSpread = zone === 'lake' ? skateSpan * 1.2 : 6.0;
    const laneX = (nextRand(sim) - 0.5) * laneSpread;
    sim.obstacles.push({
      id: sim.nextEntityId++,
      kind: 'skater_oncoming',
      x: laneX,
      baseX: laneX,
      z: z - 12,
      width: 0.84,
      depth: 0.84,
      height: 1.72,
      speed: -(3.2 + diff * 2.6),
      weaveAmp: 0,
      weaveFreq: 0,
      weavePhase: nextRand(sim) * Math.PI * 2,
      variant: 3,
      passed: false,
      hit: false,
    });
  }

  // Sweeping Koek en Zopie mug lines (broader carving arcs on open Bovenwijde lake!)
  if (nextRand(sim) < (zone === 'lake' ? 0.5 : 0.35)) {
    const startX = (nextRand(sim) - 0.5) * (zone === 'lake' ? skateSpan * 1.1 : 5.2);
    const curveDir = startX > 0 ? -1 : 1;
    const stepLat = zone === 'lake' ? 1.55 : 0.75;
    for (let i = 0; i < 3; i++) {
      sim.mugs.push({
        id: sim.nextEntityId++,
        x: Math.max(-skateSpan + 0.8, Math.min(skateSpan - 0.8, startX + curveDir * i * stepLat)),
        z: z - 10 - i * 4.4,
        bobPhase: i * 0.8,
        collected: false,
      });
    }
  }

  const minGap = (zone === 'lake' ? 24 : 27) - diff * 8.0;
  const maxGap = (zone === 'lake' ? 35 : 38) - diff * 9.5;
  sim.nextSpawnDist = sim.distance + minGap + nextRand(sim) * (maxGap - minGap);
}

export function isObstacleCollidingWithPlayer(
  obs: ObstacleEntity,
  player: PlayerState,
): boolean {
  const halfDepth = obs.depth * 0.5 + 0.34;
  if (Math.abs(obs.z) > halfDepth) return false;

  if (obs.kind === 'bridge_low') {
    // Side pillars at canal edges always block if hugging extreme edge
    if (Math.abs(player.x) > WORLD.CANAL_HALF_WIDTH - 0.65) {
      return true;
    }
    // Check player standing height vs bridge clearance
    const playerTopY =
      WORLD.PLAYER_STAND_HEIGHT -
      player.crouch * (WORLD.PLAYER_STAND_HEIGHT - WORLD.PLAYER_DUCK_HEIGHT);
    const clearance = obs.clearanceY ?? WORLD.LOW_BRIDGE_CLEARANCE;
    return playerTopY > clearance;
  }

  if (obs.kind === 'bridge_pillars') {
    const pillars = obs.pillarXs ?? [];
    const pr = (obs.pillarRadius ?? 0.45) + WORLD.PLAYER_HALF_WIDTH;
    for (const px of pillars) {
      if (Math.abs(player.x - px) < pr) {
        return true;
      }
    }
    return false;
  }

  // Standard horizontal bounding overlap (skaters & snowdrifts)
  const hitHalfWidth = obs.width * 0.5 + WORLD.PLAYER_HALF_WIDTH * 0.88;
  return Math.abs(player.x - obs.x) < hitHalfWidth;
}

export function stepSimulation(
  sim: SimulationState,
  rawDt: number,
  input: InputState,
): SimEvent[] {
  const events: SimEvent[] = [];
  const dt = Math.min(Math.max(rawDt, 0), 0.05);

  if (sim.phase === 'paused' || sim.phase === 'gameover') {
    return events;
  }

  // Decay visual trauma and hit flash in real dt
  sim.trauma = Math.max(0, sim.trauma - dt * 1.45);
  sim.player.hitFlashTimer = Math.max(0, sim.player.hitFlashTimer - dt);
  if (sim.feedbackTimer > 0) {
    sim.feedbackTimer = Math.max(0, sim.feedbackTimer - dt);
    if (sim.feedbackTimer === 0) sim.feedbackText = '';
  }

  // Title mode: serene autopilot cruise down the Giethoorn canal
  if (sim.phase === 'title') {
    sim.time += dt;
    const cruise = 9.2;
    sim.distance += cruise * dt;
    sim.player.speed = cruise;
    const targetX = Math.sin(sim.time * 0.55) * 1.1;
    const dx = targetX - sim.player.x;
    sim.player.vx = dx * 2.2;
    sim.player.x += sim.player.vx * dt;
    sim.player.lean += (Math.max(-0.22, Math.min(0.22, -sim.player.vx * 0.09)) - sim.player.lean) * Math.min(1, dt * 7);
    sim.player.strideAnimPhase += cruise * dt * 0.36;

    // Gently recycle scenery obstacles/mugs during title tour
    for (const obs of sim.obstacles) {
      obs.z += (cruise - obs.speed) * dt;
      if (obs.kind === 'skater_weave') {
        obs.x = Math.max(-3.6, Math.min(3.6, obs.baseX + Math.sin(sim.time * obs.weaveFreq + obs.weavePhase) * obs.weaveAmp));
      }
    }
    for (const mug of sim.mugs) {
      mug.z += cruise * dt;
      mug.bobPhase += dt * 3.0;
    }
    sim.obstacles = sim.obstacles.filter((o) => o.z < WORLD.DESPAWN_Z);
    sim.mugs = sim.mugs.filter((m) => m.z < WORLD.DESPAWN_Z);
    if (sim.distance >= sim.nextSpawnDist) {
      spawnWave(sim);
    }
    return events;
  }

  // Handle brief hitstop freeze during heavy impacts
  if (sim.hitstopTimer > 0) {
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    return events;
  }

  sim.time += dt;
  const p = sim.player;

  // Handle wipeout tumble beat before showing Game Over modal
  if (p.wipeoutTimer > 0) {
    p.wipeoutTimer = Math.max(0, p.wipeoutTimer - dt);
    p.speed = Math.max(0, p.speed - 22 * dt);
    p.vx *= Math.exp(-5 * dt);
    p.x = Math.max(-WORLD.SKATE_LIMIT_X, Math.min(WORLD.SKATE_LIMIT_X, p.x + p.vx * dt));
    const dz = p.speed * dt;
    sim.distance += dz;
    for (const obs of sim.obstacles) obs.z += (p.speed - obs.speed) * dt;
    for (const mug of sim.mugs) mug.z += dz;

    if (p.wipeoutTimer === 0) {
      sim.phase = 'gameover';
      if (sim.score > sim.bestScore) {
        sim.bestScore = Math.round(sim.score);
        sim.isNewBest = true;
      }
      sim.frozenSnapshot = buildHudSnapshot(sim);
      events.push({ type: 'game_over' });
    }
    return events;
  }

  // Invulnerability & combo decay
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (sim.combo > 1) {
    sim.comboTimer -= dt;
    if (sim.comboTimer <= 0) {
      sim.combo = 1;
      sim.comboTimer = 0;
    }
  }

  // Ducking / Crouch physics
  const targetCrouch = input.duck ? 1 : 0;
  p.crouch += (targetCrouch - p.crouch) * (1 - Math.exp(-18 * dt));
  if (Math.abs(p.crouch - targetCrouch) < 0.01) p.crouch = targetCrouch;

  // Rhythmic Stride Push (edge-triggered with 0.12s input buffer)
  p.strideTimer += dt;
  p.strideKick = Math.max(0, p.strideKick - dt * 3.2);
  if (input.stridePressed) {
    p.strideBuffer = 0.12;
  } else {
    p.strideBuffer = Math.max(0, p.strideBuffer - dt);
  }

  if (p.strideBuffer > 0 && p.strideTimer >= WORLD.STRIDE_COOLDOWN_MIN && p.crouch < 0.5) {
    const inSweet =
      p.strideTimer >= WORLD.STRIDE_SWEET_MIN && p.strideTimer <= WORLD.STRIDE_SWEET_MAX;
    p.strideBuffer = 0;
    p.strideTimer = 0;
    p.strideSide = p.strideSide === 1 ? -1 : 1;
    p.strideKick = 1;

    if (inSweet) {
      p.speed = Math.min(WORLD.MAX_BOOST_SPEED, p.speed + 4.3);
      sim.combo = Math.min(5, sim.combo + 1);
      sim.comboTimer = 4.2;
      const pts = 40 * sim.combo;
      sim.score += pts;
      setFeedback(sim, `PERFECT STRIDE x${sim.combo}`, 0.85);
      events.push({ type: 'stride_perfect', x: p.x, points: pts, combo: sim.combo });
    } else {
      p.speed = Math.min(WORLD.MAX_BOOST_SPEED, p.speed + 2.2);
      const pts = 15;
      sim.score += pts;
      events.push({ type: 'stride_normal', x: p.x, points: pts, combo: sim.combo });
    }
  }

  // Forward glide speed decay toward dynamic cruise speed (slower drag when tucked/ducking)
  const cruiseSpeed = getCruiseSpeed(sim.distance);
  if (p.speed > cruiseSpeed) {
    const drag = p.crouch > 0.5 ? 1.6 : 2.85;
    p.speed = Math.max(cruiseSpeed, p.speed - drag * dt);
  } else if (p.speed < cruiseSpeed) {
    p.speed = Math.min(cruiseSpeed, p.speed + 4.5 * dt);
  }

  // Lateral Carving Physics (ice inertia + responsive edge bite)
  const steerDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const carveAccel = p.crouch > 0.5 ? 24 : 33;
  const maxLatSpeed = p.crouch > 0.5 ? 7.6 : 10.6;
  if (steerDir !== 0) {
    p.vx += steerDir * carveAccel * dt;
    // Slight carving scrub speed bleed at sharp angles feels authentic
    p.speed = Math.max(cruiseSpeed * 0.9, p.speed - Math.abs(p.vx) * 0.05 * dt);
  } else {
    p.vx *= Math.exp(-6.8 * dt);
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
  }
  p.vx = Math.max(-maxLatSpeed, Math.min(maxLatSpeed, p.vx));
  p.x += p.vx * dt;

  // Dynamic lateral boundary matching the real canal/lake width at current position
  const dynamicLimitX = getSkateLimitAt(sim.distance);
  if (p.x < -dynamicLimitX) {
    p.x = -dynamicLimitX;
    if (p.vx < -1.8) {
      events.push({ type: 'kerb_scrape', x: p.x, intensity: Math.min(1, Math.abs(p.vx) / 8) });
    }
    p.vx = Math.abs(p.vx) * 0.35;
  } else if (p.x > dynamicLimitX) {
    p.x = dynamicLimitX;
    if (p.vx > 1.8) {
      events.push({ type: 'kerb_scrape', x: p.x, intensity: Math.min(1, Math.abs(p.vx) / 8) });
    }
    p.vx = -Math.abs(p.vx) * 0.35;
  }

  // Visual skating lean + distance-synced stride animation phase
  const targetLean = Math.max(-0.44, Math.min(0.44, -p.vx * 0.044));
  p.lean += (targetLean - p.lean) * (1 - Math.exp(-11 * dt));
  p.strideAnimPhase += p.speed * dt * 0.38;

  // Advance distance, lap counter & passive distance score
  const dz = p.speed * dt;
  sim.distance += dz;
  sim.lapTime += dt;
  sim.score += dz * 2.2 * (1 + (sim.combo - 1) * 0.25);

  const newLap = Math.floor(sim.distance / LOOP_LENGTH) + 1;
  if (newLap > sim.lap) {
    const completedLap = sim.lap;
    const finishedLapTime = sim.lapTime;
    sim.lap = newLap;
    sim.lapTime = 0;
    if (sim.bestLapTime === null || finishedLapTime < sim.bestLapTime) {
      sim.bestLapTime = finishedLapTime;
    }
    const lapBonus = 500 * sim.combo;
    sim.score += lapBonus;
    sim.comboTimer = Math.max(sim.comboTimer, 4.5);
    setFeedback(sim, `LAP ${completedLap} COMPLETE! +${lapBonus}`, 1.6);
    events.push({
      type: 'lap_complete',
      lap: completedLap,
      lapTime: finishedLapTime,
      points: lapBonus,
      combo: sim.combo,
    });
  }

  // Move & check Koek en Zopie mugs
  for (const mug of sim.mugs) {
    mug.z += dz;
    mug.bobPhase += dt * 3.4;
    if (!mug.collected && Math.abs(mug.z) < 1.05 && Math.abs(mug.x - p.x) < 1.05) {
      mug.collected = true;
      sim.mugsCollected += 1;
      sim.combo = Math.min(5, sim.combo + 1);
      sim.comboTimer = 4.6;
      const pts = 250 * sim.combo;
      sim.score += pts;
      p.speed = Math.min(WORLD.MAX_BOOST_SPEED, p.speed + 1.4);
      setFeedback(sim, `KOEK EN ZOPIE! +${pts}`, 1.0);
      events.push({ type: 'mug_collect', x: mug.x, points: pts, combo: sim.combo });
    }
  }

  // Move & check obstacles
  for (const obs of sim.obstacles) {
    obs.z += (p.speed - obs.speed) * dt;
    if (obs.kind === 'skater_weave') {
      const obsLimit = Math.max(3.6, getSkateLimitAt(sim.distance - obs.z) - 0.5);
      obs.x = Math.max(
        -obsLimit,
        Math.min(
          obsLimit,
          obs.baseX + Math.sin(sim.time * obs.weaveFreq + obs.weavePhase) * obs.weaveAmp,
        ),
      );
    }

    // Check collision
    if (!obs.hit && isObstacleCollidingWithPlayer(obs, p)) {
      obs.hit = true;
      if (p.invulnTimer <= 0) {
        p.lives = Math.max(0, p.lives - 1);
        p.invulnTimer = 1.55;
        p.hitFlashTimer = 0.08;
        sim.hitstopTimer = 0.055;
        sim.trauma = Math.min(1, sim.trauma + 0.58);
        sim.combo = 1;
        sim.comboTimer = 0;
        p.speed = Math.max(8.2, p.speed * 0.56);

        // Lateral knockback away from obstacle center
        if (obs.kind !== 'bridge_low') {
          const pushDir = p.x >= obs.x ? 1 : -1;
          p.vx = pushDir * 6.5;
        }

        if (p.lives <= 0) {
          p.wipeoutTimer = 0.55;
          setFeedback(sim, 'WIPEOUT!', 1.2);
          events.push({ type: 'wipeout', x: p.x });
        } else {
          setFeedback(
            sim,
            obs.kind === 'bridge_low'
              ? 'DUCK UNDER LOW BRIDGES!'
              : obs.kind === 'ice_crack'
                ? 'WATCH THE WAK!'
                : 'WATCH THE ICE!',
            1.15,
          );
          events.push({ type: 'hit_obstacle', x: p.x });
        }
      }
    }

    // Award clean pass bonus on ducking under a low bridge
    if (!obs.passed && !obs.hit && obs.z > obs.depth * 0.5 + 0.5) {
      obs.passed = true;
      if (obs.kind === 'bridge_low') {
        const pts = 150 * sim.combo;
        sim.score += pts;
        sim.comboTimer = Math.max(sim.comboTimer, 3.5);
        setFeedback(sim, `CLEAN DUCK! +${pts}`, 0.95);
        events.push({ type: 'bridge_duck_bonus', x: p.x, points: pts, combo: sim.combo });
      }
    }
  }

  // Despawn passed entities
  sim.obstacles = sim.obstacles.filter((o) => o.z < WORLD.DESPAWN_Z);
  sim.mugs = sim.mugs.filter((m) => !m.collected && m.z < WORLD.DESPAWN_Z);

  // Spawn next canal wave ahead
  if (sim.distance >= sim.nextSpawnDist) {
    spawnWave(sim);
  }

  // Keep live best score updated
  if (Math.round(sim.score) > sim.bestScore) {
    sim.bestScore = Math.round(sim.score);
    sim.isNewBest = true;
  }

  return events;
}

export function buildHudSnapshot(sim: SimulationState): HudSnapshot {
  if (sim.phase === 'gameover' && sim.frozenSnapshot) {
    return sim.frozenSnapshot;
  }

  // Check if a low bridge is approaching within 32m ahead
  let lowBridgeAlert = false;
  for (const obs of sim.obstacles) {
    if (obs.kind === 'bridge_low' && obs.z < 1.5 && obs.z > -36) {
      lowBridgeAlert = true;
      break;
    }
  }

  const normalizedTimer = Math.min(1, sim.player.strideTimer / 0.95);
  const inSweetSpot =
    sim.player.strideTimer >= WORLD.STRIDE_SWEET_MIN &&
    sim.player.strideTimer <= WORLD.STRIDE_SWEET_MAX;

  const worldPos = loopToWorld(sim.distance, sim.player.x);
  const mm = worldToMinimap(worldPos.x, worldPos.z);
  const mapHeading = Math.atan2(worldPos.tz, worldPos.tx);
  const lapProgress = (sim.distance % LOOP_LENGTH) / LOOP_LENGTH;

  return {
    phase: sim.phase,
    score: Math.round(sim.score),
    bestScore: Math.round(sim.bestScore),
    distance: Math.round(sim.distance),
    lap: sim.lap,
    lapProgress,
    lapTime: sim.lapTime,
    bestLapTime: sim.bestLapTime,
    loopLength: Math.round(LOOP_LENGTH),
    mapX: mm.mx,
    mapY: mm.my,
    mapHeading,
    zone: worldPos.zone,
    halfWidth: Number(worldPos.halfWidth.toFixed(1)),
    speedKmh: Math.round(sim.player.speed * 3.1),
    mugs: sim.mugsCollected,
    combo: sim.combo,
    lives: sim.player.lives,
    maxLives: sim.player.maxLives,
    ducking: sim.player.crouch > 0.45,
    lowBridgeAlert,
    strideSweetSpot: normalizedTimer,
    inSweetSpot,
    feedbackText: sim.feedbackText,
    feedbackKey: sim.feedbackKey,
    isNewBest: sim.isNewBest,
  };
}
