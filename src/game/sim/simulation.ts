import { Quaternion, Vector3 } from "three";
import { clamp, clamp01, damp, DEG, mulberry32, TAU } from "@/game/core/math";
import type {
  Damageable,
  Difficulty,
  FlightBody,
  FlightSpec,
  MissionResult,
  Team,
} from "@/game/core/types";
import {
  DIFFICULTY,
  ENEMY_DEFS,
  PLAYER_LOADOUTS,
  VX9,
  type AircraftDef,
  type LoadoutId,
  type UpgradeId,
} from "@/game/data/aircraft";
import { createFlightBody, stepFlight } from "@/game/flight/flightModel";
import {
  CombatSystem,
  type CombatTarget,
  type HitEvent,
  teamsFriendly,
} from "@/game/combat/combat";
import { TargetTracker } from "@/game/combat/tracking";
import {
  CANNON,
  ENEMY_MISSILE,
  ENEMY_WEAPONS,
  FLARE,
  HAZARD,
  ION,
  MISSILE,
  SHIELD_BURST,
} from "@/game/combat/weapons";
import {
  ARCHETYPES,
  createAIState,
  updateAI,
  type AIState,
  type AIWorldView,
} from "@/game/ai/enemyAI";
import { MissionDirector, computeResult, type DirectorSnapshot } from "@/game/mission/director";
import {
  getMission,
  type MissionDef,
  type SpawnDef,
  type SpawnKind,
  type StructureDef,
  type WaveDef,
} from "@/game/mission/missions";
import type { InputFrame } from "@/game/input/input";

export const PLAYER_ID = 1;
export const STEP = 1 / 120;

const AB_HEAT_RATE = 0.24;
const AB_COOL_RATE = 0.22;
const AB_UNLOCK_HEAT = 0.3;
const SHIELD_REGEN_DELAY = 4;
const SHIELD_REGEN_RATE = 11;
const ENEMY_SHIELD_REGEN = 5;
const STRUCT_SHIELD_REGEN = 14;

/** Escort-style wing cannons attached to SOVEREIGN's pylons. */
export const POD_DEF: AircraftDef = {
  id: "pod",
  name: "Wing Cannon",
  role: "Carrier-mounted heavy turret",
  flight: ENEMY_DEFS.boss.flight,
  hp: 240,
  shield: 70,
  radius: 12,
  score: 500,
  accent: ENEMY_DEFS.boss.accent,
  emissive: ENEMY_DEFS.boss.emissive,
  body: ENEMY_DEFS.boss.body,
};

const AI_TUNING: Record<Difficulty, { aggression: number; accuracy: number }> = {
  cadet: { aggression: 0.78, accuracy: 0.72 },
  pilot: { aggression: 1.0, accuracy: 0.92 },
  ace: { aggression: 1.16, accuracy: 1.04 },
};

export interface SimConfig {
  missionId: string;
  difficulty: Difficulty;
  loadout: LoadoutId;
  upgrade: UpgradeId | "none";
  assist: boolean;
  invertPitch: boolean;
  sensitivity: number;
}

export interface SimPlayer extends CombatTarget {
  id: typeof PLAYER_ID;
  team: "player";
  kind: "player";
  name: string;
  pos: Vector3;
  vel: Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  body: FlightBody;
  forward: Vector3;
  throttle: number;
  cannonHeat: number;
  overheated: boolean;
  cannonCd: number;
  muzzleSide: number;
  abHeat: number;
  abLocked: boolean;
  missiles: number;
  missileMax: number;
  flareMax: number;
  flares: number;
  flareCd: number;
  ionCharge: number;
  ionCd: number;
  burstActive: number;
  burstCd: number;
  seeking: boolean;
  lastHitTime: number;
  outside: boolean;
}

export interface SimEnemy extends CombatTarget {
  id: number;
  team: "hostile";
  kind: SpawnKind;
  tag: string;
  name: string;
  def: AircraftDef;
  pos: Vector3;
  vel: Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  body: FlightBody;
  ai: AIState;
  attachedTo: SimEnemy | null;
  side: number;
  isBoss: boolean;
  bossPhase: number;
  lastHitTime: number;
  podFireTimer: number;
  throttleVis: number;
  abVis: boolean;
}

export interface SimStructure extends CombatTarget {
  id: number;
  def: StructureDef;
  name: string;
  tag: string | null;
  pos: Vector3;
  vel: Vector3;
  quat: Quaternion;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  targetable: boolean;
  score: number;
  lastHitTime: number;
}

export type SimEvent =
  | {
      type: "fire";
      kind: "cannon" | "ion" | "missile" | "enemy-cannon" | "enemy-missile" | "radial";
      pos: Vector3;
      color?: number;
      enemyId?: number;
    }
  | { type: "explode"; pos: Vector3; size: number; kind: string }
  | {
      type: "hit";
      pos: Vector3;
      targetId: number;
      shield: boolean;
      killed: boolean;
      byPlayer: boolean;
      kind: string;
    }
  | { type: "kill"; targetId: number; name: string; kind: string; score: number; tag: string; pos: Vector3 }
  | { type: "player-hit"; amount: number; shield: boolean; pos: Vector3 }
  | { type: "flare"; team: Team; pos: Vector3 }
  | { type: "shield-burst" }
  | { type: "missile-evaded"; hostileMissile: boolean }
  | { type: "boss-phase"; phase: number }
  | { type: "toast"; text: string; kind: "info" | "warn" | "good" }
  | { type: "shake"; amount: number }
  | { type: "finish"; result: MissionResult; reason: string };

/* ------------------------------ scratch ------------------------------ */

const _v = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _p1 = new Vector3();
const _p2 = new Vector3();
const _p3 = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _dir = new Vector3();
const _off = new Vector3();

/** Random direction inside a cone of half-angle ~spread (radians) around `dir`. */
function perturbDir(dir: Vector3, spread: number, rng: () => number, out: Vector3): Vector3 {
  if (spread <= 0) return out.copy(dir);
  _p1.set(0, 1, 0);
  if (Math.abs(dir.y) > 0.92) _p1.set(1, 0, 0);
  _p2.crossVectors(dir, _p1).normalize();
  _p3.crossVectors(_p2, dir).normalize();
  const ang = rng() * TAU;
  const r = Math.sqrt(rng()) * spread;
  return out
    .copy(dir)
    .addScaledVector(_p2, Math.cos(ang) * r)
    .addScaledVector(_p3, Math.sin(ang) * r)
    .normalize();
}

function forwardOf(body: FlightBody, out: Vector3): Vector3 {
  return out.set(0, 0, -1).applyQuaternion(body.quat);
}

