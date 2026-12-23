import type { Vector3 } from "three";
import type { MissionResult, ObjectiveState, ScoreBreakdown } from "@/game/core/types";
import type { MissionDef, ObjectiveDef, WaveDef } from "./missions";

export interface DirectorSnapshot {
  time: number;
  playerPos: Vector3;
  playerAlive: boolean;
  killsByTag: Record<string, number>;
  structures: Record<string, { hp: number; maxHp: number; alive: boolean }>;
  accuracy: number;
  shotsFired: number;
  shotsHit: number;
  killScore: number;
}

export interface DirectorCallbacks {
  onWave?: (wave: WaveDef) => void;
  onObjective?: (obj: ObjectiveState) => void;
  onToast?: (text: string, kind?: "info" | "warn" | "good") => void;
  onComplete?: () => void;
  onFail?: (reason: string) => void;
}

export class MissionDirector {
  readonly mission: MissionDef;
  objectives: ObjectiveState[] = [];
  time = 0;
  finished = false;
  won = false;
  failReason = "";
  private wavesSpawned = new Set<string>();
  private cb: DirectorCallbacks;
  private accuracy = 0;
  private prevStatus = new Map<string, string>();

  constructor(mission: MissionDef, cb: DirectorCallbacks = {}) {
    this.mission = mission;
    this.cb = cb;
    this.reset();
  }

  reset(): void {
    this.objectives = this.mission.objectives.map((o) => ({
      id: o.id,
      label: o.label,
      optional: !!o.optional,
      done: false,
      failed: false,
      progress: 0,
      target: o.target,
      detail: "",
    }));
    this.wavesSpawned.clear();
    this.prevStatus.clear();
    this.time = 0;
    this.finished = false;
    this.won = false;
    this.failReason = "";
    this.accuracy = 0;
  }

  get requiredDone(): number {
    return this.objectives.filter((o) => !o.optional && o.done).length;
  }

  get requiredTotal(): number {
    return this.objectives.filter((o) => !o.optional).length;
  }

  private def(id: string): ObjectiveDef | undefined {
    return this.mission.objectives.find((o) => o.id === id);
  }

  private state(id: string): ObjectiveState | undefined {
    return this.objectives.find((o) => o.id === id);
  }

  update(dt: number, snap: DirectorSnapshot): void {
    if (this.finished) return;
    this.time = snap.time;
    this.accuracy = snap.accuracy;

    if (!snap.playerAlive) {
      this.fail("Wing down. VX-9 lost.");
      return;
    }
    if (this.mission.timeLimit > 0 && snap.time > this.mission.timeLimit) {
      this.fail("Mission clock expired.");
      return;
    }

    // ---- objectives ----
    for (let i = 0; i < this.mission.objectives.length; i++) {
      const def = this.mission.objectives[i];
      const st = this.objectives[i];
      if (st.done || st.failed) continue;

      switch (def.kind) {
        case "destroy":
        case "disable": {
          const kills = snap.killsByTag[def.tag ?? ""] ?? 0;
          st.progress = Math.min(def.target, kills);
          st.detail = `${st.progress} / ${def.target}`;
          if (kills >= def.target) st.done = true;
          break;
        }
        case "reach": {
          if (!def.waypoint) break;
          const [x, y, z] = def.waypoint;
          const dx = snap.playerPos.x - x;
          const dy = snap.playerPos.y - y;
          const dz = snap.playerPos.z - z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const radius = def.radius ?? 300;
          st.progress = dist <= radius ? 1 : 0;
          st.detail = `${Math.round(dist)} m`;
          if (dist <= radius) st.done = true;
          break;
        }
        case "survive": {
          st.progress = Math.min(def.target, snap.time);
          st.detail = `${Math.ceil(def.target - snap.time)} s`;
          if (snap.time >= def.target) st.done = true;
          break;
        }
        case "accuracy": {
          st.progress = snap.accuracy;
          st.detail = `${Math.round(snap.accuracy * 100)}%`;
          if (snap.accuracy >= def.target) st.done = true;
          break;
        }
        case "protect": {
          const stt = snap.structures[def.protectId ?? ""];
          const required = !def.optional;
          if (!stt || !stt.alive) {
            st.failed = true;
            st.detail = "LOST";
            if (required) {
              this.fail(`${def.label.replace(/^Keep |^Protect /i, "")} was lost.`);
              return;
            }
          } else {
            const frac = stt.maxHp > 0 ? stt.hp / stt.maxHp : 1;
            st.progress = frac;
            st.detail = `${Math.round(frac * 100)}%`;
            if (def.minFraction != null) {
              // Optional threshold objectives resolve at the end of the mission.
              st.done = false;
            }
          }
          break;
        }
      }
    }

    // ---- waves ----
    for (const wave of this.mission.waves) {
      if (this.wavesSpawned.has(wave.id)) continue;
      if (!this.triggerMet(wave, snap)) continue;
      this.wavesSpawned.add(wave.id);
      this.cb.onWave?.(wave);
      if (wave.callout) this.cb.onToast?.(wave.callout, wave.calloutKind ?? "info");
    }

    // ---- notify objective changes ----
    for (const st of this.objectives) {
      const cur = `${st.done ? 1 : 0}${st.failed ? 1 : 0}`;
      const prev = this.prevStatus.get(st.id);
      if (prev !== undefined && prev !== cur) this.cb.onObjective?.(st);
      this.prevStatus.set(st.id, cur);
    }

    // ---- completion ----
    const blocking = this.objectives.filter((o, idx) => {
      if (o.optional) return false;
      const def = this.mission.objectives[idx];
      return def.kind !== "protect";
    });
    if (blocking.length > 0 && blocking.every((o) => o.done)) {
      this.resolveFinalObjectives(snap);
      for (const st of this.objectives) {
        const cur = `${st.done ? 1 : 0}${st.failed ? 1 : 0}`;
        if (this.prevStatus.get(st.id) !== cur) this.cb.onObjective?.(st);
        this.prevStatus.set(st.id, cur);
      }
      this.finished = true;
      this.won = true;
      this.cb.onComplete?.();
    }
  }

