import * as THREE from "three";
import { clamp, clamp01, damp, TAU } from "@/game/core/math";
import type { CameraMode, Difficulty, MissionResult } from "@/game/core/types";
import type { Settings } from "@/game/state/profile";
import type { LoadoutId, UpgradeId } from "@/game/data/aircraft";
import { Simulation, PLAYER_ID, STEP, type SimEvent } from "@/game/sim/simulation";
import { Environment } from "@/game/world/environment";
import { AircraftVisual, buildCockpit, type CockpitVisual } from "@/game/render/models";
import { Effects } from "@/game/render/effects";
import { drawHud, type HudState, type HudTarget } from "@/game/render/hud";
import { GameAudio } from "@/game/audio/audio";
import { InputManager, type VirtualButton } from "@/game/input/input";
import { gunSolution } from "@/game/combat/tracking";
import {
  CANNON,
  FLARE,
  HAZARD,
  ION,
  SHIELD_BURST,
} from "@/game/combat/weapons";
import { applyDamage } from "@/game/combat/damage";
import { getMission } from "@/game/mission/missions";

const CAMERA_MODES: CameraMode[] = ["cockpit", "chase", "wing", "tactical"];
const CAMERA_LABELS: Record<CameraMode, string> = {
  cockpit: "COCKPIT",
  chase: "CHASE",
  wing: "WING",
  tactical: "TACTICAL",
};
const CAMERA_FOV: Record<CameraMode, number> = {
  cockpit: 74,
  chase: 70,
  wing: 64,
  tactical: 56,
};

export interface GameConfig {
  missionId: string;
  difficulty: Difficulty;
  loadout: LoadoutId;
  upgrade: UpgradeId | "none";
}

export interface GameCallbacks {
  onToast(text: string, kind: "info" | "warn" | "good"): void;
  onFinish(result: MissionResult, won: boolean, reason: string): void;
  onPauseRequest(): void;
  onPlayerHit(info: { shield: boolean; amount: number; lethal: boolean }): void;
  onCamera(mode: CameraMode): void;
}

export interface GameOptions {
  root: HTMLElement;
  sceneCanvas: HTMLCanvasElement;
  hudCanvas: HTMLCanvasElement;
  config: GameConfig;
  settings: Settings;
  callbacks: GameCallbacks;
}

/* ------------------------------ scratch ------------------------------ */

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _lookUp = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _leadPoint = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

interface StructureVisual {
  group: THREE.Object3D;
  visual?: AircraftVisual;
  disposed?: boolean;
}

/**
 * Runtime shell that binds the deterministic `Simulation` to the visual and
 * audible world: WebGL scene, procedural aircraft and effects, HUD canvas,
 * procedural WebAudio and the unified input manager.
 */
export class Game {
  readonly sim: Simulation;
  readonly input: InputManager;
  readonly audio: GameAudio;
  readonly camera: THREE.PerspectiveCamera;

  private opts: GameOptions;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private env: Environment;
  private effects = new Effects();
  private cockpit: CockpitVisual;
  private playerVisual: AircraftVisual;
  private enemyVisuals = new Map<number, AircraftVisual>();
  private structureVisuals = new Map<number, StructureVisual>();
  private hudCtx: CanvasRenderingContext2D | null = null;

  private settings: Settings;
  private missionId: string;
  private camMode = 0;
  private paused = false;
  private disposed = false;
  private rafId: number;
  private lastTime = 0;
  private accumulator = 0;
  private time = 0;

  private width = 1280;
  private height = 720;
  private hudDpr = 1;
  private shake = 0;
  private flash = 0;
  private finishSent = false;
  private saidBossCore = false;
  private stormLevel = -1;

  private resizeObserver: ResizeObserver | null = null;
  private onWindowResize: () => void;
  private camSnap = true;

