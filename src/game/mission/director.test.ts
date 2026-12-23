import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { MissionDirector, computeResult, type DirectorSnapshot } from "./director";
import { MISSIONS, getMission } from "./missions";

function blank(over: Partial<DirectorSnapshot> = {}): DirectorSnapshot {
  return {
    time: 0,
    playerPos: new Vector3(0, 4300, 600),
    playerAlive: true,
    killsByTag: {},
    structures: {},
    accuracy: 0,
    shotsFired: 0,
    shotsHit: 0,
    killScore: 0,
    ...over,
  };
}

describe("mission director", () => {
  it("spawns wave one once and completes Redline through its objective chain", () => {
    const m = getMission("redline");
    const waves: string[] = [];
    const toasts: string[] = [];
    const dir = new MissionDirector(m, {
      onWave: (w) => waves.push(w.id),
      onToast: (t) => toasts.push(t),
    });

    dir.update(0.1, blank({ time: 0.1 }));
    expect(waves).toEqual(["w1"]);
    dir.update(0.1, blank({ time: 0.2 }));
    expect(waves).toEqual(["w1"]);

    // Fly to checkpoint ALPHA.
    dir.update(0.1, blank({ time: 1, playerPos: new Vector3(0, 4300, -2400) }));
    expect(dir.objectives.find((o) => o.id === "wp1")!.done).toBe(true);

    // First two kills trigger wave two.
    dir.update(0.1, blank({ time: 2, killsByTag: { training: 2 } }));
    expect(waves).toContain("w2");

    // Five training kills finish the drill and trigger the bandits.
    dir.update(0.1, blank({ time: 3, killsByTag: { training: 5 } }));
    expect(dir.objectives.find((o) => o.id === "drill")!.done).toBe(true);
    expect(waves).toContain("w3");
    expect(dir.finished).toBe(false);

    // Bandits dead: extraction unlocks.
    dir.update(0.1, blank({ time: 4, killsByTag: { training: 5, bandit: 2 } }));
    expect(dir.objectives.find((o) => o.id === "bandit")!.done).toBe(true);
    expect(dir.finished).toBe(false);

    dir.update(0.1, blank({
      time: 5,
      playerPos: new Vector3(0, 4400, -7000),
      killsByTag: { training: 5, bandit: 2 },
      accuracy: 0.5,
    }));
    expect(dir.finished).toBe(true);
    expect(dir.won).toBe(true);
    expect(dir.objectives.find((o) => o.id === "extract")!.done).toBe(true);
    expect(dir.objectives.find((o) => o.id === "opt-cannon")!.done).toBe(true);
    expect(toasts.length).toBeGreaterThan(0);
  });

  it("does not let Redline finish before the bandits are down", () => {
    const dir = new MissionDirector(getMission("redline"));
    dir.update(0.1, blank({
      time: 2,
      playerPos: new Vector3(0, 4400, -7000),
      killsByTag: { training: 5 },
    }));
    expect(dir.finished).toBe(false);
    expect(dir.objectives.find((o) => o.id === "extract")!.done).toBe(true);
  });

  it("fails Cloudbreak when the platform is destroyed", () => {
    let failed = "";
    const dir = new MissionDirector(getMission("cloudbreak"), { onFail: (r) => (failed = r) });
    dir.update(0.1, blank({ time: 0.1 }));
    dir.update(0.1, blank({
      time: 20,
      structures: { platform: { hp: 0, maxHp: 4500, alive: false } },
    }));
    expect(dir.finished).toBe(true);
    expect(dir.won).toBe(false);
    expect(failed).toMatch(/platform/i);
  });

  it("evaluates Cloudbreak's optional integrity threshold only at the end", () => {
    const dir = new MissionDirector(getMission("cloudbreak"));
    const alive = { platform: { hp: 3600, maxHp: 4500, alive: true } };
    dir.update(0.1, blank({ time: 0.1, structures: alive }));
    expect(dir.objectives.find((o) => o.id === "opt-platform")!.done).toBe(false);

    // 11 raiders killed completes the mission; 80% platform integrity earns the optional.
    dir.update(0.1, blank({ time: 60, killsByTag: { raider: 11 }, structures: alive }));
    expect(dir.finished).toBe(true);
    expect(dir.objectives.find((o) => o.id === "opt-platform")!.done).toBe(true);

    const dir2 = new MissionDirector(getMission("cloudbreak"));
    const damaged = { platform: { hp: 1800, maxHp: 4500, alive: true } };
    dir2.update(0.1, blank({ time: 0.1, structures: damaged }));
    dir2.update(0.1, blank({ time: 60, killsByTag: { raider: 11 }, structures: damaged }));
    expect(dir2.won).toBe(true);
    expect(dir2.objectives.find((o) => o.id === "opt-platform")!.done).toBe(false);
    expect(dir2.objectives.find((o) => o.id === "opt-platform")!.failed).toBe(true);
  });

  it("fails Ion Divide if Kestrel 2 is lost", () => {
    let reason = "";
    const dir = new MissionDirector(getMission("iondiv"), { onFail: (r) => (reason = r) });
    dir.update(0.1, blank({ time: 0.1 }));
    dir.update(0.1, blank({
      time: 40,
      structures: { kestrel: { hp: 0, maxHp: 520, alive: false } },
    }));
    expect(dir.won).toBe(false);
    expect(reason).toMatch(/Kestrel/i);
  });

  it("completes Black Zenith only when pods and boss are both destroyed", () => {
    const dir = new MissionDirector(getMission("blackzenith"));
    const waves: string[] = [];
    (dir as unknown as { cb: { onWave: (w: { id: string }) => void } }).cb.onWave = (w) => waves.push(w.id);
    dir.update(0.1, blank({ time: 0.1 }));
    expect(waves).toEqual(["w1"]);
    dir.update(0.1, blank({ time: 20, killsByTag: { "boss-pod": 1 } }));
    expect(dir.finished).toBe(false);
    dir.update(0.1, blank({ time: 30, killsByTag: { "boss-pod": 2 } }));
    expect(waves).toContain("w2");
    expect(dir.objectives.find((o) => o.id === "pods")!.done).toBe(true);
    expect(dir.finished).toBe(false);
    dir.update(0.1, blank({ time: 90, killsByTag: { "boss-pod": 2, boss: 1 } }));
    expect(dir.finished).toBe(true);
    expect(dir.won).toBe(true);
  });

  it("fails on time limit and on player death", () => {
    const m = getMission("redline");
    const a = new MissionDirector(m);
    a.update(0.1, blank({ time: m.timeLimit + 1 }));
    expect(a.finished).toBe(true);
    expect(a.won).toBe(false);

    const b = new MissionDirector(m);
    b.update(0.1, blank({ time: 5, playerAlive: false }));
    expect(b.finished).toBe(true);
    expect(b.failReason).toMatch(/Wing down/);
  });

  it("every mission has a complete, wired definition", () => {
    expect(MISSIONS).toHaveLength(4);
    for (const m of MISSIONS) {
      expect(m.objectives.length).toBeGreaterThanOrEqual(2);
      expect(m.waves.length).toBeGreaterThanOrEqual(2);
      expect(m.timeLimit).toBeGreaterThanOrEqual(600);
      const ids = new Set(m.objectives.map((o) => o.id));
      for (const w of m.waves) {
        if (w.trigger.kind === "objective") expect(ids.has(w.trigger.id)).toBe(true);
        if (w.trigger.kind === "kills") {
          const tag = w.trigger.tag;
          const tagged = m.objectives.some((o) => o.tag === tag);
          expect(tagged || tag === "boss-pod" || tag === "adds").toBe(true);
        }
      }
      for (const o of m.objectives) {
        if (o.kind === "protect") {
          expect(m.structures.some((s) => s.id === o.protectId)).toBe(true);
        }
      }
    }
  });

  it("computes score breakdown and medal from thresholds", () => {
    const m = getMission("redline");
    const dir = new MissionDirector(m);
    const res = computeResult(
      {
        mission: m,
        won: true,
        time: 180,
        kills: 7,
        killScore: 7 * 100,
        shotsFired: 400,
        shotsHit: 150,
        requiredDone: 4,
        optionalDone: 1,
        optionalTotal: 1,
        difficultyMul: 1,
      },
      dir.objectives,
    );
    expect(res.breakdown.kills).toBe(700);
    expect(res.breakdown.accuracy).toBe(Math.round((150 / 400) * 900));
    expect(res.breakdown.timeBonus).toBe(Math.round((m.timeLimit - 180) * 1.5));
    expect(res.breakdown.objectiveBonus).toBe(4 * 300 + 900);
    expect(res.breakdown.total).toBe(
      res.breakdown.kills + res.breakdown.accuracy + res.breakdown.timeBonus + res.breakdown.objectiveBonus,
    );
    expect(res.medal).toBe("gold");
    expect(res.optionalComplete).toBe(true);
  });
});
