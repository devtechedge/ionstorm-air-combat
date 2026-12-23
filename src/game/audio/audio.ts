/**
 * Procedural WebAudio soundscape for IONSTORM: SKYFRONT.
 * Nothing is loaded from the network: every effect is synthesised from
 * oscillators, filtered noise and gain envelopes. The context is created on
 * the first user gesture so mobile autoplay policies stay happy.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  private eng: { o1: OscillatorNode; o2: OscillatorNode; lp: BiquadFilterNode; g: GainNode } | null = null;
  private ab: { src: AudioBufferSourceNode; bp: BiquadFilterNode; g: GainNode } | null = null;
  private wind: { src: AudioBufferSourceNode; bp: BiquadFilterNode; g: GainNode } | null = null;
  private lockTone: { osc: OscillatorNode; g: GainNode } | null = null;
  private ionTone: { osc: OscillatorNode; g: GainNode } | null = null;
  private music: { oscs: OscillatorNode[]; g: GainNode; lp: BiquadFilterNode; lfo: OscillatorNode } | null = null;

  private soundOn = true;
  private musicOn = true;
  private locked = false;
  private incoming = false;
  private charging = 0;
  private engineThrottle = 0.7;
  private engineAb = false;
  private engineSpeed = 220;

  private nextWarn = 0;
  private warnFlip = false;
  private nextLockBeep = 0;
  private nextShootBlip = 0;

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state !== "closed";
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.5;
      this.musicBus.connect(this.master);

      // 2 second white-noise bed reused by every noise-based effect.
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      this.noise = buf;

      this.buildEngine();
      this.buildTones();
      this.setMix(this.soundOn, this.musicOn);
      this.applyEngine(0.05);
    } catch {
      this.ctx = null;
    }
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  /* ------------------------------------------------------------------ */
  /*  Persistent voices                                                   */
  /* ------------------------------------------------------------------ */

  private buildEngine(): void {
    const ctx = this.ctx!;
    // Core turbine hum
    const o1 = ctx.createOscillator();
    o1.type = "sawtooth";
    o1.frequency.value = 68;
    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.value = 102;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g).connect(this.sfxBus!);
    o1.start();
    o2.start();
    this.eng = { o1, o2, lp, g };

    // Afterburner roar
    const abSrc = ctx.createBufferSource();
    abSrc.buffer = this.noise;
    abSrc.loop = true;
    const abBp = ctx.createBiquadFilter();
    abBp.type = "bandpass";
    abBp.frequency.value = 760;
    abBp.Q.value = 0.55;
    const abG = ctx.createGain();
    abG.gain.value = 0;
    abSrc.connect(abBp).connect(abG).connect(this.sfxBus!);
    abSrc.start();
    this.ab = { src: abSrc, bp: abBp, g: abG };

    // Wind rush
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = this.noise;
    wSrc.loop = true;
    wSrc.playbackRate.value = 1.3;
    const wBp = ctx.createBiquadFilter();
    wBp.type = "bandpass";
    wBp.frequency.value = 560;
    wBp.Q.value = 0.5;
    const wG = ctx.createGain();
    wG.gain.value = 0;
    wSrc.connect(wBp).connect(wG).connect(this.sfxBus!);
    wSrc.start();
    this.wind = { src: wSrc, bp: wBp, g: wG };
  }

  private buildTones(): void {
    const ctx = this.ctx!;
    // Continuous missile lock tone
    const lOsc = ctx.createOscillator();
    lOsc.type = "square";
    lOsc.frequency.value = 1180;
    const lG = ctx.createGain();
    lG.gain.value = 0;
    const lF = ctx.createBiquadFilter();
    lF.type = "bandpass";
    lF.frequency.value = 1180;
    lF.Q.value = 2.5;
    lOsc.connect(lF).connect(lG).connect(this.sfxBus!);
    lOsc.start();
    this.lockTone = { osc: lOsc, g: lG };

    // Ion charge whine
    const iOsc = ctx.createOscillator();
    iOsc.type = "sawtooth";
    iOsc.frequency.value = 120;
    const iG = ctx.createGain();
    iG.gain.value = 0;
    const iF = ctx.createBiquadFilter();
    iF.type = "lowpass";
    iF.frequency.value = 900;
    iOsc.connect(iF).connect(iG).connect(this.sfxBus!);
    iOsc.start();
    this.ionTone = { osc: iOsc, g: iG };

    // Ambient pad (starts silent)
    const g = ctx.createGain();
    g.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    lp.Q.value = 0.8;
    const oscs: OscillatorNode[] = [];
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();
    for (const [freq, type, detune] of [
      [55, "sawtooth", -6],
      [82.4, "triangle", 4],
      [110, "sine", 0],
      [164.8, "sine", 7],
    ] as [number, OscillatorType, number][]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      const og = ctx.createGain();
      og.gain.value = type === "sawtooth" ? 0.16 : 0.24;
      o.connect(og).connect(lp);
      o.start();
      oscs.push(o);
    }
    lp.connect(g).connect(this.musicBus!);
    this.music = { oscs, g, lp, lfo };
  }

  /* ------------------------------------------------------------------ */
  /*  Mix / ambience                                                      */
  /* ------------------------------------------------------------------ */

  setMix(sound: boolean, music: boolean): void {
    this.soundOn = sound;
    this.musicOn = music;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxBus?.gain.setTargetAtTime(sound ? 0.9 : 0, t, 0.05);
    this.musicBus?.gain.setTargetAtTime(music ? 0.42 : 0, t, 0.2);
  }

  startMusic(weather: "clear" | "storm" | "ion" | "eclipse" = "clear"): void {
    if (!this.ctx || !this.music) return;
    const roots: Record<string, number> = { clear: 55, storm: 49, ion: 46.25, eclipse: 41.2 };
    const root = roots[weather] ?? 55;
    const ratios = [1, 1.5, 2, 3];
    this.music.oscs.forEach((o, i) => {
      o.frequency.setTargetAtTime(root * ratios[i], this.ctx!.currentTime, 0.6);
    });
    this.music.g.gain.setTargetAtTime(0.8, this.ctx.currentTime, 0.8);
  }

  stopMusic(): void {
    if (!this.ctx || !this.music) return;
    this.music.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
  }

  setEngine(throttle: number, afterburner: boolean, speed: number): void {
    this.engineThrottle = throttle;
    this.engineAb = afterburner;
    this.engineSpeed = speed;
    this.applyEngine(0.06);
  }

  private applyEngine(tc: number): void {
    if (!this.ctx || !this.eng || !this.ab || !this.wind) return;
    const t = this.ctx.currentTime;
    const thr = this.engineThrottle;
    const spd = this.engineSpeed;
    const ab = this.engineAb;
    const f = 40 + thr * 44 + spd * 0.045;
    this.eng.o1.frequency.setTargetAtTime(f, t, tc);
    this.eng.o2.frequency.setTargetAtTime(f * 1.5, t, tc);
    this.eng.lp.frequency.setTargetAtTime(260 + thr * 420 + spd * 0.4 + (ab ? 380 : 0), t, tc);
    this.eng.g.gain.setTargetAtTime(0.028 + thr * 0.085 + (ab ? 0.04 : 0), t, tc);
    this.ab.g.gain.setTargetAtTime(ab ? 0.2 : 0, t, ab ? 0.05 : 0.16);
    this.ab.bp.frequency.setTargetAtTime(620 + spd * 0.8, t, tc);
    this.wind.bp.frequency.setTargetAtTime(380 + spd * 2.2, t, tc);
    this.wind.g.gain.setTargetAtTime(Math.min(0.16, 0.01 + (spd / 512) * 0.14), t, tc);
  }

  setLockState(locked: boolean): void {
    this.locked = locked;
  }

  setIncoming(active: boolean): void {
    this.incoming = active;
  }

  setIonCharge(charge: number): void {
    this.charging = charge;
  }

  /** Called every frame (cheap: only ramps two gains and schedules beeps). */
  tick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const on = this.soundOn;
    if (this.lockTone) {
      const target = on && this.locked ? 0.05 : 0;
      this.lockTone.g.gain.setTargetAtTime(target, t, 0.025);
    }
    if (this.ionTone) {
      const c = Math.min(1, Math.max(0, this.charging));
      this.ionTone.g.gain.setTargetAtTime(on && c > 0.02 ? 0.02 + c * 0.09 : 0, t, 0.03);
      this.ionTone.osc.frequency.setTargetAtTime(95 + c * 620, t, 0.03);
    }
    if (on && this.incoming && t > this.nextWarn) {
      this.warnFlip = !this.warnFlip;
      this.beep(this.warnFlip ? 880 : 660, 0.085, 0.1, "square");
      this.nextWarn = t + (this.warnFlip ? 0.16 : 0.22);
    }
    // Locking chirps while acquiring
    if (on && this.lockProgress > 0.02 && this.lockProgress < 0.995 && t > this.nextLockBeep) {
      this.beep(720 + this.lockProgress * 520, 0.045, 0.05, "triangle");
      this.nextLockBeep = t + Math.max(0.07, 0.24 - this.lockProgress * 0.16);
    }
    void this.nextShootBlip;
  }

  lockProgress = 0;

  /* ------------------------------------------------------------------ */
  /*  One-shot effects                                                    */
  /* ------------------------------------------------------------------ */

  private beep(freq: number, dur: number, peak: number, type: OscillatorType = "square"): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.sfxBus!);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noiseBurst(dur: number, peak: number, filterType: BiquadFilterType, f0: number, f1: number, q = 0.8, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn || !this.noise) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(t, Math.random() * 1.4, dur + 0.05);
  }

  private sweep(f0: number, f1: number, dur: number, peak: number, type: OscillatorType = "sawtooth", delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    o.connect(g).connect(this.sfxBus!);
    o.start(t);
    o.stop(t + dur + 0.04);
  }

  cannon(): void {
    this.noiseBurst(0.075, 0.34, "bandpass", 1700, 420, 0.9);
    this.sweep(170, 60, 0.07, 0.22, "triangle");
  }

  enemyCannon(distFactor: number): void {
    const v = Math.max(0.05, Math.min(0.2, 0.2 * distFactor));
    this.noiseBurst(0.06, v, "bandpass", 980, 360, 1.1);
  }

  hitTick(): void {
    this.beep(1320, 0.035, 0.06, "triangle");
  }

  shieldHit(): void {
    this.beep(560, 0.09, 0.07, "sine");
    this.noiseBurst(0.09, 0.09, "highpass", 1400, 700, 0.6);
  }

  missileLaunch(hostile = false): void {
    this.noiseBurst(0.55, 0.36, "bandpass", hostile ? 480 : 720, 2400, 0.9);
    this.sweep(hostile ? 130 : 190, 620, 0.45, 0.14, "sawtooth");
  }

  ionFire(): void {
    this.sweep(920, 140, 0.5, 0.3, "sawtooth");
    this.sweep(1400, 220, 0.42, 0.12, "square", 0.02);
    this.noiseBurst(0.4, 0.16, "bandpass", 2400, 800, 1.5);
  }

  ionReady(): void {
    this.beep(980, 0.07, 0.06, "triangle");
    this.beep(1320, 0.09, 0.06, "triangle");
  }

  explosion(size = 1): void {
    const s = Math.min(2, Math.max(0.5, size));
    this.noiseBurst(0.85 * s, 0.55, "lowpass", 1800, 90, 0.6);
    this.sweep(120, 32, 0.55 * s, 0.45, "sine");
    this.noiseBurst(0.25, 0.22, "highpass", 2200, 500, 0.7);
  }

  flare(): void {
    this.noiseBurst(0.32, 0.26, "highpass", 2400, 900, 0.7);
    this.sweep(700, 1500, 0.16, 0.07, "triangle");
  }

  shieldBurst(): void {
    this.sweep(180, 880, 0.35, 0.2, "sawtooth");
    this.noiseBurst(0.55, 0.28, "bandpass", 1300, 3200, 1.2);
    this.beep(660, 0.25, 0.08, "sine");
  }

  damageAlarm(): void {
    this.beep(340, 0.14, 0.11, "sawtooth");
    this.noiseBurst(0.2, 0.16, "lowpass", 700, 120, 0.5);
  }

  uiClick(): void {
    this.beep(720, 0.045, 0.05, "triangle");
  }

  uiConfirm(): void {
    this.beep(520, 0.07, 0.06, "triangle");
    this.beep(880, 0.11, 0.07, "triangle");
  }

  radioBlip(): void {
    this.beep(1240, 0.05, 0.05, "sine");
    this.beep(1560, 0.07, 0.045, "sine");
  }

  togglePause(paused: boolean): void {
    this.beep(paused ? 420 : 640, 0.09, 0.06, "triangle");
    const ctx = this.ctx;
    if (!ctx || ctx.state === "closed") return;
    // suspend()/resume() reject if the context closes mid-transition (for
    // example when the sortie is aborted right after resuming), so swallow
    // those rejections rather than letting them surface as unhandled errors.
    if (paused) {
      if (ctx.state === "running") void ctx.suspend().catch(() => undefined);
    } else if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  }

  dispose(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      this.stopMusic();
    } catch {
      /* ignore */
    }
    // Drop the reference before closing so no pending tick or event callback
    // can touch a context that is in the middle of shutting down.
    this.ctx = null;
    try {
      if (ctx.state !== "closed") void ctx.close().catch(() => undefined);
    } catch {
      /* ignore */
    }
  }
}
