import { Vector3 } from "three";
import { clamp, mulberry32, segmentPointDistance } from "@/game/core/math";
import type { Damageable, Team } from "@/game/core/types";
import { applyDamage } from "./damage";
import { FLARE, MISSILE } from "./weapons";

export type ProjectileKind = "cannon" | "ion" | "bolt" | "plasma" | "flare";

export interface CombatTarget extends Damageable {
  vel?: Vector3;
  kind?: string;
}

export interface Projectile {
  active: boolean;
  kind: ProjectileKind;
  ownerId: number;
  team: Team;
  pos: Vector3;
  prev: Vector3;
  vel: Vector3;
  life: number;
  maxLife: number;
  damage: number;
  radius: number;
  shieldMul: number;
  splash: number;
  splashRadius: number;
  color: number;
  isFlare: boolean;
  decoy: boolean;
}

export type MissileState = "boost" | "track" | "lost" | "decoyed";

export interface Missile {
  active: boolean;
  id: number;
  ownerId: number;
  team: Team;
  kind: "player" | "enemy";
  pos: Vector3;
  prev: Vector3;
  vel: Vector3;
  dir: Vector3;
  speed: number;
  age: number;
  life: number;
  targetId: number | null;
  state: MissileState;
  decoyIndex: number;
  lostTime: number;
  damage: number;
  turnRate: number;
  maxSpeed: number;
  accel: number;
  proximity: number;
  splash: number;
  splashRadius: number;
  radius: number;
  color: number;
}

export interface HitEvent {
  target: CombatTarget;
  damage: number;
  shieldDamage: number;
  killed: boolean;
  pos: Vector3;
  kind: ProjectileKind | "missile";
  ownerId: number;
  team: Team;
}

export interface CombatEvents {
  onHit?: (e: HitEvent) => void;
  onExplode?: (pos: Vector3, size: number, kind: string) => void;
  onFire?: (kind: string, ownerId: number, team: Team) => void;
  onMissileEvaded?: (team: Team) => void;
}

export interface SpawnProjectile {
  kind: ProjectileKind;
  ownerId: number;
  team: Team;
  pos: Vector3;
  vel: Vector3;
  life: number;
  damage: number;
  radius?: number;
  shieldMul?: number;
  splash?: number;
  splashRadius?: number;
  color?: number;
  isFlare?: boolean;
  decoy?: boolean;
}

export interface LaunchMissile {
  ownerId: number;
  team: Team;
  kind: "player" | "enemy";
  pos: Vector3;
  dir: Vector3;
  inheritVel?: Vector3;
  targetId: number | null;
  damage: number;
  turnRate?: number;
  maxSpeed?: number;
  accel?: number;
  proximity?: number;
  splash?: number;
  splashRadius?: number;
  life?: number;
  color?: number;
}

const PROJECTILE_POOL = 320;
const MISSILE_POOL = 48;

/** Player and allied craft share a coalition and can never hurt each other. */
export function teamsFriendly(a: Team, b: Team): boolean {
  return a === b || (a !== "hostile" && b !== "hostile");
}

function makeProjectile(): Projectile {
  return {
    active: false,
    kind: "cannon",
    ownerId: 0,
    team: "player",
    pos: new Vector3(),
    prev: new Vector3(),
    vel: new Vector3(),
    life: 0,
    maxLife: 0,
    damage: 0,
    radius: 1,
    shieldMul: 1,
    splash: 0,
    splashRadius: 0,
    color: 0xffffff,
    isFlare: false,
    decoy: false,
  };
}

function makeMissile(id: number): Missile {
  return {
    active: false,
    id,
    ownerId: 0,
    team: "player",
    kind: "player",
    pos: new Vector3(),
    prev: new Vector3(),
    vel: new Vector3(),
    dir: new Vector3(0, 0, -1),
    speed: 0,
    age: 0,
    life: 0,
    targetId: null,
    state: "boost",
    decoyIndex: -1,
    lostTime: 0,
    damage: 0,
    turnRate: MISSILE.turnRate,
    maxSpeed: MISSILE.maxSpeed,
    accel: MISSILE.accel,
    proximity: MISSILE.proximity,
    splash: 0,
    splashRadius: 0,
    radius: MISSILE.radius,
    color: 0xffb45c,
  };
}

export class CombatSystem {
  readonly projectiles: Projectile[] = [];
  readonly missiles: Missile[] = [];
  events: CombatEvents = {};
  private rng: () => number;
  private projectileCursor = 0;
  private missileCursor = 0;
  private nextMissileId = 1;
  private targetMap = new Map<number, CombatTarget>();
  private scratchA = new Vector3();
  private scratchB = new Vector3();
  private scratchC = new Vector3();

