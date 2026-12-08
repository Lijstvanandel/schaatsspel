import type { RouteZone } from './giethoornMapData';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ObstacleKind =
  | 'skater_glide'
  | 'skater_weave'
  | 'skater_oncoming'
  | 'snowdrift'
  | 'ice_crack'
  | 'bridge_low'
  | 'bridge_pillars';

export interface InputState {
  left: boolean;
  right: boolean;
  duck: boolean;
  stridePressed: boolean;
}

export interface PlayerState {
  x: number;
  vx: number;
  speed: number;
  lean: number;
  crouch: number; // 0 = upright, 1 = full duck
  strideTimer: number; // seconds since last push
  strideSide: -1 | 1; // alternates left/right push
  strideAnimPhase: number; // distance-synced skating animation phase
  strideKick: number; // decaying visual impulse from push (0..1)
  strideBuffer: number; // buffered input window (seconds)
  lives: number;
  maxLives: number;
  invulnTimer: number;
  wipeoutTimer: number;
  hitFlashTimer: number;
}

export interface ObstacleEntity {
  id: number;
  kind: ObstacleKind;
  x: number;
  baseX: number;
  z: number; // negative = ahead of player, 0 = player plane, >0 = behind
  width: number;
  depth: number;
  height: number;
  clearanceY?: number; // for low bridges: duck below this Y
  pillarXs?: number[]; // for pillar bridges: x positions of support piers in canal
  pillarRadius?: number;
  speed: number; // forward speed along canal (-Z direction); negative = oncoming
  weaveAmp: number;
  weaveFreq: number;
  weavePhase: number;
  variant: number; // visual outfit / snowdrift shape seed
  passed: boolean;
  hit: boolean;
}

export interface MugEntity {
  id: number;
  x: number;
  z: number;
  bobPhase: number;
  collected: boolean;
}

export interface SimEvent {
  type:
    | 'stride_perfect'
    | 'stride_normal'
    | 'mug_collect'
    | 'bridge_duck_bonus'
    | 'lap_complete'
    | 'hit_obstacle'
    | 'kerb_scrape'
    | 'wipeout'
    | 'game_over';
  x?: number;
  points?: number;
  combo?: number;
  intensity?: number;
  lap?: number;
  lapTime?: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  distance: number;
  lap: number;
  lapProgress: number; // 0..1 around the Giethoorn canal circuit
  lapTime: number; // current lap elapsed seconds
  bestLapTime: number | null; // fastest completed lap seconds
  loopLength: number; // circuit length in meters
  mapX: number; // normalized [0..1] minimap X
  mapY: number; // normalized [0..1] minimap Y
  mapHeading: number; // 2D canvas/SVG heading radians (0 = right, PI/2 = down)
  zone: RouteZone; // 'village' (Dorpsgracht) | 'canal' | 'lake' (Bovenwijde)
  halfWidth: number; // current navigable ice half-width (meters)
  speedKmh: number;
  mugs: number;
  combo: number;
  lives: number;
  maxLives: number;
  ducking: boolean;
  lowBridgeAlert: boolean;
  strideSweetSpot: number; // 0..1 normalized position on rhythm bar
  inSweetSpot: boolean;
  feedbackText: string;
  feedbackKey: number;
  isNewBest: boolean;
}

export const WORLD = {
  CANAL_HALF_WIDTH: 5.2,
  SKATE_LIMIT_X: 4.3,
  SPAWN_Z: -136,
  DESPAWN_Z: 20,
  PLAYER_HALF_WIDTH: 0.42,
  PLAYER_STAND_HEIGHT: 1.72,
  PLAYER_DUCK_HEIGHT: 0.9,
  LOW_BRIDGE_CLEARANCE: 1.24,
  BASE_CRUISE_SPEED: 11.5,
  MAX_CRUISE_SPEED: 16.5,
  MAX_BOOST_SPEED: 25.5,
  STRIDE_SWEET_MIN: 0.34,
  STRIDE_SWEET_MAX: 0.78,
  STRIDE_COOLDOWN_MIN: 0.22,
} as const;
