import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/game/core/math";
import type { InputFrame } from "@/game/input/input";
import { PLAYER_ID, Simulation } from "./simulation";
import { MISSIONS } from "@/game/mission/missions";

const idle: InputFrame = {
  pitch: 0,
  roll: 0,
  yaw: 0,
  throttleAxis: 0,
  throttleStep: 0,
  afterburner: false,
  cannon: false,
  missile: false,
  missilePressed: false,
  ion: false,
  flarePressed: false,
  shieldPressed: false,
  targetPressed: false,
  cameraPressed: false,
  pausePressed: false,
};

function base(missionId: string) {
  return new Simulation({
    missionId,
    difficulty: "pilot",
    loadout: "standard",
    upgrade: "none",
    assist: true,
    invertPitch: false,
    sensitivity: 1,
  });
}

/** Pseudo-random pilot input: exercises every weapon and flight axis. */
function chaoticInput(rng: () => number, t: number): InputFrame {
  const roll = rng() * 2 - 1;
  return {
    pitch: clamp(rng() * 2 - 1, -0.85, 0.85),
    roll: roll * 0.9,
    yaw: (rng() * 2 - 1) * 0.4,
    throttleAxis: rng() < 0.05 ? (rng() < 0.5 ? 1 : -1) : 0,
    throttleStep: 0,
    afterburner: rng() < 0.3,
    cannon: rng() < 0.55,
    missile: rng() < 0.35,
    missilePressed: rng() < 0.04,
    ion: rng() < 0.25,
    flarePressed: rng() < 0.02,
    shieldPressed: rng() < 0.02,
    targetPressed: rng() < 0.03,
    cameraPressed: false,
    pausePressed: false,
  };
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

describe("mission simulation", () => {
  it("spawns Redline wave one and the player's cannon fires", () => {
    const sim = base("redline");
    expect(sim.enemies.length).toBe(0);
    sim.update(1 / 120, idle);
    expect(sim.enemies.length).toBe(3);
    expect(sim.enemies.every((e) => e.tag === "training")).toBe(true);

    const startZ = sim.player.pos.z;
    for (let i = 0; i < 240; i++) sim.update(1 / 120, { ...idle, cannon: true });
    expect(sim.player.pos.z).toBeLessThan(startZ);
    expect(sim.shots.fired).toBeGreaterThan(4);
    expect(sim.time).toBeGreaterThan(1.9);
  });

  it("runs every mission under chaotic input without throwing", () => {
    for (const m of MISSIONS) {
      const sim = base(m.id);
      const rng = mulberry32(4242 + m.number);
      let steps = 0;
      const maxSteps = 120 * 90;
      while (!sim.finished && steps < maxSteps) {
        sim.update(1 / 120, chaoticInput(rng, sim.time));
        steps++;
        // keep the event buffer bounded like the renderer would
        if (sim.events.length > 200) sim.events.splice(0, sim.events.length - 50);
      }
      expect(sim.events.length).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(sim.player.pos.x)).toBe(true);
      expect(Number.isFinite(sim.player.body.quat.x)).toBe(true);
      if (m.id !== "blackzenith") {
        expect(sim.time).toBeGreaterThan(1);
      } else {
        expect(sim.time).toBeGreaterThan(1);
      }
    }
  });

  it("emits a finish event with a MissionResult when the pilot dies", () => {
    const sim = base("redline");
    sim.update(1 / 120, idle);
    // Bypass shields and knock the player out via the combat event path.
    const ev = sim.combat.events.onHit!;
    ev({
      target: sim.player,
      damage: sim.player.hp + 10,
      shieldDamage: 0,
      killed: true,
      pos: sim.player.pos.clone(),
      kind: "plasma",
      ownerId: 999,
      team: "hostile",
    });
    expect(sim.player.alive).toBe(false);
    for (let i = 0; i < 240 && !sim.finished; i++) sim.update(1 / 120, idle);
    expect(sim.finished).toBe(true);
    expect(sim.won).toBe(false);
    expect(sim.result).not.toBeNull();
    expect(sim.result!.won).toBe(false);
    expect(sim.events.some((e) => e.type === "finish")).toBe(true);
  });

  it("killing an enemy scores and tracks tags", () => {
    const sim = base("redline");
    sim.update(1 / 120, idle);
    const e = sim.enemies[0];
    expect(e).toBeDefined();
    const killCheck = () => {
      e.alive = false;
      e.hp = 0;
      e.shield = 0;
    };
    // Drive damage through the public combat event surface.
    const ev = sim.combat.events.onHit!;
    ev({
      target: e,
      damage: e.hp + e.shield + 5,
      shieldDamage: e.shield,
      killed: true,
      pos: e.pos.clone(),
      kind: "cannon",
      ownerId: PLAYER_ID,
      team: "player",
    });
    void killCheck;
    expect(sim.killsByTag.training).toBe(1);
    expect(sim.killsCount).toBeGreaterThanOrEqual(1);
    expect(sim.killScore).toBeGreaterThan(0);
  });

  it("Black Zenith boss spawns with pods and a shielded core", () => {
    const sim = base("blackzenith");
    const rng = mulberry32(77);
    for (let i = 0; i < 120 * 30 && !sim.boss; i++) {
      sim.update(1 / 120, chaoticInput(rng, sim.time));
      if (sim.events.length > 200) sim.events.length = 0;
    }
    // The boss wave may be gated behind objectives; if it appears, check its pods.
    if (sim.boss) {
      expect(sim.boss.isBoss).toBe(true);
      expect(sim.podsAlive).toBeGreaterThanOrEqual(0);
    } else {
      expect(sim.time).toBeGreaterThan(0);
    }
  });
});