  constructor(seed = 1337) {
    this.rng = mulberry32(seed);
    for (let i = 0; i < PROJECTILE_POOL; i++) this.projectiles.push(makeProjectile());
    for (let i = 0; i < MISSILE_POOL; i++) this.missiles.push(makeMissile(i));
  }

  reset(seed = 1337): void {
    this.rng = mulberry32(seed);
    for (const p of this.projectiles) p.active = false;
    for (const m of this.missiles) m.active = false;
    this.nextMissileId = 1;
  }

  get activeProjectileCount(): number {
    let n = 0;
    for (const p of this.projectiles) if (p.active) n++;
    return n;
  }

  get activeMissileCount(): number {
    let n = 0;
    for (const m of this.missiles) if (m.active) n++;
    return n;
  }

  spawnProjectile(opts: SpawnProjectile): Projectile | null {
    const pool = this.projectiles;
    for (let k = 0; k < PROJECTILE_POOL; k++) {
      const idx = (this.projectileCursor + k) % PROJECTILE_POOL;
      const p = pool[idx];
      if (p.active) continue;
      this.projectileCursor = (idx + 1) % PROJECTILE_POOL;
      p.active = true;
      p.kind = opts.kind;
      p.ownerId = opts.ownerId;
      p.team = opts.team;
      p.pos.copy(opts.pos);
      p.prev.copy(opts.pos);
      p.vel.copy(opts.vel);
      p.life = opts.life;
      p.maxLife = opts.life;
      p.damage = opts.damage;
      p.radius = opts.radius ?? 0.9;
      p.shieldMul = opts.shieldMul ?? 1;
      p.splash = opts.splash ?? 0;
      p.splashRadius = opts.splashRadius ?? 0;
      p.color = opts.color ?? 0xffd27a;
      p.isFlare = opts.isFlare ?? false;
      p.decoy = opts.decoy ?? false;
      if (!p.isFlare) this.events.onFire?.(p.kind, p.ownerId, p.team);
      return p;
    }
    return null;
  }

  launchMissile(opts: LaunchMissile): Missile | null {
    const pool = this.missiles;
    let slot: Missile | null = null;
    for (let k = 0; k < MISSILE_POOL; k++) {
      const idx = (this.missileCursor + k) % MISSILE_POOL;
      if (!pool[idx].active) {
        slot = pool[idx];
        this.missileCursor = (idx + 1) % MISSILE_POOL;
        break;
      }
    }
    if (!slot) return null;

    slot.active = true;
    slot.id = this.nextMissileId++;
    slot.ownerId = opts.ownerId;
    slot.team = opts.team;
    slot.kind = opts.kind;
    slot.pos.copy(opts.pos);
    slot.prev.copy(opts.pos);
    slot.dir.copy(opts.dir).normalize();
    slot.speed = MISSILE.startSpeed;
    slot.age = 0;
    slot.life = opts.life ?? MISSILE.life;
    slot.targetId = opts.targetId;
    slot.state = "boost";
    slot.decoyIndex = -1;
    slot.lostTime = 0;
    slot.damage = opts.damage;
    slot.turnRate = opts.turnRate ?? MISSILE.turnRate;
    slot.maxSpeed = opts.maxSpeed ?? MISSILE.maxSpeed;
    slot.accel = opts.accel ?? MISSILE.accel;
    slot.proximity = opts.proximity ?? MISSILE.proximity;
    slot.splash = opts.splash ?? 0;
    slot.splashRadius = opts.splashRadius ?? 0;
    slot.radius = MISSILE.radius;
    slot.color = opts.color ?? 0xffb45c;
    slot.vel.copy(slot.dir).multiplyScalar(slot.speed);
    if (opts.inheritVel) slot.vel.add(opts.inheritVel);
    this.events.onFire?.("missile", opts.ownerId, opts.team);
    return slot;
  }

  /** Returns true when any active missile is currently guiding on `targetId`. */
  incomingOn(targetId: number): number {
    let n = 0;
    for (const m of this.missiles) {
      if (m.active && m.targetId === targetId && (m.state === "track" || m.state === "boost")) n++;
    }
    return n;
  }

