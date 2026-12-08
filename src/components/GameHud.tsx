import React from 'react';
import {
  MINIMAP_HOUSES,
  MINIMAP_ISLANDS,
  MINIMAP_LAKE_POINTS,
  MINIMAP_LOOP_POINTS,
} from '../game/giethoornLoop';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onTouchControl: (control: 'left' | 'right' | 'duck', active: boolean) => void;
  onTouchStride: () => void;
}

/** Custom inline SVG icon matching the in-world terracotta Koek en Zopie mug */
function MugIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        d="M5 8h11v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8Z"
        fill="#c94226"
        stroke="#101a26"
        strokeWidth="2"
      />
      <rect x="5.5" y="8.5" width="10" height="2.6" fill="#f4ead8" />
      <path
        d="M16 10h2.4a1.6 1.6 0 0 1 1.6 1.6v2.8a1.6 1.6 0 0 1-1.6 1.6H16"
        fill="none"
        stroke="#f4ead8"
        strokeWidth="2.2"
        strokeLinecap="square"
      />
      <path
        d="M8.5 5.5c0-1 .8-1.5.8-2.5M12.5 5.5c0-1 .8-1.5.8-2.5"
        fill="none"
        stroke="#eef5fb"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Custom inline SVG ice skate balance pip (Full vs Empty Hollow Socket) */
function SkateLifePip({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
      {active ? (
        <>
          <path
            d="M6 4h5v7l6 2.5V16H6V4Z"
            fill="#c82b24"
            stroke="#0e1722"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <path d="M4 19h16l1.5-2" fill="none" stroke="#e6f0f8" strokeWidth="2.2" strokeLinecap="square" />
          <path d="M8 16v3M15 16v3" stroke="#b9c9d8" strokeWidth="1.8" />
        </>
      ) : (
        <>
          <path
            d="M6 4h5v7l6 2.5V16H6V4Z"
            fill="rgba(16, 26, 38, 0.45)"
            stroke="rgba(196, 214, 228, 0.4)"
            strokeWidth="1.8"
            strokeDasharray="2 2"
          />
          <path d="M4 19h16" fill="none" stroke="rgba(196, 214, 228, 0.35)" strokeWidth="1.8" />
        </>
      )}
    </svg>
  );
}

function formatLapTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

const MINIMAP_PATH_D =
  MINIMAP_LOOP_POINTS.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.mx * 100).toFixed(1)},${(p.my * 100).toFixed(1)}`).join(' ') +
  ' Z';

const MINIMAP_LAKE_D =
  MINIMAP_LAKE_POINTS.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.mx * 100).toFixed(1)},${(p.my * 100).toFixed(1)}`).join(' ') +
  ' Z';

