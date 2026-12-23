import { Vector3 } from "three";
import { clamp, clamp01 } from "@/game/core/math";
import type { CombatTarget } from "./combat";

const _to = new Vector3();
const _dir = new Vector3();

/**
 * Solves the classic lead-pursuit quadratic for a projectile of constant
 * speed. Returns time-to-intercept and writes the aim point into `out`.
 * Returns null when the target cannot be reached (out of envelope).
 */
export function solveIntercept(
  shooterPos: Vector3,
  targetPos: Vector3,
  targetVel: Vector3 | undefined,
  projectileSpeed: number,
  out: Vector3,
  fallbackTime = 0,
): number | null {
  const dx = targetPos.x - shooterPos.x;
  const dy = targetPos.y - shooterPos.y;
  const dz = targetPos.z - shooterPos.z;
  const vx = targetVel?.x ?? 0;
  const vy = targetVel?.y ?? 0;
  const vz = targetVel?.z ?? 0;

  const a = vx * vx + vy * vy + vz * vz - projectileSpeed * projectileSpeed;
  const b = 2 * (dx * vx + dy * vy + dz * vz);
  const c = dx * dx + dy * dy + dz * dz;

  let t: number | null = null;
  if (Math.abs(a) < 1e-6) {
    if (Math.abs(b) > 1e-6) {
      const candidate = -c / b;
      if (candidate > 0) t = candidate;
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      const positive = [t1, t2].filter((v) => v > 0).sort((p, q) => p - q);
      if (positive.length > 0) t = positive[0];
    }
  }

  if (t === null) {
    if (fallbackTime <= 0) return null;
    t = fallbackTime;
  }
  out.set(
    targetPos.x + vx * t,
    targetPos.y + vy * t,
    targetPos.z + vz * t,
  );
  return t;
}

export interface LockConfig {
  lockTime: number;
  range: number;
  coneCos: number;
  decayRate?: number;
  dropAfter?: number;
}

export interface LockReadout {
  targetId: number | null;
  progress: number;
  locked: boolean;
  inCone: boolean;
  inRange: boolean;
  range: number;
}

/** Target selection, lock acquisition and lock loss for the player's missiles. */
export class TargetTracker {
  targetId: number | null = null;
  progress = 0;
  locked = false;
  inCone = false;
  inRange = false;
  range = 0;
  outTime = 0;

  clear(): void {
    this.targetId = null;
    this.progress = 0;
    this.locked = false;
    this.inCone = false;
    this.inRange = false;
    this.range = 0;
    this.outTime = 0;
  }

  /** Cycles to the next valid hostile, preferring ones near the crosshair. */
  cycle(targets: readonly CombatTarget[], pos: Vector3, forward: Vector3, maxRange = 3200): boolean {
    const valid = targets.filter((t) => t.alive && t.team === "hostile");
    if (valid.length === 0) {
      this.clear();
      return false;
    }
    // Rank: in-cone first, then by distance.
    valid.sort((a, b) => {
      const da = this.score(a, pos, forward);
      const db = this.score(b, pos, forward);
      return db - da;
    });
    const currentIdx = valid.findIndex((t) => t.id === this.targetId);
    const next = valid[(currentIdx + 1) % valid.length];
    if (next.id !== this.targetId) {
      this.targetId = next.id;
      this.progress = 0;
      this.locked = false;
      this.outTime = 0;
    }
    return true;
  }

  private score(t: CombatTarget, pos: Vector3, forward: Vector3): number {
    _to.copy(t.pos).sub(pos);
    const dist = _to.length();
    if (dist < 0.001) return -Infinity;
    const dot = _to.dot(forward) / dist;
    return dot * 2 - dist / 6000;
  }

  /** Picks the hostile closest to the crosshair inside the lock cone. */
  autoAcquire(
    targets: readonly CombatTarget[],
    pos: Vector3,
    forward: Vector3,
    coneCos: number,
    maxRange: number,
  ): boolean {
    let best: CombatTarget | null = null;
    let bestScore = -Infinity;
    for (const t of targets) {
      if (!t.alive || t.team !== "hostile") continue;
      _to.copy(t.pos).sub(pos);
      const dist = _to.length();
      if (dist > maxRange || dist < 1) continue;
      const dot = _to.dot(forward) / dist;
      if (dot < coneCos) continue;
      const s = dot * 3 - dist / 4000;
      if (s > bestScore) {
        bestScore = s;
        best = t;
      }
    }
    if (!best) return false;
    this.targetId = best.id;
    this.progress = 0;
    this.locked = false;
    this.outTime = 0;
    return true;
  }

  /**
   * Advances lock progress. Lock needs the target inside both range and cone.
   * Progress holds when out of cone for a moment, then decays and drops.
   */
  update(
    dt: number,
    targets: readonly CombatTarget[],
    pos: Vector3,
    forward: Vector3,
    cfg: LockConfig,
    canLock = true,
  ): LockReadout {
    if (this.targetId == null) {
      this.progress = 0;
      this.locked = false;
      return this.readout();
    }
    const target = targets.find((t) => t.id === this.targetId);
    if (!target || !target.alive) {
      this.clear();
      return this.readout();
    }

    _to.copy(target.pos).sub(pos);
    const dist = _to.length();
    this.range = dist;
    this.inRange = dist <= cfg.range;
    if (dist > 1) {
      _dir.copy(_to).multiplyScalar(1 / dist);
      this.inCone = _dir.dot(forward) >= cfg.coneCos;
    } else {
      this.inCone = true;
    }

    const decay = cfg.decayRate ?? 0.85;
    if (canLock && this.inCone && this.inRange) {
      this.progress = clamp01(this.progress + dt / cfg.lockTime);
      this.outTime = 0;
    } else {
      this.progress = Math.max(0, this.progress - dt * decay);
      this.outTime += dt;
    }
    this.locked = this.progress >= 1;
    if (this.outTime > (cfg.dropAfter ?? 1.5)) {
      this.clear();
    }
    return this.readout();
  }

  readout(): LockReadout {
    return {
      targetId: this.targetId,
      progress: this.progress,
      locked: this.locked,
      inCone: this.inCone,
      inRange: this.inRange,
      range: this.range,
    };
  }
}

/** Screen-space-independent lead cue: true when the gun solution is inside cone. */
export function gunSolution(
  pos: Vector3,
  forward: Vector3,
  target: CombatTarget,
  projectileSpeed: number,
  out: Vector3,
): { point: Vector3; angle: number; distance: number } | null {
  const time = solveIntercept(pos, target.pos, target.vel, projectileSpeed, out, 0);
  if (time === null) return null;
  const distance = pos.distanceTo(target.pos);
  _to.copy(out).sub(pos).normalize();
  const angle = Math.acos(clamp(forward.dot(_to), -1, 1));
  return { point: out, angle, distance };
}

export { clamp };