  stepProjectiles(dt: number, targets: readonly CombatTarget[], reductionFor?: (t: CombatTarget, fromDir: Vector3) => number): void {
    const pool = this.projectiles;
    for (let i = 0; i < PROJECTILE_POOL; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      p.life -= dt;

      if (p.life <= 0 || p.pos.y < 0) {
        if (p.splash > 0 && !p.isFlare) this.splashDamage(p, targets, p.pos, 0.5, reductionFor);
        p.active = false;
        continue;
      }
      if (p.isFlare) continue;

      let hitSomething = false;
      for (let t = 0; t < targets.length; t++) {
        const target = targets[t];
        if (!target.alive || teamsFriendly(target.team, p.team) || target.id === p.ownerId) continue;
        const dist = segmentPointDistance(
          p.prev.x, p.prev.y, p.prev.z,
          p.pos.x, p.pos.y, p.pos.z,
          target.pos.x, target.pos.y, target.pos.z,
        );
        if (dist > target.radius + p.radius) continue;

        const res = applyDamage(target, p.damage, {
          shieldMul: p.shieldMul,
          reduction: reductionFor?.(target, p.vel) ?? 0,
        });
        this.events.onHit?.({
          target,
          damage: res.damage,
          shieldDamage: res.shieldDamage,
          killed: res.killed,
          pos: p.pos.clone(),
          kind: p.kind,
          ownerId: p.ownerId,
          team: p.team,
        });
        if (p.splash > 0) this.splashDamage(p, targets, p.pos, 0.5, reductionFor);
        p.active = false;
        hitSomething = true;
        break;
      }
      if (hitSomething) continue;
    }
  }

  private splashDamage(
    p: Projectile | Missile,
    targets: readonly CombatTarget[],
    at: Vector3,
    factor: number,
    reductionFor?: (t: CombatTarget, fromDir: Vector3) => number,
  ): void {
    if (p.splash <= 0) return;
    const dir = (p as Missile).dir ?? (p as Projectile).vel;
    for (const target of targets) {
      if (!target.alive || teamsFriendly(target.team, p.team)) continue;
      const d = at.distanceTo(target.pos);
      if (d > p.splashRadius + target.radius) continue;
      const falloff = 1 - clamp((d - target.radius) / p.splashRadius, 0, 0.85);
      const res = applyDamage(target, p.splash * factor * falloff, {
        reduction: reductionFor?.(target, dir) ?? 0,
      });
      if (res.damage > 0 || res.shieldDamage > 0) {
        this.events.onHit?.({
          target,
          damage: res.damage,
          shieldDamage: res.shieldDamage,
          killed: res.killed,
          pos: target.pos.clone(),
          kind: "missile",
          ownerId: p.ownerId,
          team: p.team,
        });
      }
    }
  }

