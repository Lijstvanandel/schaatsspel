/**
 * Curvilinear canal path projection for Giethoorn Ice Run 2004.
 *
 * Coordinate contract:
 * - Simulation physics, steering, lane alignment, obstacle spawning, and collisions
 *   all execute in straight canal-local coordinates (u, z), where:
 *     u = lateral offset from canal centerline (in [-CANAL_HALF_WIDTH, +CANAL_HALF_WIDTH])
 *     z = longitudinal coordinate relative to the skater (z = 0 at skater, negative ahead)
 * - The 3D renderer maps every canal vertex, bank, cottage, tree, bridge, obstacle,
 *   mug, scuff, and spray particle via:
 *     worldX = u + getCanalCurveOffsetX(z, distance)
 *     worldYaw = baseYaw + getCanalCurveYaw(z, distance)
 * - Because both offset(0, d) === 0 and dOffset/dz(0, d) === 0 for every distance d,
 *   the player plane z = 0 stays strictly straight and tangent-aligned with gameplay
 *   collisions while the canal ahead sweeps gently toward the wooden bridge.
 */

function rawCanalCenterX(s: number): number {
  return -Math.cos(s * 0.021) * 7.6 + Math.sin(s * 0.0105) * 4.6;
}

function rawCanalSlope(s: number): number {
  return Math.sin(s * 0.021) * 7.6 * 0.021 + Math.cos(s * 0.0105) * 4.6 * 0.0105;
}

/**
 * Lateral world-X curve offset at relative longitudinal position `z` (negative ahead)
 * for current travel `distance`. Strictly 0 with 0 slope at z = 0.
 */
export function getCanalCurveOffsetX(z: number, distance: number): number {
  const s0 = distance;
  const s = distance - z;
  const delta = rawCanalCenterX(s) - rawCanalCenterX(s0) - rawCanalSlope(s0) * -z;
  // Gentle quadratic-onset taper: zero at z = 0, full smooth sweep toward bridge & horizon
  const absZ = Math.abs(z);
  const ramp = Math.min(1, absZ / 36);
  const weight = 0.58 + 0.24 * ramp;
  // Softly bound far-horizon deviation so scenery stays well-framed inside camera frustum
  const scaled = delta * weight;
  const maxOffset = 15.5;
  return Math.tanh(scaled / maxOffset) * maxOffset;
}

/**
 * Tangent yaw angle (radians around +Y) of the curving canal at relative position `z`.
 * Positive yaw rotates the forward (-Z) vector toward -X (left); negative rotates toward +X (right).
 */
export function getCanalCurveYaw(z: number, distance: number): number {
  const dz = 0.75;
  const xAhead = getCanalCurveOffsetX(z - dz, distance);
  const xBehind = getCanalCurveOffsetX(z + dz, distance);
  return Math.atan2(xBehind - xAhead, 2 * dz);
}
