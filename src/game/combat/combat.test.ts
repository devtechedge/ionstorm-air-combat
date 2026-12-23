import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { CombatSystem, type CombatTarget, type Missile } from "./combat";
import { applyDamage } from "./damage";
import { TargetTracker, solveIntercept } from "./tracking";
import { CANNON, MISSILE } from "./weapons";

function target(id: number, pos: [number, number, number], over: Partial<CombatTarget> = {}): CombatTarget {
  return {
    id,
    team: "hostile",
    pos: new Vector3(...pos),
    vel: new Vector3(),
    radius: 6,
    hp: 100,
    maxHp: 100,
    shield: 0,
    maxShield: 0,
    alive: true,
    ...over,
  };
}

describe("damage model", () => {
  it("absorbs into shields first and spills into the hull", () => {
    const t = target(1, [0, 0, 0], { shield: 20, maxShield: 20, hp: 50, maxHp: 50 });
    const a = applyDamage(t, 12);
    expect(t.shield).toBe(8);
    expect(t.hp).toBe(50);
    expect(a.shieldDamage).toBe(12);
    expect(a.damage).toBe(0);

    const b = applyDamage(t, 20);
    expect(t.shield).toBe(0);
    expect(t.hp).toBe(38);
    expect(b.shieldDamage).toBe(8);
    expect(b.damage).toBe(12);
  });

  it("strips shields faster with a shield multiplier", () => {
    const t = target(1, [0, 0, 0], { shield: 30, maxShield: 30 });
    const a = applyDamage(t, 10, { shieldMul: 2.6 });
    expect(t.shield).toBe(4);
    expect(a.shieldDamage).toBe(26);
    expect(t.hp).toBe(100);
  });

  it("marks a target dead on lethal damage", () => {
    const t = target(1, [0, 0, 0], { hp: 5, maxHp: 5 });
    const a = applyDamage(t, 50);
    expect(a.killed).toBe(true);
    expect(t.alive).toBe(false);
    expect(t.hp).toBe(0);
  });

  it("applies shield burst reduction", () => {
    const t = target(1, [0, 0, 0], { hp: 100, maxHp: 100 });
    applyDamage(t, 50, { reduction: 0.82 });
    expect(t.hp).toBe(91);
  });
});

describe("projectiles", () => {
  it("travels at cannon speed and does not hit instantly", () => {
    const sim = new CombatSystem(1);
    let hits = 0;
    sim.events.onHit = () => hits++;
    const t = target(10, [0, 0, -880], { hp: 100, maxHp: 100 });
    sim.spawnProjectile({
      kind: "cannon",
      ownerId: 1,
      team: "player",
      pos: new Vector3(0, 0, 0),
      vel: new Vector3(0, 0, -CANNON.speed),
      life: 1.5,
      damage: 10,
    });
    const dt = 1 / 120;
    for (let i = 0; i < 30; i++) sim.stepProjectiles(dt, [t]);
    expect(hits).toBe(0);
    expect(t.hp).toBe(100);

    for (let i = 0; i < 180 && hits === 0; i++) sim.stepProjectiles(dt, [t]);
    expect(hits).toBe(1);
    expect(t.hp).toBe(90);
  });

  it("uses swept collision against small fast targets", () => {
    const sim = new CombatSystem(1);
    let hits = 0;
    sim.events.onHit = () => hits++;
    const t = target(10, [0, 0, -100], { radius: 1.5, hp: 50, maxHp: 50 });
    sim.spawnProjectile({
      kind: "cannon",
      ownerId: 1,
      team: "player",
      pos: new Vector3(0, 0, -99),
      vel: new Vector3(0, 0, -1200),
      life: 1,
      damage: 5,
    });
    sim.stepProjectiles(1 / 120, [t]);
    expect(hits).toBe(1);
  });

  it("never damages its own team", () => {
    const sim = new CombatSystem(1);
    let hits = 0;
    sim.events.onHit = () => hits++;
    const ally = target(10, [0, 0, -60], { team: "player" });
    sim.spawnProjectile({
      kind: "cannon",
      ownerId: 1,
      team: "player",
      pos: new Vector3(0, 0, 0),
      vel: new Vector3(0, 0, -880),
      life: 1,
      damage: 10,
    });
    for (let i = 0; i < 60; i++) sim.stepProjectiles(1 / 120, [ally]);
    expect(hits).toBe(0);
    expect(ally.hp).toBe(100);
  });

  it("returns pooled projectiles to the free list", () => {
    const sim = new CombatSystem(1);
    for (let i = 0; i < 400; i++) {
      sim.spawnProjectile({
        kind: "cannon",
        ownerId: 1,
        team: "player",
        pos: new Vector3(),
        vel: new Vector3(0, 0, -500),
        life: 0.05,
        damage: 1,
      });
    }
    expect(sim.activeProjectileCount).toBeLessThanOrEqual(320);
    for (let i = 0; i < 20; i++) sim.stepProjectiles(1 / 120, []);
    expect(sim.activeProjectileCount).toBe(0);
  });
});

