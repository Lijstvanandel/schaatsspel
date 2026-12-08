import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHudSnapshot,
  createSimulation,
  isObstacleCollidingWithPlayer,
  startRun,
  stepSimulation,
} from './simulation';
import { InputState, WORLD } from './types';

const IDLE_INPUT: InputState = {
  left: false,
  right: false,
  duck: false,
  stridePressed: false,
};

test('opening runway survives 3.5 seconds with zero input without taking damage', () => {
  const sim = createSimulation(0, 12345);
  startRun(sim, 12345);
  assert.equal(sim.phase, 'playing');

  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, 1 / 30, IDLE_INPUT);
  }

  assert.equal(sim.phase, 'playing');
  assert.equal(sim.player.lives, sim.player.maxLives);
  assert.ok(sim.distance > 40, 'skater should glide forward > 40m');
  assert.ok(sim.score > 0, 'score should accumulate while skating');
});

test('steering carves left/right and clamps safely within canal banks', () => {
  const sim = createSimulation(0, 999);
  startRun(sim, 999);

  for (let i = 0; i < 90; i++) {
    stepSimulation(sim, 1 / 60, { ...IDLE_INPUT, right: true });
  }
  assert.ok(sim.player.x > 3.5, 'player should carve right');
  assert.ok(sim.player.x <= WORLD.SKATE_LIMIT_X, 'player must not pass canal bank');

  for (let i = 0; i < 150; i++) {
    stepSimulation(sim, 1 / 60, { ...IDLE_INPUT, left: true });
  }
  assert.ok(sim.player.x < -3.5, 'player should carve left');
  assert.ok(sim.player.x >= -WORLD.SKATE_LIMIT_X, 'player must not pass left bank');
});

test('rhythmic stride push in sweet spot boosts speed and increases combo', () => {
  const sim = createSimulation(0, 42);
  startRun(sim, 42);
  const startSpeed = sim.player.speed;

  // Player starts at strideTimer = 0.52 (inside sweet spot 0.34..0.78)
  const events = stepSimulation(sim, 1 / 60, { ...IDLE_INPUT, stridePressed: true });
  assert.equal(events.some((e) => e.type === 'stride_perfect'), true);
  assert.ok(sim.player.speed > startSpeed + 3.5, 'perfect stride should boost speed strongly');
  assert.equal(sim.combo, 2, 'perfect stride should increment combo');
});

test('ducking safely clears low wooden bridges while standing upright collides', () => {
  const sim = createSimulation(0, 77);
  startRun(sim, 77);
  sim.obstacles = [
    {
      id: 900,
      kind: 'bridge_low',
      x: 0,
      baseX: 0,
      z: 0,
      width: 10.4,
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
    },
  ];

  // Upright collides
  sim.player.crouch = 0;
  assert.equal(isObstacleCollidingWithPlayer(sim.obstacles[0], sim.player), true);

  // Full duck passes cleanly underneath
  sim.player.crouch = 1;
  assert.equal(isObstacleCollidingWithPlayer(sim.obstacles[0], sim.player), false);

  // Passing under low bridge awards duck bonus
  sim.obstacles[0].z = 0;
  let bonusTriggered = false;
  for (let i = 0; i < 20; i++) {
    const ev = stepSimulation(sim, 1 / 60, { ...IDLE_INPUT, duck: true });
    if (ev.some((e) => e.type === 'bridge_duck_bonus')) bonusTriggered = true;
  }
  assert.equal(bonusTriggered, true);
  assert.equal(sim.player.lives, 3);
});

test('collecting Koek en Zopie mug awards points, increments mug count, and boosts speed', () => {
  const sim = createSimulation(0, 55);
  startRun(sim, 55);
  sim.mugs = [{ id: 500, x: 0, z: -0.4, bobPhase: 0, collected: false }];
  const beforeScore = sim.score;

  const ev = stepSimulation(sim, 1 / 60, IDLE_INPUT);
  assert.equal(ev.some((e) => e.type === 'mug_collect'), true);
  assert.equal(sim.mugsCollected, 1);
  assert.ok(sim.score >= beforeScore + 250);
});

