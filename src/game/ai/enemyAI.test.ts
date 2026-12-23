import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  createAIState,
  updateAI,
  steerToward,
  type AIEntityView,
  type AIWorldView,
} from "./enemyAI";
import { createFlightBody, stepFlight } from "@/game/flight/flightModel";
import { ENEMY_DEFS } from "@/game/data/aircraft";
import { mulberry32 } from "@/game/core/math";
import type { CombatTarget } from "@/game/combat/combat";

const DT = 1 / 120;

function makePlayer(pos: Vector3): CombatTarget & { forward: Vector3 } {
  return {
    id: 1,
    team: "player",
    pos,
    vel: new Vector3(),
    radius: 7,
    hp: 100,
    maxHp: 100,
    shield: 60,
    maxShield: 60,
    alive: true,
    forward: new Vector3(0, 0, -1),
  };
}

function makeEnemy(kind: keyof typeof ENEMY_DEFS, pos: Vector3, heading = 0): AIEntityView {
  const def = ENEMY_DEFS[kind];
  const rng = mulberry32(42);
  const body = createFlightBody(pos, heading, 210, 0.85);
  return {
    id: 2,
    kind,
    pos: body.pos,
    vel: body.vel,
    body,
    def,
    hp: def.hp,
    maxHp: def.hp,
    alive: true,
    ai: createAIState(kind, pos, rng),
  };
}

function sim(
  enemy: AIEntityView,
  player: CombatTarget,
  seconds: number,
  opts: { incoming?: () => number; rngSeed?: number; onAction?: (a: ReturnType<typeof updateAI>) => void } = {},
) {
  const rng = mulberry32(opts.rngSeed ?? 7);
  const world: AIWorldView = {
    player: player as CombatTarget & { forward: Vector3 },
    playerAlive: true,
    objective: null,
    incomingMissiles: opts.incoming?.() ?? 0,
    rng,
    aggression: 0.8,
    accuracy: 1,
    time: 0,
    bossPhase: 1,
  };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    world.time = i * DT;
    world.incomingMissiles = opts.incoming?.() ?? 0;
    const action = updateAI(enemy, DT, world);
    opts.onAction?.(action);
    stepFlight(enemy.body, action.input, enemy.def.flight, DT, 0);
  }
}

describe("enemy AI", () => {
  it("transitions patrol -> approach -> attack on a target ahead", () => {
    const player = makePlayer(new Vector3(0, 4000, -1500));
    const enemy = makeEnemy("interceptor", new Vector3(0, 4000, 0));
    expect(enemy.ai.state).toBe("patrol");
    sim(enemy, player, 0.3);
    expect(enemy.ai.state).toBe("approach");
    sim(enemy, player, 8);
    expect(["attack", "evade"]).toContain(enemy.ai.state);
  });

  it("fires cannon bursts from attack state", () => {
    const player = makePlayer(new Vector3(0, 4000, -900));
    const enemy = makeEnemy("interceptor", new Vector3(0, 4000, 0));
    let shots = 0;
    sim(enemy, player, 9, {
      onAction: (a) => {
        if (a.firePrimary) shots++;
      },
    });
    expect(shots).toBeGreaterThan(3);
    expect(enemy.ai.state).not.toBe("patrol");
  });

  it("evades and drops countermeasures when a missile is inbound", () => {
    const player = makePlayer(new Vector3(0, 4000, -800));
    const enemy = makeEnemy("interceptor", new Vector3(0, 4000, 0));
    let flares = 0;
    let sawEvade = false;
    sim(enemy, player, 10, {
      incoming: () => 1,
      onAction: (a) => {
        if (a.flare) flares++;
        if (enemy.ai.state === "evade") sawEvade = true;
      },
    });
    expect(sawEvade).toBe(true);
    expect(flares).toBeGreaterThan(0);
    expect(enemy.ai.flareCooldown).toBeGreaterThan(0);
  });

  it("lance charges a telegraphed heavy shot", () => {
    const player = makePlayer(new Vector3(0, 4000, -1400));
    const enemy = makeEnemy("lance", new Vector3(0, 4000, 0));
    let heavies = 0;
    let maxCharge = 0;
    sim(enemy, player, 14, {
      onAction: (a) => {
        if (a.fireHeavy) heavies++;
        maxCharge = Math.max(maxCharge, enemy.ai.charge);
      },
    });
    expect(maxCharge).toBeGreaterThan(0.5);
    expect(heavies).toBeGreaterThan(0);
  });

  it("phantom engages its cloak", () => {
    const player = makePlayer(new Vector3(0, 4000, -900));
    const enemy = makeEnemy("phantom", new Vector3(0, 4000, 0));
    let cloaked = false;
    sim(enemy, player, 10, {
      onAction: () => {
        if (enemy.ai.cloakActive) cloaked = true;
      },
    });
    expect(cloaked).toBe(true);
  });

  it("guardian launches missiles at stand-off range", () => {
    const player = makePlayer(new Vector3(0, 4000, -1300));
    const enemy = makeEnemy("guardian", new Vector3(0, 4000, 0));
    let heavies = 0;
    sim(enemy, player, 16, {
      onAction: (a) => {
        if (a.fireHeavy) heavies++;
      },
    });
    expect(heavies).toBeGreaterThan(0);
  });

  it("keeps all archetypes finite and airborne for 20 seconds", () => {
    for (const kind of Object.keys(ENEMY_DEFS) as (keyof typeof ENEMY_DEFS)[]) {
      const player = makePlayer(new Vector3(0, 4000, -1200));
      const enemy = makeEnemy(kind, new Vector3(0, 4000, 0));
      sim(enemy, player, 20);
      expect(Number.isFinite(enemy.pos.x), kind).toBe(true);
      expect(Number.isFinite(enemy.pos.y), kind).toBe(true);
      expect(enemy.pos.y, kind).toBeGreaterThan(200);
    }
  });

  it("steerToward banks right for a target to the right", () => {
    const body = createFlightBody(new Vector3(0, 4000, 0), 0, 240, 0.9);
    const input = steerToward(body, new Vector3(400, 4000, -600), 1, false);
    expect(input.roll).toBeLessThan(0);
    const left = steerToward(body, new Vector3(-400, 4000, -600), 1, false);
    expect(left.roll).toBeGreaterThan(0);
  });
});