const MINIMAP_ISLAND_DS = MINIMAP_ISLANDS.map(
  (isl) =>
    isl.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.mx * 100).toFixed(1)},${(p.my * 100).toFixed(1)}`).join(' ') +
    ' Z',
);

const ZONE_LABELS: Record<HudSnapshot['zone'], string> = {
  village: 'DORPSGRACHT',
  canal: 'GRACHT',
  lake: 'BOVENWIJDE',
};

/** Compact retro PS2 corner route map showing Giethoorn village houses, Bovenwijde lake, islands & skating loop */
function GiethoornMinimap({ hud }: { hud: HudSnapshot }) {
  const px = hud.mapX * 100;
  const py = hud.mapY * 100;
  const deg = (hud.mapHeading * 180) / Math.PI;
  const startPt = MINIMAP_LOOP_POINTS[0];
  const zoneLabel = ZONE_LABELS[hud.zone];

  return (
    <div
      className="hidden sm:flex flex-col items-center gap-1 select-none"
      data-testid="hud-minimap"
      data-zone={hud.zone}
      aria-label={`Giethoorn circuit map, ${zoneLabel}, Lap ${hud.lap}`}
    >
      <div className="w-32 bg-[rgba(12,21,31,0.78)] border border-[rgba(206,224,238,0.48)] p-1.5 flex flex-col gap-0.5">
        <div className="flex items-center justify-between font-arcade uppercase text-[9px] font-bold tracking-wider text-[#cfe1f0]">
          <span
            className={hud.zone === 'lake' ? 'text-[#93d8ff]' : 'text-[#cfe1f0]'}
            data-testid="hud-zone"
          >
            {zoneLabel}
          </span>
          <span className="text-[#ffd166]" data-testid="hud-lap">LAP {hud.lap}</span>
        </div>
        <div className="w-full aspect-square overflow-hidden bg-[rgba(19,31,43,0.75)]">
          <svg viewBox="0 0 100 100" className="w-full h-full">
            {/* Real Bovenwijde open lake polygon from /giethoorn-2.svg */}
            <path
              d={MINIMAP_LAKE_D}
              fill="rgba(116, 174, 212, 0.42)"
              stroke="rgba(174, 216, 240, 0.52)"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />

            {/* Real Bovenwijde islands (Hoofdeiland & Zuideiland) */}
            {MINIMAP_ISLAND_DS.map((d, idx) => (
              <path
                key={idx}
                d={d}
                fill="rgba(222, 232, 238, 0.85)"
                stroke="rgba(18, 34, 48, 0.8)"
                strokeWidth="0.7"
              />
            ))}

            {/* Real Giethoorn village & lakefront buildings from /giethoorn-1.dae */}
            <g fill="rgba(226, 206, 180, 0.58)">
              {MINIMAP_HOUSES.map((h, i) => (
                <circle key={i} cx={h.mx * 100} cy={h.my * 100} r={h.r} />
              ))}
            </g>

            {/* Closed Dorpsgracht + Bovenwijde skating circuit */}
            <path
              d={MINIMAP_PATH_D}
              fill="none"
              stroke="rgba(14, 28, 40, 0.92)"
              strokeWidth="4.2"
              strokeLinejoin="round"
            />
            <path
              d={MINIMAP_PATH_D}
              fill="none"
              stroke="#cce8fa"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />

            {/* Start / Finish gate marker on Dorpsgracht */}
            {startPt && (
              <circle
                cx={startPt.mx * 100}
                cy={startPt.my * 100}
                r="2.2"
                fill="#ffd166"
                stroke="#101b29"
                strokeWidth="0.8"
              />
            )}

            {/* Live red skater position + heading chevron */}
            <g transform={`translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
              <polygon
                points="4.8,0 -3.0,-3.1 -1.5,0 -3.0,3.1"
                fill="#e03128"
                stroke="#ffffff"
                strokeWidth="0.9"
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-bold text-[#eef4fa] ps2-stroke">
        <span>RONDE {formatLapTime(hud.lapTime)}</span>
      </div>
    </div>
  );
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onPause,
  onTouchControl,
  onTouchStride,
}) => {
  if (hud.phase !== 'playing') return null;

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-5"
      data-testid="game-hud"
    >
      {/* Top Perimeter Clusters (minimal retro 2004 arcade layout) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Score, Distance & Koek en Zopie Mugs */}
        <div className="flex flex-col items-start">
          <div className="flex items-baseline gap-2.5">
            <span className="font-arcade uppercase tracking-wider text-xs font-bold text-[#dce7f2] ps2-stroke">
              SCORE
            </span>
            {hud.combo > 1 && (
              <span className="font-arcade font-extrabold text-sm tracking-wide text-[#ffd166] ps2-stroke">
                ×{hud.combo} STREAK
              </span>
            )}
          </div>
          <div
            className="font-mono-num font-extrabold text-3xl sm:text-4xl leading-none text-white ps2-stroke"
            aria-label={`Score ${hud.score}`}
            data-testid="hud-score"
          >
            {String(hud.score).padStart(6, '0')}
          </div>

          <div className="mt-1.5 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[#eef4fa] ps2-stroke">
            <span className="font-arcade uppercase tracking-wider text-[#ffd166]" data-testid="hud-lap-badge">
              LAP {hud.lap}
            </span>
            <span aria-hidden="true" className="opacity-60">
              ·
            </span>
            <span className="font-mono-num" data-testid="hud-distance">
              {hud.distance} m
            </span>
            <span aria-hidden="true" className="opacity-60">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-mono-num" data-testid="hud-mugs">
              <MugIcon />
              <span>{hud.mugs}</span>
            </span>
          </div>
        </div>

        {/* Top-Right: Balance Pips, Speedometer & Compact Utility Buttons */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {/* Balance / Life Pips */}
            <div
              className="flex items-center gap-1 mr-1"
              aria-label={`Balance ${hud.lives} of ${hud.maxLives}`}
              data-testid="hud-lives"
            >
              {Array.from({ length: hud.maxLives }).map((_, i) => (
                <SkateLifePip key={i} active={i < hud.lives} />
              ))}
            </div>

            {/* Mute Button */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="pointer-events-auto ps2-btn-secondary w-9 h-9 flex items-center justify-center text-[#eef4fa] cursor-pointer"
            >
              {muted ? (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M11 5L6 9H2v6h4l5 4V5Z" />
                  <path d="M22 9l-6 6M16 9l6 6" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M11 5L6 9H2v6h4l5 4V5Z" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" />
                </svg>
              )}
            </button>

            {/* Pause Button */}
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="pointer-events-auto ps2-btn-secondary w-9 h-9 flex items-center justify-center text-[#eef4fa] cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" />
                <rect x="14" y="5" width="4" height="14" />
              </svg>
            </button>
          </div>

          {/* Crisp Retro Speed Readout */}
          <div className="flex items-baseline gap-1 ps2-stroke">
            <span className="font-mono-num font-extrabold text-xl sm:text-2xl text-white" data-testid="hud-speed">
              {hud.speedKmh}
            </span>
            <span className="font-arcade uppercase text-xs font-bold tracking-wider text-[#d5e3ef]">
              KM/H
            </span>
          </div>
        </div>
      </div>

      {/* Transient Event Callout (upper-center, never blocking skater) */}
      <div className="flex flex-col items-center gap-1.5 -mt-12">
        {hud.lowBridgeAlert && (
          <div
            className="px-3 py-1 bg-[#c82b24] border-2 border-[#f4e2a0] text-white font-arcade font-extrabold tracking-wider text-base sm:text-lg uppercase shadow-md"
            role="status"
          >
            ▼ LOW BRIDGE — HOLD S / ↓ TO DUCK ▼
          </div>
        )}
        {hud.feedbackText && (
          <div
            key={hud.feedbackKey}
            className="font-arcade font-extrabold tracking-wider text-lg sm:text-xl uppercase text-[#ffe082] ps2-stroke"
          >
            {hud.feedbackText}
          </div>
        )}
      </div>

      {/* Bottom Perimeter: Giethoorn Route Minimap (bottom-left) + Slim Stride Rhythm Gauge + Touch Controls */}
      <div className="relative flex flex-col items-center gap-2.5">
        <div className="absolute left-0 bottom-0">
          <GiethoornMinimap hud={hud} />
        </div>

        {/* Compact Stride Rhythm Meter */}
        <div className="flex items-center gap-2.5">
          <span className="font-arcade uppercase tracking-wider text-xs font-bold text-[#e5eef6] ps2-stroke whitespace-nowrap">
            {hud.ducking ? 'TUCKED' : 'STRIDE'}
          </span>
          <div className="relative w-36 sm:w-44 h-2.5 bg-[rgba(12,20,30,0.75)] border border-[rgba(210,226,240,0.55)] overflow-hidden">
            {/* Sweet spot target zone (0.36..0.82) */}
            <div
              className="absolute top-0 bottom-0 bg-[rgba(255,209,102,0.34)] border-x border-[#ffd166]"
              style={{ left: '36%', width: '46%' }}
            />
            {/* Live stride cadence marker */}
            <div
              className="absolute top-0 bottom-0 w-2"
              style={{
                left: `calc(${Math.min(96, Math.round(hud.strideSweetSpot * 100))}% - 4px)`,
                backgroundColor: hud.inSweetSpot ? '#ffd166' : '#f0f6fc',
              }}
            />
          </div>
        </div>

        {/* Compact Mobile / Touch Controls (hidden on desktop viewports) */}
        <div className="flex md:hidden w-full items-center justify-between gap-2 pointer-events-auto">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Carve left"
              onPointerDown={() => onTouchControl('left', true)}
              onPointerUp={() => onTouchControl('left', false)}
              onPointerCancel={() => onTouchControl('left', false)}
              onPointerLeave={() => onTouchControl('left', false)}
              className="ps2-btn-secondary w-14 h-12 font-arcade font-extrabold text-xl text-white"
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Carve right"
              onPointerDown={() => onTouchControl('right', true)}
              onPointerUp={() => onTouchControl('right', false)}
              onPointerCancel={() => onTouchControl('right', false)}
              onPointerLeave={() => onTouchControl('right', false)}
              className="ps2-btn-secondary w-14 h-12 font-arcade font-extrabold text-xl text-white"
            >
              ▶
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Duck under bridge"
              onPointerDown={() => onTouchControl('duck', true)}
              onPointerUp={() => onTouchControl('duck', false)}
              onPointerCancel={() => onTouchControl('duck', false)}
              onPointerLeave={() => onTouchControl('duck', false)}
              className="ps2-btn-secondary px-3.5 h-12 font-arcade font-extrabold text-sm tracking-wider uppercase text-white"
            >
              DUCK
            </button>
            <button
              type="button"
              aria-label="Stride push"
              onPointerDown={() => onTouchStride()}
              className="ps2-btn-primary px-4 h-12 font-arcade font-extrabold text-sm tracking-wider uppercase text-white"
            >
              PUSH
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