describe("missiles", () => {
  it("leads and hits a crossing target", () => {
    const sim = new CombatSystem(1);
    const hits: number[] = [];
    sim.events.onHit = (e) => hits.push(e.damage);
    const t = target(20, [0, 4000, -700], {
      vel: new Vector3(140, 0, -40),
      hp: 200,
      maxHp: 200,
      radius: 7,
    });
    sim.launchMissile({
      ownerId: 1,
      team: "player",
      kind: "player",
      pos: new Vector3(0, 4000, 0),
      dir: new Vector3(0, 0, -1),
      targetId: 20,
      damage: 90,
    });
    const dt = 1 / 120;
    for (let i = 0; i < 120 * 8 && hits.length === 0; i++) {
      t.pos.addScaledVector(t.vel!, dt);
      sim.stepMissiles(dt, [t]);
    }
    expect(hits.length).toBe(1);
    expect(t.hp).toBeLessThan(200);
  });

  it("loses lock and misses when the target leaves the seeker cone", () => {
    const sim = new CombatSystem(1);
    let hits = 0;
    sim.events.onHit = () => hits++;
    const t = target(20, [0, 4000, -700], { hp: 200, maxHp: 200 });
    const m: Missile = sim.launchMissile({
      ownerId: 1,
      team: "player",
      kind: "player",
      pos: new Vector3(0, 4000, 0),
      dir: new Vector3(0, 0, -1),
      targetId: 20,
      damage: 90,
    })!;
    const dt = 1 / 120;
    for (let i = 0; i < 40; i++) sim.stepMissiles(dt, [t]);
    // Target beams out to the side: the seeker cannot follow inside its gimbal.
    t.pos.set(1200, 4000, -260);
    for (let i = 0; i < 120; i++) sim.stepMissiles(dt, [t]);
    expect(m.state).toBe("lost");
    for (let i = 0; i < 600; i++) sim.stepMissiles(dt, [t]);
    expect(hits).toBe(0);
    expect(t.hp).toBe(200);
  });

  it("is seduced by a countermeasure flare", () => {
    const sim = new CombatSystem(7);
    let hits = 0;
    let evaded = 0;
    sim.events.onHit = () => hits++;
    sim.events.onMissileEvaded = () => evaded++;
    const t = target(20, [0, 4000, -900], { hp: 200, maxHp: 200 });
    const m = sim.launchMissile({
      ownerId: 2,
      team: "hostile",
      kind: "enemy",
      pos: new Vector3(0, 4000, 0),
      dir: new Vector3(0, 0, -1),
      targetId: 20,
      damage: 40,
    })!;
    // Player drops a flare ahead of the missile.
    sim.spawnProjectile({
      kind: "flare",
      ownerId: 20,
      team: "player",
      pos: new Vector3(6, 4004, -230),
      vel: new Vector3(0, 0, 0),
      life: 2.6,
      damage: 0,
      radius: 1,
      isFlare: true,
    });
    const dt = 1 / 120;
    for (let i = 0; i < 120 * 3; i++) sim.stepMissiles(dt, [t]);
    expect(evaded).toBeGreaterThan(0);
    expect(hits).toBe(0);
    expect(m.active).toBe(false);
  });

  it("expires cleanly without a target", () => {
    const sim = new CombatSystem(1);
    sim.launchMissile({
      ownerId: 1,
      team: "player",
      kind: "player",
      pos: new Vector3(0, 4500, 0),
      dir: new Vector3(0, 0, -1),
      targetId: null,
      damage: 50,
    });
    const dt = 1 / 120;
    for (let i = 0; i < 120 * 10; i++) sim.stepMissiles(dt, []);
    expect(sim.activeMissileCount).toBe(0);
  });
});

describe("target tracking and lead", () => {
  it("solves an intercept point ahead of a crossing target", () => {
    const out = new Vector3();
    const t = solveIntercept(
      new Vector3(0, 0, 0),
      new Vector3(0, 0, -600),
      new Vector3(100, 0, 0),
      800,
      out,
    );
    expect(t).not.toBeNull();
    expect(t!).toBeGreaterThan(0.6);
    expect(t!).toBeLessThan(0.9);
    expect(out.x).toBeGreaterThan(60);
    expect(out.z).toBeCloseTo(-600, 3);
  });

  it("acquires a lock inside cone and range, then drops it out of cone", () => {
    const tracker = new TargetTracker();
    const player = new Vector3(0, 0, 0);
    const fwd = new Vector3(0, 0, -1);
    const t = target(5, [0, 0, -900]);
    tracker.autoAcquire([t], player, fwd, MISSILE.lockConeCos, MISSILE.lockRange);
    expect(tracker.targetId).toBe(5);
    const cfg = { lockTime: 1.2, range: 2800, coneCos: MISSILE.lockConeCos };

    for (let i = 0; i < 60; i++) tracker.update(1 / 60, [t], player, fwd, cfg);
    expect(tracker.locked).toBe(false);
    expect(tracker.progress).toBeGreaterThan(0.5);
    for (let i = 0; i < 20; i++) tracker.update(1 / 60, [t], player, fwd, cfg);
    expect(tracker.locked).toBe(true);

    t.pos.set(900, 0, -100);
    for (let i = 0; i < 120; i++) tracker.update(1 / 60, [t], player, fwd, cfg);
    expect(tracker.locked).toBe(false);
    expect(tracker.progress).toBe(0);
    expect(tracker.targetId).toBeNull();
  });

  it("cycles targets and clears when none remain", () => {
    const tracker = new TargetTracker();
    const a = target(1, [0, 0, -500]);
    const b = target(2, [200, 0, -500]);
    const pos = new Vector3(0, 0, 0);
    const fwd = new Vector3(0, 0, -1);
    tracker.cycle([a, b], pos, fwd);
    const first = tracker.targetId;
    tracker.cycle([a, b], pos, fwd);
    expect(tracker.targetId).not.toBe(first);
    a.alive = false;
    b.alive = false;
    tracker.cycle([a, b], pos, fwd);
    expect(tracker.targetId).toBeNull();
  });
});