  constructor(opts: GameOptions) {
    this.opts = opts;
    this.settings = opts.settings;
    this.missionId = opts.config.missionId;
    const mission = getMission(opts.config.missionId);

    this.sim = new Simulation({
      missionId: opts.config.missionId,
      difficulty: opts.config.difficulty,
      loadout: opts.config.loadout,
      upgrade: opts.config.upgrade,
      assist: opts.settings.assist,
      invertPitch: opts.settings.invertPitch,
      sensitivity: opts.settings.sensitivity,
    });

    // ---- renderer ----
    const quality = opts.settings.quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.sceneCanvas,
      antialias: quality !== "performance",
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 90000);
    this.scene.add(this.camera);

    // ---- world ----
    this.env = new Environment(this.scene, mission.weather);
    this.env.setQuality(quality);
    this.env.onStrike = (pos) => this.onLightning(pos);
    this.scene.add(this.effects.group);

    // ---- player ----
    this.playerVisual = new AircraftVisual("player");
    this.scene.add(this.playerVisual.group);
    this.cockpit = buildCockpit();
    this.scene.add(this.cockpit.group);

    // ---- structures ----
    for (const s of this.sim.structures) {
      const entry = this.buildStructureVisual(s.def.kind);
      if (!entry) continue;
      entry.group.position.copy(s.pos);
      this.scene.add(entry.group);
      this.structureVisuals.set(s.id, entry);
    }

    // ---- audio + input ----
    this.audio = new GameAudio();
    try {
      this.audio.init();
    } catch {
      /* audio is optional; the sim never depends on it */
    }
    this.audio.setMix(opts.settings.sound, opts.settings.music);
    this.audio.stopMusic();
    this.audio.startMusic(mission.weather);

    this.input = new InputManager(opts.root);

    this.hudCtx = opts.hudCanvas.getContext("2d");