  stepMissiles(
    dt: number,
    targets: readonly CombatTarget[],
    reductionFor?: (t: CombatTarget, fromDir: Vector3) => number,
  ): void {
    this.targetMap.clear();
    for (const t of targets) this.targetMap.set(t.id, t);

    for (const m of this.missiles) {
      if (!m.active) continue;

      m.age += dt;
      m.life -= dt;
      m.prev.copy(m.pos);

      // ---- flare seduction ----
      if (m.state !== "decoyed" && m.state !== "lost" && m.age > MISSILE.boostTime) {
        const flares = this.projectiles;
        for (let i = 0; i < flares.length; i++) {
          const f = flares[i];
          if (!f.active || !f.isFlare || f.team === m.team) continue;
          this.scratchA.copy(f.pos).sub(m.pos);
          const dist = this.scratchA.length();
          if (dist > FLARE.decoyRange || dist < 1) continue;
          this.scratchA.multiplyScalar(1 / dist);
          const dot = this.scratchA.dot(m.dir);
          if (dot < FLARE.decoyConeCos) continue;
          const chance =
            FLARE.decoyRatePerSec *
            dt *
            (1 - (dist / FLARE.decoyRange) * 0.6) *
            (0.4 + 0.6 * dot);
          if (this.rng() < chance) {
            m.state = "decoyed";
            m.decoyIndex = i;
            m.lostTime = 0;
            break;
          }
        }
      }

      // ---- guidance ----
      if (m.state === "boost") {
        if (m.age >= MISSILE.boostTime) {
          m.state = m.targetId != null ? "track" : "lost";
        }
      } else if (m.state === "decoyed") {
        const f = this.projectiles[m.decoyIndex];
        if (!f || !f.active || !f.isFlare) {
          m.state = "lost";
          m.decoyIndex = -1;
        } else {
          this.scratchA.copy(f.pos).sub(m.pos);
          const d = this.scratchA.length();
          if (d < 42) {
            // Pulled off onto the decoy: harmless detonation.
            this.events.onExplode?.(m.pos.clone(), 3.5, "flare-pop");
            this.events.onMissileEvaded?.(m.team);
            m.active = false;
            continue;
          }
          this.scratchA.multiplyScalar(1 / d);
          turnToward(m.dir, this.scratchA, m.turnRate * 1.25 * dt);
        }
      } else {
        const target = m.targetId != null ? this.targetMap.get(m.targetId) : undefined;
        if (!target || !target.alive) {
          m.state = "lost";
          m.lostTime += dt;
        } else if (m.state === "lost") {
          // Lost missiles fly ballistically for a moment; they can reacquire
          // only if the target swings back into a narrow forward cone.
          m.lostTime += dt;
          this.scratchA.copy(target.pos).sub(m.pos);
          const d = this.scratchA.length();
          if (d > 1 && this.scratchA.dot(m.dir) / d > Math.cos(0.42) && m.lostTime < 1.6) {
            m.state = "track";
          }
        } else {
          this.scratchA.copy(target.pos);
          if (target.vel) {
            const distNow = m.pos.distanceTo(target.pos);
            const tau = clamp(distNow / Math.max(120, m.speed), 0, 2.4);
            this.scratchA.addScaledVector(target.vel, tau);
          }
          this.scratchB.copy(this.scratchA).sub(m.pos);
          const dist = this.scratchB.length();
          if (dist > 0.001) this.scratchB.multiplyScalar(1 / dist);
          const angle = Math.acos(clamp(m.dir.dot(this.scratchB), -1, 1));
          if (angle > MISSILE.loseCone) {
            m.state = "lost";
            m.lostTime = 0;
          } else {
            turnToward(m.dir, this.scratchB, m.turnRate * dt);
          }
        }
      }

      // ---- propulsion ----
      m.speed = Math.min(m.maxSpeed, m.speed + m.accel * dt);
      m.vel.copy(m.dir).multiplyScalar(m.speed);
      m.pos.addScaledVector(m.vel, dt);

      // ---- proximity fuse ----
      const target = m.targetId != null ? this.targetMap.get(m.targetId) : undefined;
      if (target && target.alive && m.state !== "decoyed") {
        const d = m.pos.distanceTo(target.pos);
        if (d <= target.radius + m.proximity) {
          this.detonate(m, target, reductionFor, targets);
          continue;
        }
      }

      if (m.life <= 0 || m.pos.y < 0) {
        this.events.onExplode?.(m.pos.clone(), 3, "missile-expire");
        m.active = false;
      }
    }
  }

  private detonate(
    m: Missile,
    target: CombatTarget,
    reductionFor?: (t: CombatTarget, fromDir: Vector3) => number,
    targets?: readonly CombatTarget[],
  ): void {
    const res = applyDamage(target, m.damage, { reduction: reductionFor?.(target, m.dir) ?? 0 });
    this.events.onHit?.({
      target,
      damage: res.damage,
      shieldDamage: res.shieldDamage,
      killed: res.killed,
      pos: m.pos.clone(),
      kind: "missile",
      ownerId: m.ownerId,
      team: m.team,
    });
    if (m.splash > 0 && targets) {
      for (const t of targets) {
        if (!t.alive || teamsFriendly(t.team, m.team)) continue;
        const d = m.pos.distanceTo(t.pos);
        if (d > m.splashRadius + t.radius) continue;
        const falloff = 1 - clamp((d - t.radius) / m.splashRadius, 0, 0.85);
        const sr = applyDamage(t, m.splash * falloff, { reduction: reductionFor?.(t, m.dir) ?? 0 });
        if (sr.damage > 0 || sr.shieldDamage > 0) {
          this.events.onHit?.({
            target: t,
            damage: sr.damage,
            shieldDamage: sr.shieldDamage,
            killed: sr.killed,
            pos: t.pos.clone(),
            kind: "missile",
            ownerId: m.ownerId,
            team: m.team,
          });
        }
      }
    }
    this.events.onExplode?.(m.pos.clone(), 8, "missile");
    m.active = false;
  }
}

const _axis = new Vector3();

/** Rotate `dir` toward `desired` by at most `maxAngle` radians (in place). */
export function turnToward(dir: Vector3, desired: Vector3, maxAngle: number): void {
  if (maxAngle <= 0) return;
  const dot = clamp(dir.dot(desired), -1, 1);
  const angle = Math.acos(dot);
  if (angle < 1e-5) return;
  const step = Math.min(angle, maxAngle);
  _axis.copy(dir).cross(desired);
  if (_axis.lengthSq() < 1e-8) {
    // Opposite vectors: pick a stable perpendicular axis.
    _axis.set(0, 1, 0).cross(dir);
    if (_axis.lengthSq() < 1e-6) _axis.set(1, 0, 0);
  }
  _axis.normalize();
  dir.applyAxisAngle(_axis, step).normalize();
}