/**
 * Deterministic, render-free mission simulation.
 *
 * Everything that can hurt, kill, score or fail a mission lives here: the
 * player's fixed-step flight model, weapon heat and lock logic, enemy AI,
 * mission waves, structures, boss phases and scoring. The renderer simply
 * mirrors this state into meshes, sounds and the HUD, which keeps the game
 * loop testable in Node and the visual layer replaceable.
 */
export class Simulation {
  readonly mission: MissionDef;
  readonly difficulty: Difficulty;
  readonly difficultyDef: (typeof DIFFICULTY)[Difficulty];
  readonly loadoutDef: (typeof PLAYER_LOADOUTS)[LoadoutId];
  readonly upgrade: UpgradeId | "none";
  readonly config: SimConfig;
  readonly player: SimPlayer;
  readonly structures: SimStructure[] = [];
  readonly combat: CombatSystem;
  readonly tracker = new TargetTracker();
  readonly director: MissionDirector;
  readonly shots: { fired: number; hit: number };
  killsByTag: Record<string, number> = {};
  enemies: SimEnemy[] = [];
  boss: SimEnemy | null = null;
  time = 0;
  killScore = 0;
  killsCount = 0;
  hitMarker = 0;
  killMarker = 0;
  finished = false;
  won = false;
  result: MissionResult | null = null;
  failReason = "";
  events: SimEvent[] = [];

  private flightSpec: FlightSpec;
  private lockTime: number;
  private missileTurn: number;
  private assistLevel: number;
  private aiAggression: number;
  private aiAccuracy: number;
  private nextEnemyId = 100;
  private aiRng: () => number;
  private deadHandled = new Set<number>();
  private targetsCache: CombatTarget[] = [];
  private ending: { won: boolean; reason: string; timer: number } | null = null;
  private aiObjective: SimStructure | null = null;

  constructor(config: SimConfig) {
    this.config = config;
    this.mission = getMission(config.missionId);
    this.difficulty = config.difficulty;
    this.difficultyDef = DIFFICULTY[config.difficulty];
    this.loadoutDef = PLAYER_LOADOUTS[config.loadout];
    this.upgrade = config.upgrade;
    this.flightSpec = { ...VX9.flight };
    this.lockTime = this.loadoutDef.lockTime;
    this.missileTurn = MISSILE.turnRate;

    switch (config.upgrade) {
      case "long-burn":
        this.flightSpec.afterburner *= 1.14;
        break;
      case "aegis-weave":
        this.flightSpec.vne *= 0.96;
        break;
      case "seeker-array":
        this.lockTime /= 1.3;
        this.missileTurn *= 0.92;
        break;
      default:
        break;
    }

    const tuning = AI_TUNING[config.difficulty];
    const missionRamp = 0.025 * (this.mission.number - 1);
    this.aiAggression = tuning.aggression + missionRamp * 0.6;
    this.aiAccuracy = tuning.accuracy + missionRamp;
    this.assistLevel = config.assist ? this.difficultyDef.assists : 0;

    const seed = 20261220 + this.mission.number * 7919;
    this.aiRng = mulberry32(seed);
    this.combat = new CombatSystem(seed);
    this.combat.events = {
      onHit: (e) => this.handleHit(e),
      onExplode: (pos, size, kind) => {
        this.events.push({ type: "explode", pos: pos.clone(), size, kind });
      },
      onMissileEvaded: (team) => {
        this.events.push({ type: "missile-evaded", hostileMissile: team === "hostile" });
      },
    };

    // ---- player ----
    const st = this.mission.start;
    const body = createFlightBody(new Vector3(st.position[0], st.position[1], st.position[2]), st.heading, st.speed, st.throttle);
    const maxShield = VX9.shield * (config.upgrade === "aegis-weave" ? 1.35 : 1);
    const player: SimPlayer = {
      id: PLAYER_ID,
      team: "player",
      kind: "player",
      name: "VX-9 Wraith",
      pos: body.pos,
      vel: body.vel,
      radius: VX9.radius,
      hp: VX9.hp,
      maxHp: VX9.hp,
      shield: maxShield,
      maxShield,
      alive: true,
      body,
      forward: forwardOf(body, new Vector3()),
      throttle: st.throttle,
      cannonHeat: 0,
      overheated: false,
      cannonCd: 0,
      muzzleSide: -1,
      abHeat: 0,
      abLocked: false,
      missiles: this.loadoutDef.missiles,
      missileMax: this.loadoutDef.missiles,
      flareMax: this.loadoutDef.flareCount,
      flares: this.loadoutDef.flareCount,
      flareCd: 0,
      ionCharge: 0,
      ionCd: 0,
      burstActive: 0,
      burstCd: 0,
      seeking: false,
      lastHitTime: -100,
      outside: false,
    };
    this.player = player;
    this.shots = { fired: 0, hit: 0 };

    // ---- structures ----
    this.mission.structures.forEach((def, i) => {
      const s: SimStructure = {
        id: 500 + i,
        def,
        name: def.name,
        tag: def.kind === "harvester" ? "harvester" : null,
        pos: new Vector3(def.position[0], def.position[1], def.position[2]),
        vel: new Vector3(),
        quat: new Quaternion(),
        radius: def.radius,
        hp: def.hp,
        maxHp: def.hp,
        shield: def.shield ?? 0,
        maxShield: def.shield ?? 0,
        alive: true,
        targetable: def.targetable,
        score: def.kind === "harvester" ? 450 : 0,
        lastHitTime: -100,
        team: def.team,
        kind: "structure",
      };
      this.structures.push(s);
    });
    this.updateStructures(0);

    // ---- mission director ----
    this.director = new MissionDirector(this.mission, {
      onWave: (wave) => this.spawnWave(wave),
      onToast: (text, kind) => {
        this.events.push({ type: "toast", text, kind: kind ?? "info" });
      },
      onObjective: (obj) => {
        if (obj.done) this.events.push({ type: "toast", text: `Objective complete: ${obj.label}`, kind: "good" });
      },
      onComplete: () => this.beginEnding(true, ""),
      onFail: (reason) => this.beginEnding(false, reason),
    });
  }

  /* ----------------------------- read-only views ----------------------------- */

  get accuracy(): number {
    return this.shots.fired > 0 ? Math.min(1, this.shots.hit / this.shots.fired) : 0;
  }

  get liveScore(): number {
    return Math.round(this.killScore * this.difficultyDef.scoreMul);
  }

  get incoming(): number {
    return this.combat.incomingOn(PLAYER_ID);
  }

