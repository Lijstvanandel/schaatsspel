import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOOP_LENGTH,
  loopToWorld,
  MINIMAP_HOUSES,
  MINIMAP_LOOP_POINTS,
  sampleLoop,
  wrapLoopS,
} from './giethoornLoop';
import { GIETHOORN_HOUSES } from './giethoornMapData';

test('Giethoorn closed loop is C1-continuous across wraparound seam s=0 <-> LOOP_LENGTH', () => {
  assert.ok(LOOP_LENGTH > 600 && LOOP_LENGTH < 1200, `Unexpected loop length: ${LOOP_LENGTH}`);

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

test('wrapLoopS handles negative and multi-lap arc lengths cleanly', () => {
  assert.ok(Math.abs(wrapLoopS(-10) - (LOOP_LENGTH - 10)) < 1e-5);
  assert.ok(Math.abs(wrapLoopS(LOOP_LENGTH * 3 + 42.5) - 42.5) < 1e-5);
});

test('extracted Giethoorn houses stay clear of the frozen skating corridor and populate minimap', () => {
  assert.ok(GIETHOORN_HOUSES.length >= 200, 'Should extract real houses from Giethoorn map');
  assert.ok(MINIMAP_LOOP_POINTS.length >= 64, 'Minimap loop points should be populated');
  assert.ok(MINIMAP_HOUSES.length >= 100, 'Minimap houses should be populated');

  for (const h of GIETHOORN_HOUSES) {
    assert.ok(h.dist >= 7.0, `House at (${h.x},${h.z}) too close to canal: ${h.dist}m`);
  }

  // Verify loopToWorld offsets laterally by exact distance
  const center = loopToWorld(120, 0);
  const rightEdge = loopToWorld(120, 4.3);
  assert.ok(Math.abs(Math.hypot(rightEdge.x - center.x, rightEdge.z - center.z) - 4.3) < 1e-4);
});
