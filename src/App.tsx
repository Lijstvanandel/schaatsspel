import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameOverlays } from './components/GameOverlays';
import { GiethoornGameEngine } from './game/scene';
import { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
  distance: 0,
  lap: 1,
  lapProgress: 0,
  lapTime: 0,
  bestLapTime: null,
  loopLength: 1646,
  mapX: 0.13,
  mapY: 0.52,
  mapHeading: -Math.PI / 2,
  zone: 'village',
  halfWidth: 5.2,
  speedKmh: 36,
  mugs: 0,
  combo: 1,
  lives: 3,
  maxLives: 3,
  ducking: false,
  lowBridgeAlert: false,
  strideSweetSpot: 0.5,
  inSweetSpot: true,
  feedbackText: '',
  feedbackKey: 0,
  isNewBest: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GiethoornGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);

  // Mount Three.js WebGL engine once in an isolated sibling container
  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const startZone = params.get('zone') === 'lake' ? 'lake' : 'village';

    const engine = new GiethoornGameEngine(
      mountEl,
      (snapshot) => {
        setHud(snapshot);
      },
      autostart,
      startZone,
    );
    engineRef.current = engine;

    const onKeyMuteSync = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !e.repeat) {
        setMuted(engine.isMuted());
      }
    };
    window.addEventListener('keydown', onKeyMuteSync);

    return () => {
      window.removeEventListener('keydown', onKeyMuteSync);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    if (!engineRef.current) return;
    setMuted(engineRef.current.toggleMute());
  }, []);

  const handleTouchControl = useCallback((control: 'left' | 'right' | 'duck', active: boolean) => {
    engineRef.current?.setTouchControl(control, active);
  }, []);

  const handleTouchStride = useCallback(() => {
    engineRef.current?.triggerTouchStride();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#b7c6d4]">
      {/* Isolated WebGL canvas mount — never re-mounted on React HUD state updates */}
      <div
        ref={mountRef}
        data-testid="giethoorn-canvas-mount"
        className="absolute inset-0 w-full h-full"
      />

      {/* Minimal Retro 2004 Arcade HUD */}
      <GameHud
        hud={hud}
        muted={muted}
        onToggleMute={handleToggleMute}
        onPause={handlePause}
        onTouchControl={handleTouchControl}
        onTouchStride={handleTouchStride}
      />

      {/* Title Screen, Pause Modal & Game Over Modal */}
      <GameOverlays
        hud={hud}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleStart}
        onTitle={handleTitle}
      />
    </main>
  );
}