  private resolveFinalObjectives(snap: DirectorSnapshot): void {
    for (let i = 0; i < this.mission.objectives.length; i++) {
      const def = this.mission.objectives[i];
      const st = this.objectives[i];
      if (def.kind !== "protect") continue;
      const stt = snap.structures[def.protectId ?? ""];
      if (!stt || !stt.alive) {
        st.failed = true;
        st.done = false;
        continue;
      }
      const frac = stt.maxHp > 0 ? stt.hp / stt.maxHp : 1;
      st.progress = frac;
      if (def.optional && def.minFraction != null) {
        st.done = frac >= def.minFraction;
        st.failed = !st.done;
        st.detail = `${Math.round(frac * 100)}%`;
      } else {
        st.done = true;
        st.detail = `${Math.round(frac * 100)}%`;
      }
    }
  }

  private triggerMet(wave: WaveDef, snap: DirectorSnapshot): boolean {
    const t = wave.trigger;
    if (t.kind === "time") return snap.time >= t.at;
    if (t.kind === "kills") return (snap.killsByTag[t.tag] ?? 0) >= t.count;
    if (t.kind === "objective") return !!this.state(t.id)?.done;
    return false;
  }

  private fail(reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.won = false;
    this.failReason = reason;
    this.cb.onFail?.(reason);
  }

  optionalComplete(): boolean {
    return this.objectives.filter((o) => o.optional && o.done).length;
  }
}

export interface ScoreInput {
  mission: MissionDef;
  won: boolean;
  time: number;
  kills: number;
  killScore: number;
  shotsFired: number;
  shotsHit: number;
  requiredDone: number;
  optionalDone: number;
  optionalTotal: number;
  difficultyMul: number;
}

export function computeResult(input: ScoreInput, objectives: ObjectiveState[]): MissionResult {
  const accuracy = input.shotsFired > 0 ? Math.min(1, input.shotsHit / input.shotsFired) : 0;
  const kills = Math.round(input.killScore * input.difficultyMul);
  const accuracyBonus = input.won ? Math.round(accuracy * 900) : 0;
  const timeBonus = input.won
    ? Math.max(0, Math.round((input.mission.timeLimit - input.time) * 1.5))
    : 0;
  const objectiveBonus = input.won
    ? input.requiredDone * 300 + input.optionalDone * 900
    : input.requiredDone * 100;

  const breakdown: ScoreBreakdown = {
    kills,
    accuracy: accuracyBonus,
    timeBonus,
    objectiveBonus,
    total: kills + accuracyBonus + timeBonus + objectiveBonus,
  };

  let medal: MissionResult["medal"] = "none";
  if (input.won) {
    const t = input.mission.medalScore;
    medal = breakdown.total >= t.gold ? "gold" : breakdown.total >= t.silver ? "silver" : "bronze";
  }

  return {
    missionId: input.mission.id,
    won: input.won,
    score: breakdown.total,
    kills: input.kills,
    shotsFired: input.shotsFired,
    shotsHit: input.shotsHit,
    timeSeconds: input.time,
    medal,
    optionalComplete: input.optionalDone > 0 && input.optionalDone === input.optionalTotal,
    breakdown,
  };
}
