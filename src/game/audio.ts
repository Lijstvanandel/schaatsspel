/**
 * Procedural retro 2004 PS2-style Web Audio API synthesizer for Giethoorn Ice Run.
 * Zero external audio files — generates authentic ice-blade scrapes, stride pushes,
 * carving edge hiss, Koek en Zopie pickup chimes, duck whooshes, and wipeout crunches.
 */
export class RetroIceAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private glideSource: AudioBufferSourceNode | null = null;
  private glideFilter: BiquadFilterNode | null = null;
  private glideGain: GainNode | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.62, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Lazily unlock AudioContext on first user gesture */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.62;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
        this.startContinuousGlideLoop();
      } catch {
        this.ctx = null;
      }
    } else if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const len = sampleRate * 2;
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    // Slightly quantized retro 22kHz-flavored crisp noise for authentic PS2 ice texture
    let hold = 0;
    for (let i = 0; i < len; i++) {
      if (i % 2 === 0) {
        hold = Math.random() * 2 - 1;
      }
      data[i] = hold;
    }
    return buf;
  }

  private startContinuousGlideLoop(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 1.9;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.glideSource = src;
    this.glideFilter = filter;
    this.glideGain = gain;
  }

  /**
   * Modulate continuous ice scraping & carving edge hiss based on forward speed and turn velocity.
   */
  public updateGlide(active: boolean, speed: number, lateralSpeed: number): void {
    if (!this.ctx || !this.glideGain || !this.glideFilter) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || this.ctx.state !== 'running') {
      this.glideGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const speedNorm = Math.min(1, speed / 22);
    const carveNorm = Math.min(1, Math.abs(lateralSpeed) / 9);
    // Louder, sharper, higher-pitched scrape when carving hard on blade edges!
    const targetGain = 0.04 + speedNorm * 0.055 + carveNorm * 0.16;
    const targetFreq = 1350 + speedNorm * 700 + carveNorm * 2200;
    const targetQ = 1.5 + carveNorm * 2.4;

    this.glideGain.gain.setTargetAtTime(targetGain, now, 0.045);
    this.glideFilter.frequency.setTargetAtTime(targetFreq, now, 0.045);
    this.glideFilter.Q.setTargetAtTime(targetQ, now, 0.05);
  }

  /** Crisp skate blade push/stride scrape ("shhhk-clack!") */
  public playStride(perfect: boolean, combo = 1): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // 1. Filtered ice shave burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((perfect ? 2600 : 1950) * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.17);
    filter.Q.value = perfect ? 2.6 : 1.7;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(perfect ? 0.34 : 0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.4, 0.2);

    // 2. Retro steel blade clack + subtle rising pitch accent on perfect rhythmic combo
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const baseHz = (perfect ? 320 + combo * 48 : 220) * pitchJitter;
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.55, now + 0.075);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(perfect ? 0.15 : 0.08, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Warm retro arcade chord arpeggio for collecting a Koek en Zopie mug */
  public playMugPickup(combo = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    const transpose = 1 + Math.min(4, combo - 1) * 0.06;

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(freq * transpose, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /** Crisp whoosh + arcade ping when ducking cleanly beneath a low bridge */
  public playDuckBonus(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.14);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** Celebratory retro 2004 arcade fanfare upon completing a full lap of Giethoorn */
  public playLapComplete(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(freq, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Heavy wooden/ice collision crunch + skid */
  public playImpact(wipeout = false): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Low thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(wipeout ? 130 : 165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (wipeout ? 0.34 : 0.18));

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(wipeout ? 0.36 : 0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (wipeout ? 0.36 : 0.2));

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (wipeout ? 0.38 : 0.22));

    // Snow/ice crunch noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1400, now);
    flt.frequency.exponentialRampToValueAtTime(320, now + 0.28);

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    src.connect(flt);
    flt.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random(), 0.32);
  }

  /** Subtle wooden kerb bump */
  public playKerbScrape(intensity = 0.5): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public dispose(): void {
    try {
      this.glideSource?.stop();
      this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.glideSource = null;
    this.glideFilter = null;
    this.glideGain = null;
    this.masterGain = null;
  }
}