  get podsAlive(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive && e.attachedTo) n++;
    return n;
  }

  get coreShield(): number {
    return this.boss ? (this.podsAlive > 0 ? 1 : 0) : 0;
  }

  forward(): Vector3 {
    return this.player.forward;
  }

  /** Live assist toggle from the pause menu. */
  setAssist(enabled: boolean): void {
    this.config.assist = enabled;
    this.assistLevel = enabled ? this.difficultyDef.assists : 0;
  }

  /** Current primary objective for the HUD. */
  primaryObjective(): { text: string; detail: string } {
    const o =
      this.director.objectives.find((x) => !x.optional && !x.done) ??
      this.director.objectives.find((x) => !x.done && !x.failed) ??
      this.director.objectives.find((x) => !x.done);
    if (!o) return { text: "Objective complete", detail: "" };
    return { text: o.label, detail: o.detail };
  }

  waypoints(): { pos: Vector3; label: string }[] {
    const out: { pos: Vector3; label: string }[] = [];
    const objs = this.director.objectives;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      const def = this.mission.objectives[i];
      if (o.done || def.kind !== "reach" || !def.waypoint) continue;
      const label = def.id === "wp1" ? "ALPHA" : def.id === "extract" ? "EXTRACT" : def.id.toUpperCase().slice(0, 7);
      out.push({ pos: new Vector3(def.waypoint[0], def.waypoint[1], def.waypoint[2]), label });
    }
    return out;
  }

  /* ------------------------------- main step ------------------------------- */

  update(dt: number, input: InputFrame): void {
    if (this.finished) return;
    this.time += dt;
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4.2);
    this.killMarker = Math.max(0, this.killMarker - dt * 2.2);

    this.updatePlayerFlight(dt, input);
    this.updateStructures(dt);
    this.updateEnemies(dt);
    this.updatePlayerSystems(dt, input);

    const targets = this.collectTargets();
    this.combat.stepProjectiles(dt, targets, this.reductionFor);
    this.combat.stepMissiles(dt, targets, this.reductionFor);

    this.regenShields(dt);
    this.cleanup();
    this.director.update(dt, this.snapshot());

    if (this.ending) {
      this.ending.timer -= dt;
      if (this.ending.timer <= 0) this.finalize();
    }
  }

  /* ------------------------------- player ------------------------------- */

  private updatePlayerFlight(dt: number, input: InputFrame): void {
    const p = this.player;
    const body = p.body;

    if (p.alive) {
      // Throttle lever: held keys / d-pad, wheel notches, touch lever.
      let throttle = p.throttle;
      const axis = input.throttleAxis;
      if (axis !== 0) throttle += axis * 0.55 * dt;
      throttle += input.throttleStep;
      if (input.throttleTouch != null) throttle = damp(throttle, input.throttleTouch, 14, dt);
      throttle = clamp01(throttle);
      p.throttle = throttle;

      const sens = this.config.sensitivity;
      let pitch = clamp(input.pitch * sens, -1, 1);
      if (this.config.invertPitch) pitch = -pitch;
      const roll = clamp(input.roll * sens, -1, 1);
      const yaw = clamp(input.yaw * sens, -1, 1);

      // Afterburner heat: builds while lit, locks out at the limit.
      const canBurn = throttle > 0.55 && !p.abLocked;
      const abActive = input.afterburner && canBurn && !this.finished && (!this.ending || this.ending.won);
      if (abActive) {
        const rate = AB_HEAT_RATE * (this.upgrade === "long-burn" ? 1.18 : 1);
        p.abHeat = Math.min(1, p.abHeat + rate * dt);
        if (p.abHeat >= 1) p.abLocked = true;
      } else {
        p.abHeat = Math.max(0, p.abHeat - AB_COOL_RATE * dt);
        if (p.abLocked && p.abHeat <= AB_UNLOCK_HEAT) p.abLocked = false;
      }

      stepFlight(body, { pitch, roll, yaw, throttle, afterburner: abActive }, this.flightSpec, dt, this.assistLevel);

      // Arena bounds: floor, ceiling and a soft horizontal cylinder.
      const arena = this.mission.arena;
      if (body.pos.y < arena.floor) {
        body.pos.y = arena.floor;
        if (body.vel.y < 0) body.vel.y = 0;
      } else if (body.pos.y > arena.ceiling) {
        body.pos.y = arena.ceiling;
        if (body.vel.y > 0) body.vel.y = 0;
      }
      const dx = body.pos.x - arena.center[0];
      const dz = body.pos.z - arena.center[2];
      const dist = Math.hypot(dx, dz);
      p.outside = dist > arena.radius;
      if (dist > arena.radius) {
        const nx = dx / dist;
        const nz = dz / dist;
        body.pos.x = arena.center[0] + nx * arena.radius;
        body.pos.z = arena.center[2] + nz * arena.radius;
        const vOut = body.vel.x * nx + body.vel.z * nz;
        if (vOut > 0) {
          body.vel.x -= nx * vOut;
          body.vel.z -= nz * vOut;
        }
      }
    } else {
      p.throttle = 0;
      body.throttle = 0;
    }

    forwardOf(body, p.forward);
  }

  private updatePlayerSystems(dt: number, input: InputFrame): void {
    const p = this.player;
    p.cannonCd = Math.max(0, p.cannonCd - dt);
    p.flareCd = Math.max(0, p.flareCd - dt);
    p.ionCd = Math.max(0, p.ionCd - dt);
    p.burstCd = Math.max(0, p.burstCd - dt);
    p.burstActive = Math.max(0, p.burstActive - dt);

    const active = p.alive && !this.ending && !this.finished;

    // ---- cannon ----
    const cannonInterval = CANNON.interval * (this.upgrade === "twin-feed" ? 0.78 : 1);
    const cannonDamage =
      CANNON.damage *
      (this.upgrade === "twin-feed" ? 0.86 : 1) *
      this.difficultyDef.playerDamage;
    let fired = false;
    if (active && input.cannon && !p.overheated && p.cannonCd <= 0) {
      this.fireCannon(cannonDamage);
      p.cannonCd = cannonInterval;
      fired = true;
    }
    if (p.overheated) {
      p.cannonHeat = Math.max(0, p.cannonHeat - CANNON.coolRate * 1.5 * dt);
      if (p.cannonHeat <= CANNON.overheatRecover) p.overheated = false;
    } else if (!fired) {
      p.cannonHeat = Math.max(0, p.cannonHeat - CANNON.coolRate * dt);
    }

    // ---- ion lance: hold to charge, auto-fires at full charge ----
    if (p.ionCd <= 0 && active && input.ion) {
      p.ionCharge = Math.min(1, p.ionCharge + dt / ION.chargeTime);
      if (p.ionCharge >= 1) {
        this.fireIon();
        p.ionCharge = 0;
        p.ionCd = ION.cooldown;
      }
    } else {
      p.ionCharge = Math.max(0, p.ionCharge - dt * 2.4);
    }

    // ---- shield burst ----
    if (active && input.shieldPressed && p.burstCd <= 0) {
      p.burstActive = SHIELD_BURST.duration;
      p.burstCd = SHIELD_BURST.cooldown;
      this.events.push({ type: "shield-burst" });
    }

    // ---- flares ----
    if (active && input.flarePressed && p.flares > 0 && p.flareCd <= 0) {
      this.dropFlares(p);
    }

    // ---- target + lock ----
    const targets = this.collectTargets();
    const t = this.tracker;
    if (t.targetId != null) {
      const cur = targets.find((x) => x.id === t.targetId);
      if (!cur || !cur.alive || cur.team !== "hostile") t.clear();
    }
    if (active && input.targetPressed) {
      t.cycle(targets, p.pos, p.forward, 4200);
    }
    if (t.targetId == null && active) {
      t.autoAcquire(targets, p.pos, p.forward, 0.3, MISSILE.lockRange);
    }

    const holding = active && input.missile && p.missiles > 0;
    const canLock = holding || (p.seeking && t.locked && p.missiles > 0 && active);
    t.update(
      dt,
      targets,
      p.pos,
      p.forward,
      {
        lockTime: this.lockTime,
        range: MISSILE.lockRange,
        coneCos: MISSILE.lockConeCos,
        decayRate: 0.85,
        dropAfter: 1.5,
      },
      canLock,
    );

    if (active && p.missiles > 0) {
      if (input.missilePressed) {
        if (t.locked && t.targetId != null) {
          this.launchPlayerMissile();
          p.seeking = false;
        } else {
          p.seeking = true;
        }
      } else if (p.seeking && !input.missile) {
        if (t.locked && t.targetId != null) this.launchPlayerMissile();
        p.seeking = false;
      }
    } else if (!input.missile) {
      p.seeking = false;
    }
  }

  private fireCannon(damage: number): void {
    const p = this.player;
    const body = p.body;
    _fwd.set(0, 0, -1).applyQuaternion(body.quat);
    _right.set(1, 0, 0).applyQuaternion(body.quat);
    _up.set(0, 1, 0).applyQuaternion(body.quat);
    const side = p.muzzleSide;
    p.muzzleSide = -side;
    const muzzle = _v
      .copy(body.pos)
      .addScaledVector(_fwd, 7.4)
      .addScaledVector(_right, side * 1.15)
      .addScaledVector(_up, -0.28);
    perturbDir(_fwd, CANNON.spread * 2, this.aiRng, _dir);
    _v2.copy(_dir).multiplyScalar(CANNON.speed).add(body.vel);
    const spawned = this.combat.spawnProjectile({
      kind: "cannon",
      ownerId: PLAYER_ID,
      team: "player",
      pos: muzzle,
      vel: _v2,
      life: CANNON.life,
      damage,
      radius: CANNON.radius,
      color: 0xffd27a,
    });
    if (spawned) this.shots.fired++;
    this.events.push({ type: "fire", kind: "cannon", pos: muzzle.clone(), color: 0xffd27a });
  }

  private fireIon(): void {
    const p = this.player;
    const body = p.body;
    _fwd.copy(p.forward);
    _v.copy(body.pos).addScaledVector(_fwd, 9);
    _v2.copy(_fwd).multiplyScalar(ION.speed).add(body.vel);
    const mul = this.difficultyDef.playerDamage;
    const spawned = this.combat.spawnProjectile({
      kind: "ion",
      ownerId: PLAYER_ID,
      team: "player",
      pos: _v,
      vel: _v2,
      life: ION.life,
      damage: ION.damage * mul,
      radius: ION.radius,
      shieldMul: ION.shieldMul,
      splash: ION.splash * mul,
      splashRadius: ION.splashRadius,
      color: 0xb06bff,
    });
    if (spawned) this.shots.fired++;
    this.events.push({ type: "fire", kind: "ion", pos: _v.clone(), color: 0xb06bff });
  }

  private launchPlayerMissile(): void {
    const p = this.player;
    const t = this.tracker;
    if (p.missiles <= 0) return;
    const body = p.body;
    _fwd.copy(p.forward);
    _right.set(1, 0, 0).applyQuaternion(body.quat);
    _up.set(0, 1, 0).applyQuaternion(body.quat);
    const side = p.muzzleSide;
    p.muzzleSide = -side;
    _v.copy(body.pos)
      .addScaledVector(_fwd, 4.5)
      .addScaledVector(_right, side * 2.65)
      .addScaledVector(_up, -0.55);
    const mul = this.difficultyDef.playerDamage;
    const launched = this.combat.launchMissile({
      ownerId: PLAYER_ID,
      team: "player",
      kind: "player",
      pos: _v,
      dir: _fwd,
      inheritVel: body.vel,
      targetId: t.targetId,
      damage: this.loadoutDef.missileDamage * mul,
      turnRate: this.missileTurn,
      maxSpeed: MISSILE.maxSpeed,
      accel: MISSILE.accel,
      proximity: MISSILE.proximity,
      splash: MISSILE.splash * mul,
      splashRadius: MISSILE.splashRadius,
      life: MISSILE.life,
      color: 0xffb45c,
    });
    if (!launched) return;
    p.missiles--;
    this.shots.fired++;
    this.events.push({ type: "fire", kind: "missile", pos: _v.clone(), color: 0xffb45c });
  }

  private dropFlares(p: SimPlayer): void {
    p.flares--;
    p.flareCd = FLARE.cooldown;
    _fwd.copy(p.forward);
    _right.set(1, 0, 0).applyQuaternion(p.body.quat);
    _up.set(0, 1, 0).applyQuaternion(p.body.quat);
    for (let i = 0; i < FLARE.count; i++) {
      const lane = (i % 2 === 0 ? -1 : 1) * (1.4 + Math.floor(i / 2) * 0.9);
      const pos = _v
        .copy(p.body.pos)
        .addScaledVector(_fwd, -4 - (i % 3) * 1.2)
        .addScaledVector(_right, lane)
        .addScaledVector(_up, -0.6 + (i % 3) * 0.3);
      const vel = _v2
        .copy(p.body.vel)
        .multiplyScalar(0.52)
        .addScaledVector(_right, lane * 14)
        .addScaledVector(_up, (i % 3) * 9 - 10)
        .addScaledVector(_fwd, -18);
      this.combat.spawnProjectile({
        kind: "flare",
        ownerId: PLAYER_ID,
        team: "player",
        pos,
        vel,
        life: FLARE.life,
        damage: 0,
        radius: 1.1,
        color: 0xffd27a,
        isFlare: true,
        decoy: true,
      });
    }
    this.events.push({ type: "flare", team: "player", pos: p.body.pos.clone() });
  }

  /* ----------------------------- structures ----------------------------- */

  private updateStructures(dt: number): void {
    for (const s of this.structures) {
      const patrol = s.def.patrol;
      if (!patrol || !s.alive) continue;
      // Kestrel 2 circles her overwatch orbit. Angle advances by arc length.
      s.quat; // identity reference for static structures
      const prevX = s.pos.x;
      const prevZ = s.pos.z;
      const prevY = s.pos.y;
      const speed = 118;
      const omega = speed / Math.max(80, patrol.radius);
      const key = `__a${s.id}` as const;
      const holder = s as unknown as Record<string, number>;
      const angle = (holder[key] ?? 0) + omega * dt;
      holder[key] = angle;
      const cx = patrol.center[0];
      const cy = patrol.center[1];
      const cz = patrol.center[2];
      s.pos.set(
        cx + Math.cos(angle) * patrol.radius,
        cy + Math.sin(angle * 2) * patrol.height * 0.5,
        cz + Math.sin(angle) * patrol.radius,
      );
      if (dt > 0) {
        s.vel.set((s.pos.x - prevX) / dt, (s.pos.y - prevY) / dt, (s.pos.z - prevZ) / dt);
        const yaw = Math.atan2(s.vel.x, -s.vel.z);
        s.quat.setFromAxisAngle(_p1.set(0, 1, 0), yaw);
      }
      // Find the AI's designated target structure.
    }
    let obj: SimStructure | null = null;
    for (const s of this.structures) {
      if (!s.alive || !s.targetable || s.def.team !== "ally") continue;
      if (s.def.essential || !obj) obj = s;
    }
    this.aiObjective = obj;
  }

  /* ------------------------------- enemies ------------------------------- */

  private spawnWave(wave: WaveDef): void {
    for (const def of wave.spawns) this.spawnSpawn(def);
  }

  private spawnSpawn(def: SpawnDef): void {
    if (def.kind === "boss") {
      for (let i = 0; i < def.count; i++) this.spawnBoss(def, i);
      return;
    }
    if (def.kind === "pod") {
      for (let i = 0; i < def.count; i++) {
        const side = i === 0 ? (def.side ?? -1) : -(def.side ?? -1);
        this.spawnPod(def, side);
      }
      return;
    }
    for (let i = 0; i < def.count; i++) this.spawnAircraft(def, i);
  }

  private baseEnemy(def: AircraftDef, kind: SpawnKind, tag: string, pos: Vector3, headingDeg: number): SimEnemy {
    const body = createFlightBody(pos, headingDeg, 150, 0.7);
    const hpScale = this.difficultyDef.enemyHp;
    const id = this.nextEnemyId++;
    const e: SimEnemy = {
      id,
      team: "hostile",
      kind,
      tag,
      name: def.name,
      def,
      pos: body.pos,
      vel: body.vel,
      radius: def.radius,
      hp: Math.round(def.hp * hpScale),
      maxHp: Math.round(def.hp * hpScale),
      shield: Math.round(def.shield * hpScale),
      maxShield: Math.round(def.shield * hpScale),
      alive: true,
      body,
      ai: createAIState(kind, pos, this.aiRng, false),
      attachedTo: null,
      side: 0,
      isBoss: false,
      bossPhase: 1,
      lastHitTime: -100,
      podFireTimer: 1,
      throttleVis: 0.7,
      abVis: false,
    };
    this.enemies.push(e);
    return e;
  }

  private spawnAircraft(def: SpawnDef, index: number): void {
    const k = def.kind as Exclude<SpawnKind, "pod" | "boss">;
    const adef = ENEMY_DEFS[k];
    const heading = def.heading ?? 0;
    const spread = def.spread ?? 0;
    const count = Math.max(1, def.count);
    const lane = count > 1 ? index / (count - 1) - 0.5 : 0;
    // Stagger along local right and slightly along forward so flights read as formations.
    const hdg = heading * DEG;
    const rightX = Math.cos(hdg);
    const rightZ = -Math.sin(hdg);
    const fwdX = Math.sin(hdg);
    const fwdZ = -Math.cos(hdg);
    const row = (index % 2) * 80;
    _v.set(
      def.position[0] + rightX * lane * spread + fwdX * row,
      def.position[1] + ((index % 3) - 1) * 28,
      def.position[2] + rightZ * lane * spread + fwdZ * row,
    );
    const e = this.baseEnemy(adef, k, def.tag, _v, heading);
    e.ai = createAIState(k, _v, this.aiRng, !!def.striker);
    forwardOf(e.body, _fwd);
    e.body.vel.copy(_fwd).multiplyScalar(170);
    e.throttleVis = 0.8;
  }

  private spawnBoss(def: SpawnDef, index: number): void {
    const adef = ENEMY_DEFS.boss;
    _v.set(def.position[0] + index * 400, def.position[1], def.position[2]);
    const e = this.baseEnemy(adef, "boss", def.tag, _v, def.heading ?? 180);
    e.isBoss = true;
    e.bossPhase = 1;
    e.ai = createAIState("boss", _v, this.aiRng, false);
    e.throttleVis = 0.65;
    this.boss = e;
    this.events.push({ type: "toast", text: "SOVEREIGN on scope. Strip the wing cannons.", kind: "warn" });
  }

  private spawnPod(def: SpawnDef, side: number): void {
    const boss = this.boss;
    const origin = boss ? boss.body.pos : _v.set(def.position[0], def.position[1], def.position[2]);
    _off.set(side * 46, -0.4, 6);
    if (boss) _off.applyQuaternion(boss.body.quat);
    const pos = _v2.copy(origin).add(_off);
    const e = this.baseEnemy(POD_DEF, "pod", def.tag, pos, def.heading ?? 0);
    e.attachedTo = boss;
    e.side = side;
    e.podFireTimer = 1.1 + this.aiRng() * 0.9;
    e.ai = createAIState("scout", pos, this.aiRng, false);
    if (boss) {
      e.body.quat.copy(boss.body.quat);
      e.body.vel.copy(boss.body.vel);
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.attachedTo) {
        this.updatePod(e, dt);
        continue;
      }
      const kind = e.kind as string;
      const arch = ARCHETYPES[kind];
      const world: AIWorldView = {
        player: p,
        playerAlive: p.alive && !this.ending,
        objective: this.aiObjective,
        incomingMissiles: this.combat.incomingOn(e.id),
        rng: this.aiRng,
        aggression: this.aiAggression,
        accuracy: this.aiAccuracy,
        time: this.time,
        bossPhase: e.isBoss ? e.bossPhase : undefined,
      };
      const action = updateAI(e, dt, world);
      stepFlight(e.body, action.input, e.def.flight, dt, 0.22);
      e.throttleVis = action.input.throttle;
      e.abVis = action.input.afterburner && action.input.throttle > 0.55;

      // Keep hostiles inside the playable volume.
      const arena = this.mission.arena;
      const minY = arena.floor + 140;
      if (e.body.pos.y < minY) {
        e.body.pos.y = minY;
        if (e.body.vel.y < 0) e.body.vel.y = 0;
      } else if (e.body.pos.y > arena.ceiling) {
        e.body.pos.y = arena.ceiling;
        if (e.body.vel.y > 0) e.body.vel.y = 0;
      }
      const dx = e.body.pos.x - arena.center[0];
      const dz = e.body.pos.z - arena.center[2];
      const hd = Math.hypot(dx, dz);
      const lim = arena.radius + 900;
      if (hd > lim) {
        const nx = dx / hd;
        const nz = dz / hd;
        e.body.pos.x = arena.center[0] + nx * lim;
        e.body.pos.z = arena.center[2] + nz * lim;
      }

      if (e.isBoss) this.updateBossPhase(e);

      if (this.ending) continue;
      // Blocked by mission complete/fail? No. Fire weapons from AI intent.
      if (action.firePrimary) this.enemyPrimaryFire(e);
      if (action.fireHeavy) this.enemyHeavyFire(e, action.targetId);
      if (action.fireRadial) this.enemyRadialFire(e);
      if (action.flare) this.enemyDropFlares(e);

      // Guardians are armoured enough to keep their guns steady; other craft
      // fall back to patrol once the player is gone via updateAI itself.
      void arch;
    }
  }

  private updateBossPhase(e: SimEnemy): void {
    const frac = e.hp / Math.max(1, e.maxHp);
    const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (phase !== e.bossPhase) {
      e.bossPhase = phase;
      this.events.push({ type: "boss-phase", phase });
      this.events.push({
        type: "toast",
        text: phase === 2 ? "SOVEREIGN phase 2 — escorts inbound." : "SOVEREIGN enraged — final phase.",
        kind: "warn",
      });
    }
  }

  private updatePod(e: SimEnemy, dt: number): void {
    const boss = e.attachedTo!;
    _off.set(e.side * 46, -0.4, 6).applyQuaternion(boss.body.quat);
    e.body.pos.copy(boss.body.pos).add(_off);
    e.body.quat.copy(boss.body.quat);
    e.body.vel.copy(boss.body.vel);
    e.body.throttle = 0.6;
    e.throttleVis = 0.55;
    forwardOf(e.body, _fwd);
    e.body.speed = e.body.vel.length();
    e.body.heading = ((Math.atan2(_fwd.x, -_fwd.z) * 180) / Math.PI + 360) % 360;
    e.body.bank = 0;
    e.radius = POD_DEF.radius;

    if (this.ending) return;
    e.podFireTimer -= dt;
    const p = this.player;
    if (e.podFireTimer > 0 || !p.alive) return;
    const dist = e.body.pos.distanceTo(p.pos);
    e.podFireTimer = 1.35 + this.aiRng() * 0.5;
    if (dist > 3000) return;
    const weapon = ENEMY_WEAPONS.guardian;
    const dmg = weapon.damage * 1.15 * this.difficultyDef.enemyDamage;
    for (const off of [-1.45, 1.45]) {
      _right.set(1, 0, 0).applyQuaternion(e.body.quat);
      _up.set(0, 1, 0).applyQuaternion(e.body.quat);
      const muzzle = _v
        .copy(e.body.pos)
        .addScaledVector(_fwd, 10)
        .addScaledVector(_right, off)
        .addScaledVector(_up, -0.3);
      this.aimAt(muzzle, p, weapon.speed, 0.03 + (1 - this.aiAccuracy) * 0.05, _dir);
      _v2.copy(_dir).multiplyScalar(480).add(e.body.vel);
      this.combat.spawnProjectile({
        kind: "plasma",
        ownerId: e.id,
        team: "hostile",
        pos: muzzle,
        vel: _v2,
        life: 3.2,
        damage: dmg,
        radius: 1.4,
        color: 0xff4d7a,
      });
    }
    this.events.push({ type: "fire", kind: "enemy-cannon", pos: e.body.pos.clone(), color: 0xff4d7a, enemyId: e.id });
  }

  /* ----------------------------- enemy weapons ----------------------------- */

  private aimAt(from: Vector3, target: CombatTarget, speed: number, spread: number, out: Vector3): Vector3 {
    const dist = from.distanceTo(target.pos);
    const tau = clamp(dist / Math.max(120, speed), 0, 2.4);
    _v3.copy(target.pos);
    if (target.vel) _v3.addScaledVector(target.vel, tau);
    _v3.sub(from);
    if (_v3.lengthSq() < 1e-6) _v3.set(0, 0, -1);
    else _v3.normalize();
    return perturbDir(_v3, spread, this.aiRng, out);
  }

  private findTarget(id: number | null): CombatTarget | null {
    if (id == null) return null;
    if (id === PLAYER_ID) return this.player.alive ? this.player : null;
    const e = this.enemies.find((x) => x.id === id);
    if (e) return e.alive ? e : null;
    const s = this.structures.find((x) => x.id === id);
    return s && s.alive ? s : null;
  }

  private enemyPrimaryFire(e: SimEnemy): void {
    const key = (e.isBoss ? "boss" : e.kind) as keyof typeof ENEMY_WEAPONS;
    const w = ENEMY_WEAPONS[key] ?? ENEMY_WEAPONS.scout;
    const targetId = e.ai.targetId ?? (this.player.alive ? PLAYER_ID : null);
    const target = this.findTarget(targetId);
    if (!target) return;
    forwardOf(e.body, _fwd);
    _right.set(1, 0, 0).applyQuaternion(e.body.quat);
    _up.set(0, 1, 0).applyQuaternion(e.body.quat);
    const muzzle = _v
      .copy(e.body.pos)
      .addScaledVector(_fwd, e.radius + 2)
      .addScaledVector(_up, -0.3 * (e.radius / 6));
    const spread = w.spread * (1 + (1 - this.aiAccuracy) * 1.6);
    this.aimAt(muzzle, target, w.speed, spread, _dir);
    _v2.copy(_dir).multiplyScalar(w.speed).add(e.body.vel);
    const plasma = e.isBoss || e.kind === "guardian" || e.kind === "lance";
    this.combat.spawnProjectile({
      kind: plasma ? "plasma" : "bolt",
      ownerId: e.id,
      team: "hostile",
      pos: muzzle,
      vel: _v2,
      life: w.life,
      damage: w.damage * this.difficultyDef.enemyDamage,
      radius: w.radius,
      color: e.def.accent,
    });
    this.events.push({ type: "fire", kind: "enemy-cannon", pos: muzzle.clone(), color: e.def.accent, enemyId: e.id });
  }

  private enemyHeavyFire(e: SimEnemy, targetIdHint: number | null): void {
    const kind = e.kind as string;
    const arch = ARCHETYPES[kind];
    if (!arch || arch.heavy !== "missile") {
      // Lance battery: one charged plasma bolt along the AI's aim point.
      if (kind === "lance") this.enemyLanceFire(e, targetIdHint);
      return;
    }
    if (this.ending) return;
    const targetId = e.ai.targetId ?? targetIdHint ?? (this.player.alive ? PLAYER_ID : null);
    const target = this.findTarget(targetId);
    if (!target) return;
    forwardOf(e.body, _fwd);
    _up.set(0, 1, 0).applyQuaternion(e.body.quat);
    const muzzle = _v.copy(e.body.pos).addScaledVector(_fwd, e.radius + 1.5).addScaledVector(_up, -0.6);
    const dir = this.aimAt(muzzle, target, 260, 0.05 * (1 + (1 - this.aiAccuracy)), _dir);
    const launched = this.combat.launchMissile({
      ownerId: e.id,
      team: "hostile",
      kind: "enemy",
      pos: muzzle,
      dir,
      inheritVel: e.body.vel,
      targetId,
      damage: ENEMY_MISSILE.damage * this.difficultyDef.enemyDamage,
      turnRate: ENEMY_MISSILE.turnRate,
      maxSpeed: ENEMY_MISSILE.maxSpeed,
      accel: ENEMY_MISSILE.accel,
      proximity: ENEMY_MISSILE.proximity,
      splash: 12 * this.difficultyDef.enemyDamage,
      splashRadius: 26,
      life: ENEMY_MISSILE.life,
      color: 0xff5c7a,
    });
    if (!launched) return;
    this.events.push({ type: "fire", kind: "enemy-missile", pos: muzzle.clone(), color: 0xff5c7a, enemyId: e.id });
    if (targetId === PLAYER_ID) {
      this.events.push({ type: "toast", text: "Warning: missile launch detected.", kind: "warn" });
      this.events.push({ type: "shake", amount: 0.25 });
    }
  }

  private enemyLanceFire(e: SimEnemy, targetIdHint: number | null): void {
    const w = ENEMY_WEAPONS.lance;
    const targetId = e.ai.targetId ?? targetIdHint ?? (this.player.alive ? PLAYER_ID : null);
    const target = this.findTarget(targetId);
    if (!target) return;
    forwardOf(e.body, _fwd);
    _v.copy(e.body.pos).addScaledVector(_fwd, e.radius + 2.5);
    this.aimAt(_v, target, w.speed, 0.012, _dir);
    _v2.copy(_dir).multiplyScalar(w.speed).addScaledVector(e.body.vel, 0.6);
    this.combat.spawnProjectile({
      kind: "plasma",
      ownerId: e.id,
      team: "hostile",
      pos: _v,
      vel: _v2,
      life: w.life,
      damage: w.damage * this.difficultyDef.enemyDamage,
      radius: w.radius,
      splash: 11 * this.difficultyDef.enemyDamage,
      splashRadius: 30,
      color: 0xff5c9a,
    });
    this.events.push({ type: "fire", kind: "enemy-cannon", pos: _v.clone(), color: 0xff5c9a, enemyId: e.id });
  }

  /** SOVEREIGN launches a ring of plasma bolts from its hull. */
  private enemyRadialFire(e: SimEnemy): void {
    const count = 12;
    const dmg = ENEMY_WEAPONS.boss.damage * 0.75 * this.difficultyDef.enemyDamage;
    const origin = _v.copy(e.body.pos);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + this.time * 0.4;
      _dir.set(Math.cos(a), Math.sin(a * 2) * 0.16 - 0.08, Math.sin(a));
      _dir.applyQuaternion(e.body.quat).normalize();
      _v2.copy(_dir).multiplyScalar(380).addScaledVector(e.body.vel, 0.35);
      this.combat.spawnProjectile({
        kind: "plasma",
        ownerId: e.id,
        team: "hostile",
        pos: origin,
        vel: _v2,
        life: 3.1,
        damage: dmg,
        radius: 1.7,
        color: 0xff4d7a,
      });
    }
    this.events.push({ type: "fire", kind: "radial", pos: e.body.pos.clone(), color: 0xff4d7a, enemyId: e.id });
  }

  private enemyDropFlares(e: SimEnemy): void {
    forwardOf(e.body, _fwd);
    _right.set(1, 0, 0).applyQuaternion(e.body.quat);
    for (let i = 0; i < 4; i++) {
      const lane = (i % 2 === 0 ? -1 : 1) * (1.6 + (i >> 1) * 1.2);
      const pos = _v.copy(e.body.pos).addScaledVector(_fwd, -e.radius * 0.8).addScaledVector(_right, lane);
      const vel = _v2
        .copy(e.body.vel)
        .multiplyScalar(0.5)
        .addScaledVector(_right, lane * 20)
        .addScaledVector(_fwd, -22);
      vel.y -= 6;
      this.combat.spawnProjectile({
        kind: "flare",
        ownerId: e.id,
        team: "hostile",
        pos,
        vel,
        life: FLARE.life * 0.85,
        damage: 0,
        radius: 1.1,
        color: 0xff9e6b,
        isFlare: true,
        decoy: true,
      });
    }
    this.events.push({ type: "flare", team: "hostile", pos: e.body.pos.clone() });
  }

  /* ----------------------------- damage model ----------------------------- */

  private reductionFor = (target: CombatTarget, fromDir: Vector3): number => {
    if (target.id === PLAYER_ID) {
      return this.player.burstActive > 0 ? SHIELD_BURST.absorb : 0;
    }
    // SOVEREIGN's core is shielded while wing cannons live.
    if (this.boss && target.id === this.boss.id) {
      return this.boss.alive && this.podsAlive > 0 ? 0.88 : 0;
    }
    if (target.kind === "shield") {
      const e = target as SimEnemy;
      forwardOf(e.body.quat ? e.body : this.player.body, _fwd);
      // The shot came from -fromDir; blocked when it arrives from the nose cone.
      return -fromDir.dot(_fwd) > 0.42 ? 0.72 : 0;
    }
    return 0;
  };

  private handleHit(ev: HitEvent): void {
    const { target, damage, shieldDamage, killed, kind, ownerId, pos } = ev;
    const total = damage + shieldDamage;
    const byPlayer = ownerId === PLAYER_ID;
    const absorbed = shieldDamage > 0 && damage <= 0;

    if (target.id === PLAYER_ID) {
      if (this.ending || this.finished) return;
      const p = this.player;
      if (!p.alive || total <= 0) return;
      p.lastHitTime = this.time;
      this.events.push({ type: "hit", pos: pos.clone(), targetId: target.id, shield: absorbed, killed, byPlayer: false, kind });
      this.events.push({ type: "player-hit", amount: damage, shield: absorbed, pos: pos.clone() });
      this.events.push({ type: "shake", amount: clamp(total / 18, 0.25, 1.4) });
      if (killed) {
        p.alive = false;
        p.hp = 0;
        p.shield = 0;
        this.events.push({ type: "explode", pos: p.body.pos.clone(), size: 30, kind: "player" });
        this.events.push({ type: "kill", targetId: PLAYER_ID, name: p.name, kind: "player", score: 0, tag: "player", pos: p.body.pos.clone() });
      }
      return;
    }

    if (total <= 0 && !killed) return;

    const enemy = this.enemies.find((e) => e.id === target.id) ?? null;
    if (enemy) {
      enemy.lastHitTime = this.time;
    } else {
      const s = this.structures.find((x) => x.id === target.id);
      if (s) s.lastHitTime = this.time;
    }

    if (byPlayer) {
      this.shots.hit++;
      this.hitMarker = 1;
    }
    this.events.push({ type: "hit", pos: pos.clone(), targetId: target.id, shield: absorbed, killed, byPlayer, kind });

    if (killed) {
      if (enemy) this.killEnemy(enemy);
      else {
        const s = this.structures.find((x) => x.id === target.id);
        if (s) this.destroyStructure(s);
      }
    }
  }

  private killEnemy(e: SimEnemy): void {
    if (this.deadHandled.has(e.id)) return;
    this.deadHandled.add(e.id);
    e.alive = false;
    e.hp = 0;
    e.shield = 0;
    this.killsByTag[e.tag] = (this.killsByTag[e.tag] ?? 0) + 1;
    this.killScore += e.def.score;
    this.killsCount++;
    const size = e.isBoss ? 44 : e.kind === "pod" ? 18 : e.kind === "guardian" ? 17 : 11;
    this.events.push({
      type: "explode",
      pos: e.body.pos.clone(),
      size,
      kind: e.isBoss ? "boss" : e.kind === "phantom" ? "phantom" : "enemy",
    });
    this.events.push({
      type: "kill",
      targetId: e.id,
      name: e.name,
      kind: e.kind,
      score: e.def.score,
      tag: e.tag,
      pos: e.body.pos.clone(),
    });
    this.killMarker = 1;
    if (e.isBoss) {
      for (const o of this.enemies) {
        if (o.attachedTo === e && o.alive) {
          o.alive = false;
          o.hp = 0;
          this.deadHandled.add(o.id);
        }
      }
      this.boss = null;
      this.events.push({ type: "shake", amount: 1.6 });
    }
    if (e.attachedTo && this.podsAlive === 0) {
      this.events.push({ type: "toast", text: "SOVEREIGN core shield down.", kind: "good" });
    }
  }

  private destroyStructure(s: SimStructure): void {
    if (this.deadHandled.has(s.id)) return;
    this.deadHandled.add(s.id);
    s.alive = false;
    s.hp = 0;
    s.shield = 0;
    if (s.tag) {
      this.killsByTag[s.tag] = (this.killsByTag[s.tag] ?? 0) + 1;
      this.killScore += s.score;
      this.killsCount++;
    }
    this.events.push({
      type: "explode",
      pos: s.pos.clone(),
      size: s.def.kind === "harvester" ? 24 : 30,
      kind: "structure",
    });
    this.events.push({
      type: "kill",
      targetId: s.id,
      name: s.name,
      kind: s.def.kind,
      score: s.score,
      tag: s.tag ?? "",
      pos: s.pos.clone(),
    });
    if (s.def.kind === "harvester") {
      this.events.push({ type: "toast", text: `${s.name} disabled.`, kind: "good" });
    } else if (s.def.kind === "platform") {
      this.events.push({ type: "toast", text: "Aerie platform destroyed!", kind: "warn" });
    } else if (s.def.kind === "ally") {
      this.events.push({ type: "toast", text: "Kestrel 2 is down!", kind: "warn" });
    }
  }

  private regenShields(dt: number): void {
    const p = this.player;
    if (p.alive && this.time - p.lastHitTime > SHIELD_REGEN_DELAY) {
      p.shield = Math.min(p.maxShield, p.shield + SHIELD_REGEN_RATE * dt);
    }
    for (const e of this.enemies) {
      if (!e.alive || e.maxShield <= 0) continue;
      if (this.time - e.lastHitTime > 5) {
        e.shield = Math.min(e.maxShield, e.shield + (e.isBoss ? ENEMY_SHIELD_REGEN * 1.6 : ENEMY_SHIELD_REGEN) * dt);
      }
    }
    for (const s of this.structures) {
      if (!s.alive || s.maxShield <= 0 || s.def.team !== "ally") continue;
      if (this.time - s.lastHitTime > 4) {
        s.shield = Math.min(s.maxShield, s.shield + STRUCT_SHIELD_REGEN * dt);
      }
    }
  }

  private collectTargets(): CombatTarget[] {
    const out = this.targetsCache;
    out.length = 0;
    if (this.player.alive) out.push(this.player);
    for (const e of this.enemies) if (e.alive) out.push(e);
    for (const s of this.structures) if (s.alive && s.targetable) out.push(s);
    return out;
  }

  private cleanup(): void {
    let removed = false;
    for (const e of this.enemies) {
      if (!e.alive) {
        removed = true;
        break;
      }
    }
    if (removed) this.enemies = this.enemies.filter((e) => e.alive);
  }

  /* ------------------------------ director glue ------------------------------ */

  private snapshot(): DirectorSnapshot {
    const structures: DirectorSnapshot["structures"] = {};
    for (const s of this.structures) {
      structures[s.def.id] = { hp: s.hp, maxHp: s.maxHp, alive: s.alive };
    }
    return {
      time: this.time,
      playerPos: this.player.body.pos,
      playerAlive: this.player.alive,
      killsByTag: this.killsByTag,
      structures,
      accuracy: this.accuracy,
      shotsFired: this.shots.fired,
      shotsHit: this.shots.hit,
      killScore: this.killScore,
    };
  }

  private beginEnding(won: boolean, reason: string): void {
    if (this.ending || this.finished) return;
    this.ending = { won, reason, timer: won ? 1.7 : 1.6 };
    if (won) {
      this.events.push({ type: "toast", text: "Mission complete. RTB.", kind: "good" });
    } else {
      this.events.push({ type: "toast", text: reason, kind: "warn" });
    }
  }

  private finalize(): void {
    if (this.finished || !this.ending) return;
    const e = this.ending;
    const optionalTotal = this.mission.objectives.filter((o) => o.optional).length;
    const result = computeResult(
      {
        mission: this.mission,
        won: e.won,
        time: this.time,
        kills: this.killsCount,
        killScore: this.killScore,
        shotsFired: this.shots.fired,
        shotsHit: this.shots.hit,
        requiredDone: this.director.requiredDone,
        optionalDone: this.director.optionalComplete(),
        optionalTotal,
        difficultyMul: this.difficultyDef.scoreMul,
      },
      this.director.objectives,
    );
    this.result = result;
    this.won = e.won;
    this.failReason = e.reason;
    this.finished = true;
    this.events.push({ type: "finish", result, reason: e.reason });
  }
}

export type { Damageable };
