import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSkateLimitAt,
  LOOP_LENGTH,
  loopToWorld,
  MINIMAP_HOUSES,
  MINIMAP_ISLANDS,
  MINIMAP_LAKE_POINTS,
  MINIMAP_LOOP_POINTS,
  sampleLoop,
  sampleTerrainElevation,
  wrapLoopS,
} from './giethoornLoop';
import { GIETHOORN_HOUSES } from './giethoornMapData';

test('Giethoorn closed loop is C1-continuous across wraparound seam s=0 <-> LOOP_LENGTH', () => {
  assert.ok(LOOP_LENGTH > 1400 && LOOP_LENGTH < 2000, `Unexpected loop length: ${LOOP_LENGTH}`);

  const atZero = sampleLoop(0);
  const atFull = sampleLoop(LOOP_LENGTH);
  const justBefore = sampleLoop(LOOP_LENGTH - 0.15);
  const justAfter = sampleLoop(0.15);

  assert.ok(Math.hypot(atZero.x - atFull.x, atZero.z - atFull.z) < 0.05, 'Start and end should meet cleanly');
  assert.ok(Math.hypot(justBefore.x - justAfter.x, justBefore.z - justAfter.z) < 0.5, 'Adjacent samples across seam must be continuous');
  const dot = justBefore.tx * justAfter.tx + justBefore.tz * justAfter.tz;
  assert.ok(dot > 0.98, `Tangent across seam should be smooth (dot=${dot})`);
});

test('sampleLoop tangent and right-hand normal are unit-length and orthogonal around entire circuit', () => {
  for (let i = 0; i < 64; i++) {
    const s = (i / 64) * LOOP_LENGTH;
    const p = sampleLoop(s);
    const tMag = Math.hypot(p.tx, p.tz);
    const nMag = Math.hypot(p.nx, p.nz);
    const ortho = p.tx * p.nx + p.tz * p.nz;

    assert.ok(Math.abs(tMag - 1) < 1e-4, `Tangent unit length failed at s=${s}`);
    assert.ok(Math.abs(nMag - 1) < 1e-4, `Normal unit length failed at s=${s}`);
    assert.ok(Math.abs(ortho) < 1e-4, `Normal not orthogonal to tangent at s=${s}`);

    // Verify yaw maps local -Z -> (tx, tz)
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    assert.ok(Math.hypot(fx - p.tx, fz - p.tz) < 1e-4, `Yaw forward mismatch at s=${s}`);
  }
});

test('circuit alternates narrow village Dorpsgracht and wide open Bovenwijde lake zones', () => {
  let seenVillage = false;
  let seenCanal = false;
  let seenLake = false;
  let minHw = Infinity;
  let maxHw = 0;

  for (let i = 0; i < 120; i++) {
    const s = (i / 120) * LOOP_LENGTH;
    const p = sampleLoop(s);
    if (p.zone === 'village') seenVillage = true;
    if (p.zone === 'canal') seenCanal = true;
    if (p.zone === 'lake') seenLake = true;
    if (p.halfWidth < minHw) minHw = p.halfWidth;
    if (p.halfWidth > maxHw) maxHw = p.halfWidth;
  }

  assert.equal(seenVillage, true, 'Circuit must include narrow Dorpsgracht village section');
  assert.equal(seenCanal, true, 'Circuit must include transition canal section');
  assert.equal(seenLake, true, 'Circuit must include wide open Bovenwijde lake section');
  assert.ok(minHw <= 5.4, `Expected narrow village halfWidth <= 5.4m, got ${minHw}`);
  assert.ok(maxHw >= 16.0, `Expected wide Bovenwijde lake halfWidth >= 16m, got ${maxHw}`);

  // Start on Dorpsgracht has narrow carving limit ~4.3m, while Bovenwijde midpoint expands > 12m
  const villageLimit = getSkateLimitAt(0);
  const lakeLimit = getSkateLimitAt(LOOP_LENGTH * 0.52);
  assert.ok(villageLimit >= 4.1 && villageLimit <= 4.6, `Village limit expected ~4.3m, got ${villageLimit}`);
  assert.ok(lakeLimit >= 12.0, `Open Bovenwijde limit expected >= 12m, got ${lakeLimit}`);
});

test('wrapLoopS handles negative and multi-lap arc lengths cleanly', () => {
  assert.ok(Math.abs(wrapLoopS(-10) - (LOOP_LENGTH - 10)) < 1e-5);
  assert.ok(Math.abs(wrapLoopS(LOOP_LENGTH * 3 + 42.5) - 42.5) < 1e-5);
});

test('extracted Giethoorn houses, LiDAR terrain, and Bovenwijde lake/islands populate minimap cleanly', () => {
  assert.ok(GIETHOORN_HOUSES.length >= 400, 'Should extract real buildings from /giethoorn-1.dae');
  assert.ok(MINIMAP_LOOP_POINTS.length >= 96, 'Minimap loop points should be populated');
  assert.ok(MINIMAP_HOUSES.length >= 200, 'Minimap houses should be populated');
  assert.ok(MINIMAP_LAKE_POINTS.length >= 50, 'Minimap Bovenwijde lake polygon should be populated');
  assert.equal(MINIMAP_ISLANDS.length, 2, 'Minimap should include both Bovenwijde islands');

  for (const h of GIETHOORN_HOUSES) {
    assert.ok(h.dist >= 7.0, `House at (${h.x},${h.z}) too close to corridor: ${h.dist}m`);
  }

  // Verify LiDAR terrain elevation returns finite heights in village and lake
  const villageElev = sampleTerrainElevation(-35, 60);
  const lakeElev = sampleTerrainElevation(500, 100);
  assert.ok(Number.isFinite(villageElev), 'Village elevation must be finite');
  assert.ok(Number.isFinite(lakeElev), 'Lake elevation must be finite');
  assert.ok(villageElev > lakeElev, `Village ground (${villageElev}) should sit higher than lake bed (${lakeElev})`);

  // Verify loopToWorld offsets laterally by exact distance
  const center = loopToWorld(120, 0);
  const rightEdge = loopToWorld(120, 4.3);
  assert.ok(Math.abs(Math.hypot(rightEdge.x - center.x, rightEdge.z - center.z) - 4.3) < 1e-4);
});

