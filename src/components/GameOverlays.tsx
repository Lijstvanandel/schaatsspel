import React from 'react';
import { HudSnapshot } from '../game/types';

interface GameOverlaysProps {
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

/** Bespoke inline SVG retro 2004 PS2 winter-sports title emblem for Giethoorn Ice Run */
function GiethoornTitleEmblem() {
  return (
    <svg
      viewBox="0 0 560 156"
      className="w-[min(520px,90vw)] h-auto drop-shadow-[0_6px_0_rgba(12,22,34,0.68)]"
      role="img"
      aria-label="Giethoorn Ice Run 2004"
    >
      {/* Vintage Dutch wooden footbridge arch silhouette above lettering */}
      <path
        d="M150 42 L212 22 L348 22 L410 42"
        fill="none"
        stroke="#221912"
        strokeWidth="7"
        strokeLinecap="square"
      />
      <path
        d="M156 42 L214 24 L346 24 L404 42"
        fill="none"
        stroke="#8d6a46"
        strokeWidth="3.5"
        strokeLinecap="square"
      />
      {/* Vertical bridge posts */}
      <g stroke="#221912" strokeWidth="4">
        <line x1="214" y1="22" x2="214" y2="44" />
        <line x1="280" y1="22" x2="280" y2="44" />
        <line x1="346" y1="22" x2="346" y2="44" />
      </g>

      {/* Main slanted 2004 arcade wordmark: GIETHOORN */}
      <text
        x="280"
        y="96"
        textAnchor="middle"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="800"
        fontStyle="italic"
        fontSize="74"
        letterSpacing="3"
        fill="#f7fafc"
        stroke="#101b29"
        strokeWidth="9"
        paintOrder="stroke fill"
      >
        GIETHOORN
      </text>

      {/* Crimson banner bar with ICE RUN · 2004 */}
      <polygon
        points="116,108 444,108 432,144 104,144"
        fill="#c82b24"
        stroke="#101b29"
        strokeWidth="4"
      />
      <polygon points="122,112 438,112 434,118 120,118" fill="#e56358" opacity="0.55" />
      <text
        x="274"
        y="135"
        textAnchor="middle"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="800"
        fontSize="26"
        letterSpacing="6"
        fill="#fff7e8"
      >
        ICE RUN · 2004
      </text>
    </svg>
  );
}

export const GameOverlays: React.FC<GameOverlaysProps> = ({
  hud,
  onStart,
  onResume,
  onRestart,
  onTitle,
}) => {
  if (hud.phase === 'title') {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex flex-col items-center justify-between py-8 sm:py-10 px-4">
        {/* Upper Sky Negative-Space Title Lockup + Primary Start CTA */}
        <div className="flex flex-col items-center gap-4 mt-1 sm:mt-3">
          <GiethoornTitleEmblem />

          <div className="flex flex-col items-center gap-2.5 pointer-events-auto">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="ps2-btn-primary px-11 py-3 font-arcade font-extrabold uppercase tracking-[0.16em] text-2xl text-white cursor-pointer whitespace-nowrap"
            >
              SKATE
            </button>

            {hud.bestScore > 0 && (
              <div className="font-mono-num text-xs sm:text-sm font-bold text-white ps2-stroke">
                BEST {String(hud.bestScore).padStart(6, '0')}
              </div>
            )}
          </div>
        </div>

        {/* Flat, Borderless Single-Line Control Hint in Bottom Safe Margin */}
        <div className="px-3 py-1 bg-[rgba(14,24,36,0.52)] text-center font-medium text-xs sm:text-sm text-white ps2-stroke tracking-wide">
          ← / → or A / D Carve &nbsp;·&nbsp; ↑ / W / Space Stride &nbsp;·&nbsp; ↓ / S Duck &nbsp;·&nbsp; P Pause &nbsp;·&nbsp; M Mute
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[rgba(10,18,28,0.48)]"
        role="dialog"
        aria-modal="true"
        aria-label="Game Paused"
      >
        <div className="ps2-panel w-full max-w-sm p-6 flex flex-col items-center gap-5">
          <h2 className="font-arcade font-extrabold uppercase tracking-[0.14em] text-3xl text-white ps2-stroke">
            PAUSED
          </h2>

          <div className="w-full grid grid-cols-3 gap-2 text-center border-y border-[rgba(206,222,236,0.22)] py-3">
            <div>
              <div className="font-arcade uppercase text-xs text-[#adc2d6]">Score</div>
              <div className="font-mono-num font-bold text-lg text-white">{hud.score}</div>
            </div>
            <div>
              <div className="font-arcade uppercase text-xs text-[#adc2d6]">Distance</div>
              <div className="font-mono-num font-bold text-lg text-white">{hud.distance}m</div>
            </div>
            <div>
              <div className="font-arcade uppercase text-xs text-[#adc2d6]">Mugs</div>
              <div className="font-mono-num font-bold text-lg text-[#ffd166]">{hud.mugs}</div>
            </div>
          </div>

          <div className="w-full flex flex-col gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onResume();
              }}
              className="ps2-btn-primary w-full py-2.5 font-arcade font-extrabold uppercase tracking-[0.14em] text-xl text-white cursor-pointer"
            >
              RESUME
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                className="ps2-btn-secondary py-2 font-arcade font-bold uppercase tracking-wider text-base text-[#eef4fa] cursor-pointer"
              >
                RESTART
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTitle();
                }}
                className="ps2-btn-secondary py-2 font-arcade font-bold uppercase tracking-wider text-base text-[#eef4fa] cursor-pointer"
              >
                TITLE
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'gameover') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[rgba(10,18,28,0.56)]"
        role="dialog"
        aria-modal="true"
        aria-label="Run Complete"
      >
        <div className="ps2-panel w-full max-w-md p-6 flex flex-col items-center gap-5">
          <div className="text-center">
            <h2 className="font-arcade font-extrabold uppercase tracking-[0.14em] text-4xl text-white ps2-stroke">
              WIPEOUT!
            </h2>
            {hud.isNewBest && (
              <div className="mt-1 font-arcade font-extrabold uppercase tracking-[0.16em] text-sm text-[#ffd166]">
                NEW CANAL RECORD
              </div>
            )}
          </div>

          <div className="w-full grid grid-cols-2 gap-3 border-y border-[rgba(206,222,236,0.24)] py-4">
            <div className="text-center">
              <div className="font-arcade uppercase text-xs tracking-wider text-[#adc2d6]">
                Final Score
              </div>
              <div className="font-mono-num font-extrabold text-2xl text-white" data-testid="gameover-score">
                {String(hud.score).padStart(6, '0')}
              </div>
            </div>
            <div className="text-center">
              <div className="font-arcade uppercase text-xs tracking-wider text-[#adc2d6]">
                Best Score
              </div>
              <div className="font-mono-num font-extrabold text-2xl text-[#ffd166]">
                {String(hud.bestScore).padStart(6, '0')}
              </div>
            </div>
            <div className="text-center">
              <div className="font-arcade uppercase text-xs tracking-wider text-[#adc2d6]">
                Lap / Distance
              </div>
              <div className="font-mono-num font-bold text-xl text-white">
                Lap {hud.lap} · {hud.distance} m
              </div>
            </div>
            <div className="text-center">
              <div className="font-arcade uppercase text-xs tracking-wider text-[#adc2d6]">
                Koek en Zopie
              </div>
              <div className="font-mono-num font-bold text-xl text-[#ffb88c]">{hud.mugs} Mugs</div>
            </div>
          </div>

          <div className="w-full flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="ps2-btn-primary w-full py-3 font-arcade font-extrabold uppercase tracking-[0.14em] text-xl text-white cursor-pointer"
            >
              SKATE AGAIN
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onTitle();
              }}
              className="ps2-btn-secondary w-full py-2 font-arcade font-bold uppercase tracking-wider text-base text-[#eef4fa] cursor-pointer"
            >
              RETURN TO TITLE
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
