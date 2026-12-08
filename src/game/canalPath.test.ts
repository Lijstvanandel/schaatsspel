import assert from 'node:assert/strict';
import test from 'node:test';
import { getCanalCurveOffsetX, getCanalCurveYaw } from './canalPath';

test('canal curve has zero offset and zero tangent slope at player plane z = 0', () => {
  for (const dist of [0, 12.5, 62, 145, 310, 540]) {
    assert.equal(getCanalCurveOffsetX(0, dist), 0);
    assert.ok(
      Math.abs(getCanalCurveYaw(0, dist)) < 0.005,
      `expected near-zero yaw at z=0 for dist=${dist}, got ${getCanalCurveYaw(0, dist)}`,
    );
  }
});

test('canal curves gently toward the opening wooden bridge at z = -62', () => {
  const bridgeOffset = getCanalCurveOffsetX(-62, 0);
  assert.ok(
    Math.abs(bridgeOffset) >= 3.0 && Math.abs(bridgeOffset) <= 8.5,
    `expected gentle visible curve (3..8.5m) at bridge z=-62, got ${bridgeOffset}`,
  );
  const nearOffset = getCanalCurveOffsetX(-8, 0);
  assert.ok(
    Math.abs(nearOffset) < 0.35,
    `expected smooth near-player onset (<0.35m at z=-8), got ${nearOffset}`,
  );
});

test('canal yaw stays smoothly bounded across long runs without sharp kinks', () => {
  for (let dist = 0; dist <= 600; dist += 25) {
    for (let z = -120; z <= 15; z += 15) {
      const yaw = getCanalCurveYaw(z, dist);
      assert.ok(
        Math.abs(yaw) < 0.34,
        `expected gentle canal yaw (<0.34 rad) at dist=${dist}, z=${z}, got ${yaw}`,
      );
    }
  }
});