    this.onWindowResize = () => this.resize();
    window.addEventListener("resize", this.onWindowResize);
    window.addEventListener("orientationchange", this.onWindowResize);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(opts.root);
    }

    this.resize();
    this.syncVisuals(0);
    this.camMode = 0;
    this.updateCamera(0.016, true);
    this.rafId = requestAnimationFrame(this.tick);
  }

  /* ------------------------------ lifecycle ------------------------------ */

  start(): void {
    // Loop already scheduled from the constructor.
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    if (this.lastTime === 0) this.lastTime = now;
    const raw = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const frameDt = clamp(raw, 0, 0.1);
    this.render(frameDt);
  };

  private render(frameDt: number): void {
    const frame = this.input.sample();

    if (frame.pausePressed) {
      this.opts.callbacks.onPauseRequest();
    }
    if (frame.cameraPressed) {
      this.cycleCamera();
    }

    if (this.paused) return;

    // Fixed-step simulation.
    if (!this.sim.finished) {
      this.accumulator += frameDt;
      let steps = 0;
      const maxSteps = 12;
      while (this.accumulator >= STEP && steps < maxSteps && !this.sim.finished) {
        this.sim.update(STEP, frame);
        this.accumulator -= STEP;
        steps++;
      }
      if (steps >= maxSteps) this.accumulator = 0;
    }
    this.consumeEvents();

    this.time += frameDt;
    this.flash = Math.max(0, this.flash - frameDt * 4.5);

    this.syncVisuals(frameDt);
    this.updateCamera(frameDt, false);
    this.effects.update(frameDt, this.time, this.camera, this.height, this.sim.combat);
    this.env.update(frameDt, this.time, this.camera, this.sim.player.pos, this.height);

    // Storm intensity tracks the boss phase.
    const boss = this.sim.boss;
    const lvl = boss ? 0.35 + (boss.bossPhase - 1) * 0.3 : this.sim.mission.lightning ? 0.3 : 0.05;
    if (Math.abs(lvl - this.stormLevel) > 0.01) {
      this.stormLevel = lvl;
      this.env.setStormLevel(lvl);
    }

    // Audio buses.
    const p = this.sim.player;
    if (p.alive && !this.sim.finished) {
      this.audio.setEngine(p.throttle, p.body.afterburner, p.body.speed);
    } else {
      this.audio.setEngine(0, false, 0);
    }
    this.audio.setLockState(this.sim.tracker.locked && p.alive && !this.sim.finished);
    this.audio.setIncoming(this.sim.incoming > 0 && p.alive && !this.sim.finished);
    this.audio.setIonCharge(p.ionCharge);
    this.audio.tick();

    this.renderer.render(this.scene, this.camera);
    this.renderHud();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.accumulator = 0;
    this.input.releaseAllVirtual();
    this.audio.togglePause(paused);
    if (!paused) {
      this.lastTime = 0;
      this.camSnap = true;
    }
  }

  applySettings(settings: Settings): void {
    const prev = this.settings;
    this.settings = settings;
    this.audio.setMix(settings.sound, settings.music);
    this.sim.config.sensitivity = settings.sensitivity;
    this.sim.config.invertPitch = settings.invertPitch;
    if (settings.assist !== this.sim.config.assist) this.sim.setAssist(settings.assist);
    if (settings.quality !== prev.quality) {
      this.env.setQuality(settings.quality);
      this.resize();
    }
  }

  cycleCamera(): void {
    this.camMode = (this.camMode + 1) % CAMERA_MODES.length;
    this.camSnap = true;
    this.opts.callbacks.onCamera(CAMERA_MODES[this.camMode]);
  }

  /* ----------------------------- virtual input ----------------------------- */

  pressVirtual(button: VirtualButton): void {
    this.input.pressVirtual(button);
  }

  releaseVirtual(button: VirtualButton): void {
    this.input.releaseVirtual(button);
  }

  releaseAllVirtual(): void {
    this.input.releaseAllVirtual();
  }

  setStick(x: number, y: number, active: boolean): void {
    this.input.setStick(x, y, active);
  }

  setThrottle(v: number | null): void {
    this.input.setThrottle(v);
  }

  queueTarget(): void {
    this.input.queueTarget();
  }

  /** Lightweight readout for the on-screen touch button cluster. */
  touchSnapshot(): {
    missiles: number;
    flares: number;
    flareCd: number;
    ionCharge: number;
    ionCd: number;
    burstCd: number;
    burstActive: number;
    overheated: boolean;
    abLocked: boolean;
  } {
    const p = this.sim.player;
    return {
      missiles: p.missiles,
      flares: p.flares,
      flareCd: p.flareCd,
      ionCharge: clamp01(p.ionCharge),
      ionCd: p.ionCd,
      burstCd: p.burstCd,
      burstActive: p.burstActive,
      overheated: p.overheated,
      abLocked: p.abLocked,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onWindowResize);
    window.removeEventListener("orientationchange", this.onWindowResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.input.dispose();
    this.audio.dispose();
    for (const v of this.enemyVisuals.values()) {
      this.scene.remove(v.group);
      v.dispose();
    }
    this.enemyVisuals.clear();
    for (const s of this.structureVisuals.values()) this.disposeStructure(s);
    this.structureVisuals.clear();
    this.scene.remove(this.playerVisual.group);
    this.playerVisual.dispose();
    this.scene.remove(this.cockpit.group);
    this.cockpit.dispose();
    this.scene.remove(this.effects.group);
    this.effects.dispose();
    this.env.dispose(this.scene);
    this.renderer.dispose();
  }

  /* -------------------------------- sizing -------------------------------- */

  private resize(): void {
    const rect = this.opts.root.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.width = w;
    this.height = h;

    const cap = this.settings.quality === "high" ? 2 : this.settings.quality === "balanced" ? 1.5 : 1;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    this.hudDpr = Math.min(window.devicePixelRatio || 1, 2);
    const hud = this.opts.hudCanvas;
    const hw = Math.max(1, Math.round(w * this.hudDpr));
    const hh = Math.max(1, Math.round(h * this.hudDpr));
    if (hud.width !== hw) hud.width = hw;
    if (hud.height !== hh) hud.height = hh;

    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // Keep the cockpit MFDs in the lower corners across aspect ratios.
    this.cockpit.group.scale.x = clamp(aspect / 1.6, 0.78, 1.35);
  }

  /* ------------------------------ structures ------------------------------ */

  private buildStructureVisual(kind: string): StructureVisual | null {
    switch (kind) {
      case "platform":
        return { group: this.env.buildPlatform() };
      case "rig":
        return { group: this.env.buildRig() };
      case "tether":
        return { group: this.env.buildTether() };
      case "harvester":
        return { group: this.env.buildHarvester() };
      case "ally": {
        const visual = new AircraftVisual("ally");
        const marker = this.env.buildAllyMarker();
        marker.position.set(0, 9, 0);
        marker.scale.set(18, 2.2, 1);
        visual.group.add(marker);
        return { group: visual.group, visual };
      }
      case "beacon": {
        const marker = this.env.buildAllyMarker();
        marker.scale.set(26, 3.2, 1);
        return { group: marker };
      }
      default:
        return null;
    }
  }

  private disposeStructure(s: StructureVisual): void {
    if (s.disposed) return;
    s.disposed = true;
    this.scene.remove(s.group);
    s.visual?.dispose();
  }

  /* ------------------------------- visuals ------------------------------- */

  private syncVisuals(dt: number): void {
    const sim = this.sim;
    const p = sim.player;

    // ---- player airframe + cockpit ----
    this.playerVisual.group.position.copy(p.body.pos);
    this.playerVisual.group.quaternion.copy(p.body.quat);
    this.playerVisual.update(dt, {
      throttle: p.alive ? p.throttle : 0,
      afterburner: p.alive && p.body.afterburner,
      shieldFrac: p.maxShield > 0 ? p.shield / p.maxShield : 0,
    });
    this.playerVisual.group.visible = CAMERA_MODES[this.camMode] !== "cockpit" && p.alive;

    this.cockpit.group.position.copy(p.body.pos);
    this.cockpit.group.quaternion.copy(p.body.quat);
    this.cockpit.group.visible = CAMERA_MODES[this.camMode] === "cockpit" && p.alive;

    // ---- enemies ----
    const alive = new Set<number>();
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      alive.add(e.id);
      let v = this.enemyVisuals.get(e.id);
      if (!v) {
        v = new AircraftVisual(e.kind);
        this.scene.add(v.group);
        this.enemyVisuals.set(e.id, v);
        // Spawn flash so new contacts announce themselves.
        v.flash();
      }
      v.group.position.copy(e.body.pos);
      v.group.quaternion.copy(e.body.quat);
      v.update(dt, {
        throttle: e.attachedTo ? 0 : e.throttleVis,
        afterburner: !e.attachedTo && e.abVis,
        cloak: e.kind === "phantom" ? e.ai.cloakAlpha : 0,
        shieldFrac: e.maxShield > 0 ? e.shield / e.maxShield : 0,
        coreShield: e.isBoss ? sim.coreShield : 0,
      });
    }
    for (const [id, v] of this.enemyVisuals) {
      if (alive.has(id)) continue;
      this.scene.remove(v.group);
      v.dispose();
      this.enemyVisuals.delete(id);
    }

    // ---- structures ----
    for (const s of sim.structures) {
      const vis = this.structureVisuals.get(s.id);
      if (!vis) continue;
      vis.group.visible = s.alive;
      if (!s.alive) continue;
      if (vis.visual) {
        vis.group.position.copy(s.pos);
        vis.group.quaternion.copy(s.quat);
        vis.visual.update(dt, { throttle: 0.62, afterburner: false });
      }
    }
  }

  /* ------------------------------- camera ------------------------------- */

  private updateCamera(dt: number, snap: boolean): void {
    const p = this.sim.player;
    const body = p.body;
    const mode = CAMERA_MODES[this.camMode];

    _fwd.set(0, 0, -1).applyQuaternion(body.quat);
    _up.set(0, 1, 0).applyQuaternion(body.quat);
    _right.set(1, 0, 0).applyQuaternion(body.quat);

    let fovTarget = CAMERA_FOV[mode];
    let near = 0.08;
    const snapNow = snap || this.camSnap;
    this.camSnap = false;

    if (mode === "cockpit") {
      _desiredPos.copy(this.cockpit.eye).applyQuaternion(body.quat).add(body.pos);
      this.camera.position.copy(_desiredPos);
      this.camera.quaternion.copy(body.quat);
      near = 0.08;
    } else {
      let offset: THREE.Vector3;
      let lookDist: number;
      let lambda: number;
      let rollMix: number;
      let upMix: number;
      if (mode === "chase") {
        offset = _v1.set(0, 2.55, 13.5);
        lookDist = 48;
        lambda = 11;
        rollMix = 0.55;
        upMix = 0.5;
        near = 0.35;
      } else if (mode === "wing") {
        offset = _v1.set(-8.2, 1.55, 3.1);
        lookDist = 14;
        lambda = 8;
        rollMix = 0.5;
        upMix = 0.45;
        near = 0.35;
      } else {
        offset = _v1.set(0, 46, 92);
        lookDist = 150;
        lambda = 5;
        rollMix = 0.3;
        upMix = 0.9;
        near = 0.6;
        fovTarget = 56;
      }

      _desiredPos.copy(offset).applyQuaternion(body.quat).add(body.pos);
      _lookAt.copy(body.pos).addScaledVector(_fwd, lookDist).addScaledVector(_up, mode === "chase" ? 1.2 : 0.4);
      _lookUp.copy(_worldUp).lerp(_up, upMix).normalize();
      _lookMat.lookAt(_desiredPos, _lookAt, _lookUp);
      _camQuat.setFromRotationMatrix(_lookMat);

      if (snapNow) {
        this.camera.position.copy(_desiredPos);
        this.camera.quaternion.copy(_camQuat);
      } else {
        const k = 1 - Math.exp(-lambda * dt);
        this.camera.position.lerp(_desiredPos, k);
        this.camera.quaternion.slerp(_camQuat, k);
      }
      void rollMix;
    }

    if (!p.alive && mode !== "cockpit") {
      // Slow orbit around the wreck.
      const t = this.time * 0.35;
      this.camera.position.set(
        body.pos.x + Math.cos(t) * 46,
        body.pos.y + 12,
        body.pos.z + Math.sin(t) * 46,
      );
      _lookAt.copy(body.pos);
      _lookMat.lookAt(this.camera.position, _lookAt, _worldUp);
      this.camera.quaternion.setFromRotationMatrix(_lookMat);
    }

    // Speed / afterburner FOV kick.
    if (p.alive) {
      fovTarget += (body.afterburner ? 6 : 0) + clamp01((body.speed - 190) / 380) * 4;
    }
    const targetFov = snapNow ? fovTarget : damp(this.camera.fov, fovTarget, 4.5, Math.max(0.001, dt));
    if (Math.abs(targetFov - this.camera.fov) > 0.01 || this.camera.near !== near) {
      this.camera.fov = targetFov;
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }

    // Camera shake.
    this.shake = Math.max(0, this.shake - Math.max(0.0001, dt) * 2.4);
    if (this.settings.cameraShake && this.shake > 0.002 && p.alive) {
      const amp = this.shake * (mode === "cockpit" ? 0.05 : 0.22);
      const t = this.time * 58;
      _v1.set(Math.sin(t * 1.31) * amp, Math.cos(t * 1.73) * amp, 0);
      _v1.applyQuaternion(this.camera.quaternion);
      this.camera.position.add(_v1);
      _camQuat.setFromAxisAngle(_v2.set(0, 0, 1), Math.sin(t * 1.9) * amp * 0.045);
      this.camera.quaternion.multiply(_camQuat);
    }
  }

  /* ------------------------------- events ------------------------------- */

  private consumeEvents(): void {
    if (this.sim.events.length === 0) return;
    const evs = this.sim.events.splice(0, this.sim.events.length);
    for (let i = 0; i < evs.length; i++) this.handleEvent(evs[i]);
  }

  private handleEvent(ev: SimEvent): void {
    const p = this.sim.player;
    const pp = p.pos;

    switch (ev.type) {
      case "fire": {
        const dist = ev.pos.distanceTo(pp);
        const att = clamp(1 / (1 + dist / 1200), 0.12, 1);
        switch (ev.kind) {
          case "cannon":
            this.audio.cannon();
            this.effects.muzzle(ev.pos, p.forward, ev.color ?? 0xffd27a);
            break;
          case "ion":
            this.audio.ionFire();
            this.effects.muzzle(ev.pos, p.forward, 0xb06bff);
            this.effects.ring(ev.pos, 1.2, 9, 0.3, 0xb06bff, 0.85);
            break;
          case "missile":
            this.audio.missileLaunch(false);
            this.effects.ring(ev.pos, 0.8, 7, 0.24, 0x56e7ff, 0.6);
            break;
          case "enemy-cannon": {
            this.audio.enemyCannon(att);
            const f = this.enemyForward(ev.enemyId);
            if (dist < 5200) this.effects.muzzle(ev.pos, f, ev.color ?? 0xff4d7a);
            break;
          }
          case "enemy-missile":
            this.audio.missileLaunch(true);
            if (dist < 5200) this.effects.ring(ev.pos, 0.8, 8, 0.26, 0xff5c7a, 0.65);
            break;
          case "radial":
            this.audio.enemyCannon(att);
            this.effects.ring(ev.pos, 6, 42, 0.5, 0xff4d7a, 0.9);
            break;
        }
        break;
      }
      case "explode": {
        const dist = ev.pos.distanceTo(pp);
        const att = clamp(1 / (1 + dist / 1600), 0.12, 1);
        const kind =
          ev.kind === "player" ? "player" :
          ev.kind === "phantom" ? "ion" :
          ev.kind === "boss" ? "shield" : "enemy";
        this.effects.explode(ev.pos, ev.size, kind);
        this.audio.explosion(clamp(ev.size / 34, 0.25, 1.7) * (0.3 + 0.7 * att));
        if (dist < 1400) this.shake = Math.min(2.6, this.shake + clamp(ev.size / 90, 0, 0.6) * (1 - dist / 1400));
        break;
      }
      case "hit": {
        if (ev.byPlayer) {
          this.effects.hitSpark(ev.pos, ev.shield ? 0x6fb6ff : ev.killed ? 0xffc478 : 0xffe4b0, ev.killed ? 14 : 6);
          if (ev.shield) this.audio.shieldHit();
          else if (!ev.killed) this.audio.hitTick();
        }
        break;
      }
      case "player-hit": {
        this.flash = 1;
        this.playerVisual.flash();
        const lethal = !p.alive;
        this.opts.callbacks.onPlayerHit({ shield: ev.shield, amount: ev.amount, lethal });
        if (!ev.shield && ev.amount > 0) this.audio.damageAlarm();
        if (this.settings.haptics && typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(ev.shield ? 14 : lethal ? [40, 30, 70] : 38);
          } catch {
            /* ignore */
          }
        }
        break;
      }
      case "kill": {
        if (ev.targetId === PLAYER_ID) break;
        const gained = Math.round(ev.score * this.sim.difficultyDef.scoreMul);
        if (gained > 0) {
          this.opts.callbacks.onToast(`Splash: ${ev.name}  +${gained}`, "good");
        }
        break;
      }
      case "flare":
        this.audio.flare();
        this.effects.ring(ev.pos, 2, 22, 0.4, 0xffd27a, 0.7);
        break;
      case "shield-burst":
        this.audio.shieldBurst();
        this.effects.ring(pp, 7, 64, 0.65, 0x56e7ff, 0.95);
        this.shake = Math.min(2.2, this.shake + 0.25);
        break;
      case "missile-evaded":
        if (ev.hostileMissile) this.opts.callbacks.onToast("Missile decoyed — flare confirmed.", "good");
        this.audio.radioBlip();
        break;
      case "boss-phase":
        this.audio.radioBlip();
        this.shake = Math.min(2.4, this.shake + 0.5);
        break;
      case "toast":
        this.opts.callbacks.onToast(ev.text, ev.kind);
        this.audio.radioBlip();
        break;
      case "shake":
        this.shake = Math.min(2.6, this.shake + ev.amount);
        break;
      case "finish": {
        if (this.finishSent) break;
        this.finishSent = true;
        this.audio.togglePause(true);
        this.opts.callbacks.onFinish(ev.result, ev.result.won, ev.reason);
        break;
      }
    }
  }

  private enemyForward(id: number | undefined): THREE.Vector3 {
    if (id != null) {
      const e = this.sim.enemies.find((x) => x.id === id);
      if (e) return _v3.set(0, 0, -1).applyQuaternion(e.body.quat);
    }
    return _v3.copy(this.sim.player.forward);
  }

  private onLightning(pos: THREE.Vector3): void {
    const p = this.sim.player;
    if (this.sim.finished || !p.alive) return;
    if (pos.distanceTo(p.pos) > HAZARD.lightningRadius + p.radius) return;
    const reduction = p.burstActive > 0 ? SHIELD_BURST.absorb : 0;
    const res = applyDamage(p, HAZARD.lightningDamage, { reduction });
    if (res.damage > 0 || res.shieldDamage > 0) {
      this.sim.combat.events.onHit?.({
        target: p,
        damage: res.damage,
        shieldDamage: res.shieldDamage,
        killed: res.killed,
        pos: p.pos.clone(),
        kind: "plasma",
        ownerId: -1,
        team: "hostile",
      });
    }
  }

  /* --------------------------------- HUD --------------------------------- */

  private renderHud(): void {
    const ctx = this.hudCtx;
    if (!ctx) return;
    const state = this.buildHudState();
    ctx.setTransform(this.hudDpr, 0, 0, this.hudDpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    drawHud(ctx, state);
  }

  private buildHudState(): HudState {
    const sim = this.sim;
    const p = sim.player;
    const tracker = sim.tracker;
    const readout = tracker.readout();

    // Which tag is the active objective hunting?
    let wantedTag: string | null = null;
    const objs = sim.director.objectives;
    const defs = sim.mission.objectives;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      const d = defs[i];
      if (!o.optional && !o.done && d && (d.kind === "destroy" || d.kind === "disable") && d.tag) {
        wantedTag = d.tag;
        break;
      }
    }

    const targets: HudTarget[] = [];
    let lockTarget: (typeof sim.enemies)[number] | null = null;
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const selected = tracker.targetId === e.id;
      if (selected) lockTarget = e;
      const isObjective =
        e.isBoss ||
        (wantedTag != null && e.tag === wantedTag) ||
        (e.attachedTo != null && wantedTag === "boss-pod");
      targets.push({
        id: e.id,
        pos: e.body.pos,
        hostile: true,
        ally: false,
        name: e.name,
        kind: e.isBoss ? "boss" : e.attachedTo ? "pod" : e.kind,
        hp: clamp01(e.hp / Math.max(1, e.maxHp)),
        shield: e.maxShield > 0 ? clamp01(e.shield / e.maxShield) : 0,
        selected,
        boss: e.isBoss,
        isObjective,
      });
    }
    for (const s of sim.structures) {
      if (!s.alive) continue;
      const hostile = s.def.team === "hostile";
      const selected = hostile && tracker.targetId === s.id;
      if (selected) lockTarget = null;
      if (!hostile && !s.def.targetable) continue;
      targets.push({
        id: s.id,
        pos: s.pos,
        hostile,
        ally: !hostile,
        name: s.name,
        kind: s.def.kind,
        hp: clamp01(s.hp / Math.max(1, s.maxHp)),
        shield: s.maxShield > 0 ? clamp01(s.shield / s.maxShield) : 0,
        selected,
        isObjective:
          hostile
            ? s.tag != null && wantedTag === s.tag
            : s.def.essential || s.def.kind === "harvester",
      });
    }

    let lead: HudState["lead"] = null;
    if (lockTarget && lockTarget.alive) {
      const sol = gunSolution(p.pos, p.forward, lockTarget, CANNON.speed, _leadPoint);
      if (sol && sol.distance < 4200) {
        lead = { point: _leadPoint.clone(), dist: sol.distance, angle: sol.angle };
      }
    }

    const warnings: string[] = [];
    if (p.alive && !sim.finished) {
      if (sim.incoming > 0) warnings.push("MISSILE INBOUND");
      if (p.overheated) warnings.push("CANNON OVERHEAT");
      if (p.abLocked) warnings.push("AFTERBURNER LOCKOUT");
      if (p.body.stalled) warnings.push("STALL");
      if (p.body.overspeed) warnings.push("OVERSPEED");
      if (p.outside) warnings.push("RETURN TO COMBAT ZONE");
      if (p.hp / p.maxHp < 0.3) warnings.push("HULL CRITICAL");
      if (sim.boss && sim.coreShield > 0 && sim.podsAlive > 0) warnings.push("CORE SHIELDED — STRIP WING CANNONS");
    }

    const obj = sim.primaryObjective();
    const boss = sim.boss;

    return {
      time: sim.time,
      camera: this.camera,
      width: this.width,
      height: this.height,
      playerPos: p.pos,
      playerForward: p.forward,
      playerVel: p.body.vel,
      speed: p.body.speed,
      altitude: p.body.altitude,
      heading: p.body.heading,
      throttle: p.throttle,
      afterburner: p.body.afterburner,
      gLoad: p.body.gLoad,
      aoa: p.body.aoa,
      stalled: p.body.stalled,
      overspeed: p.body.overspeed,
      hpFrac: clamp01(p.hp / Math.max(1, p.maxHp)),
      shieldFrac: clamp01(p.shield / Math.max(1, p.maxShield)),
      heat: clamp01(p.cannonHeat),
      overheated: p.overheated,
      abHeat: clamp01(p.abHeat),
      abLocked: p.abLocked,
      missiles: p.missiles,
      missileMax: p.missileMax,
      flares: p.flares,
      flareMax: p.flareMax,
      flareCd: p.flareCd,
      flareMaxCd: FLARE.cooldown,
      ionCharge: clamp01(p.ionCharge),
      ionCd: p.ionCd,
      ionMaxCd: ION.cooldown,
      burstActive: p.burstActive,
      burstCd: p.burstCd,
      burstMaxCd: SHIELD_BURST.cooldown,
      clock: Math.max(0, sim.mission.timeLimit - sim.time),
      timeLimit: sim.mission.timeLimit,
      score: sim.liveScore,
      targets,
      lock: {
        targetId: readout.targetId,
        progress: readout.progress,
        locked: readout.locked,
        inCone: readout.inCone,
        inRange: readout.inRange,
        range: readout.range,
      },
      lead,
      incoming: sim.incoming,
      hitMarker: sim.hitMarker,
      killMarker: sim.killMarker,
      warnings,
      boss: boss && boss.alive
        ? {
            name: boss.name,
            hpFrac: clamp01(boss.hp / Math.max(1, boss.maxHp)),
            shieldFrac: sim.coreShield,
            phase: boss.bossPhase,
          }
        : null,
      objectiveText: obj.text,
      objectiveDetail: obj.detail,
      waypoints: sim.waypoints(),
      cameraLabel: CAMERA_LABELS[CAMERA_MODES[this.camMode]],
      dead: !p.alive,
    };
  }
}

// Shared scratch vectors kept at module scope so allocation stays flat.
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