test('losing all 3 lives triggers wipeout and transitions cleanly to gameover with frozen snapshot', () => {
  const sim = createSimulation(100, 88);
  startRun(sim, 88);
  sim.score = 1250;

  for (let hit = 0; hit < 3; hit++) {
    sim.player.invulnTimer = 0;
    sim.hitstopTimer = 0;
    sim.obstacles = [
      {
        id: 1000 + hit,
        kind: 'snowdrift',
        x: 0,
        baseX: 0,
        z: 0,
        width: 2.5,
        depth: 2.5,
        height: 1.0,
        speed: 0,
        weaveAmp: 0,
        weaveFreq: 0,
        weavePhase: 0,
        variant: 0,
        passed: false,
        hit: false,
      },
    ];
    stepSimulation(sim, 1 / 60, IDLE_INPUT);
  }

  assert.equal(sim.player.lives, 0);
  assert.ok(sim.player.wipeoutTimer > 0, 'should enter wipeout beat before gameover');

  // Tick through hitstop + wipeout tumble
  let gotGameOver = false;
  for (let i = 0; i < 60; i++) {
    const ev = stepSimulation(sim, 1 / 30, IDLE_INPUT);
    if (ev.some((e) => e.type === 'game_over')) gotGameOver = true;
  }

  assert.equal(gotGameOver, true);
  assert.equal(sim.phase, 'gameover');
  const snap = buildHudSnapshot(sim);
  assert.equal(snap.phase, 'gameover');
  assert.equal(snap.isNewBest, true);
  assert.ok(snap.bestScore >= 1250);
});

test('completing a full Giethoorn circuit increments lap, records bestLapTime, and awards lap bonus', () => {
  const sim = createSimulation(0, 321);
  startRun(sim, 321);
  // Jump right near the end of Lap 1 with no blocking obstacles
  sim.obstacles = [];
  sim.mugs = [];
  const startSnap = buildHudSnapshot(sim);
  sim.distance = startSnap.loopLength - 2.0;
  sim.lapTime = 48.5;
  const beforeScore = sim.score;

  let lapCompleted = false;
  for (let i = 0; i < 30; i++) {
    const ev = stepSimulation(sim, 1 / 30, IDLE_INPUT);
    if (ev.some((e) => e.type === 'lap_complete')) {
      lapCompleted = true;
      break;
    }
  }

  assert.equal(lapCompleted, true, 'crossing LOOP_LENGTH should emit lap_complete');
  assert.equal(sim.lap, 2);
  assert.ok(sim.bestLapTime !== null && sim.bestLapTime > 48, 'should record best lap time');
  assert.ok(sim.score >= beforeScore + 500, 'should award lap completion bonus');

  const snap = buildHudSnapshot(sim);
  assert.equal(snap.lap, 2);
  assert.ok(snap.mapX > 0 && snap.mapX < 1);
  assert.ok(snap.mapY > 0 && snap.mapY < 1);
});

test('open Bovenwijde lake widens lateral carving space and spawns lake-appropriate obstacles (no canal bridges)', () => {
  const sim = createSimulation(0, 777);
  startRun(sim, 777);
  sim.obstacles = [];
  sim.mugs = [];

  // Position skater in the wide Bovenwijde lake zone (~50% around the loop)
  const snap0 = buildHudSnapshot(sim);
  sim.distance = snap0.loopLength * 0.48;
  sim.nextSpawnDist = sim.distance + 1;

  const lakeSnap = buildHudSnapshot(sim);
  assert.equal(lakeSnap.zone, 'lake', `Expected lake zone, got ${lakeSnap.zone}`);
  assert.ok(lakeSnap.halfWidth >= 14, `Expected wide lake halfWidth >= 14, got ${lakeSnap.halfWidth}`);

  // Carve strongly to the right — should cleanly exceed narrow canal SKATE_LIMIT_X (4.3m)
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, 1 / 60, { ...IDLE_INPUT, right: true });
  }
  assert.ok(sim.player.x > 8.5, `Skater should carve wide across Bovenwijde (got x=${sim.player.x})`);

  // Verify none of the obstacles spawned on the open lake are narrow canal bridges
  for (const obs of sim.obstacles) {
    assert.notEqual(obs.kind, 'bridge_low', 'Open lake must not spawn low canal bridges');
    assert.notEqual(obs.kind, 'bridge_pillars', 'Open lake must not spawn bridge pillars');
  }
});


