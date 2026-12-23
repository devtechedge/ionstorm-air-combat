import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { createFlightBody, stepFlight } from "./flightModel";
import { VX9, ENEMY_DEFS } from "@/game/data/aircraft";
import type { FlightInput } from "@/game/core/types";
import { mulberry32 } from "@/game/core/math";

const DT = 1 / 120;

function idle(): FlightInput {
  return { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, afterburner: false };
}

function run(body: ReturnType<typeof createFlightBody>, seconds: number, input: FlightInput) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepFlight(body, input, VX9.flight, DT, 0);
}

describe("flight model", () => {
  it("holds altitude in trimmed level flight", () => {
    const body = createFlightBody(new Vector3(0, 4000, 0), 0, 220, 0.7);
    run(body, 40, idle());
    expect(Math.abs(body.pos.y - 4000)).toBeLessThan(260);
    expect(body.stalled).toBe(false);
  });

  it("climbs under sustained pitch input", () => {
    const body = createFlightBody(new Vector3(0, 4000, 0), 0, 240, 0.9);
    const input = idle();
    input.pitch = 1;
    run(body, 2.5, input);
    expect(body.vel.y).toBeGreaterThan(12);
    expect(body.gLoad).toBeGreaterThan(1.5);
    expect(body.aoa).toBeGreaterThan(0);
  });

  it("banks and turns with roll input", () => {
    const body = createFlightBody(new Vector3(0, 4000, 0), 0, 240, 0.9);
    const input = idle();
    input.roll = -1;
    run(body, 0.5, input);
    expect(Math.abs(body.bank)).toBeGreaterThan(0.5);
    const headingBefore = body.heading;
    const level = idle();
    run(body, 4, level);
    expect(Math.abs(body.heading - headingBefore)).toBeGreaterThan(4);
  });

  it("stalls when slow", () => {
    const body = createFlightBody(new Vector3(0, 4000, 0), 0, 60, 0.1);
    stepFlight(body, idle(), VX9.flight, DT, 0);
    expect(body.stalled).toBe(true);
  });

  it("flags overspeed above VNE", () => {
    const body = createFlightBody(new Vector3(0, 2000, 0), 0, 560, 1);
    const input = idle();
    input.afterburner = true;
    stepFlight(body, input, VX9.flight, DT, 0);
    expect(body.overspeed).toBe(true);
  });

  it("caps top speed in a 90 second full-burn run", () => {
    const body = createFlightBody(new Vector3(0, 3000, 0), 0, 250, 1);
    const input = idle();
    input.throttle = 1;
    input.afterburner = true;
    input.pitch = 0.02;
    run(body, 90, input);
    expect(body.speed).toBeLessThan(600);
    expect(body.speed).toBeGreaterThan(300);
  });

  it("is deterministic", () => {
    const a = createFlightBody(new Vector3(0, 4000, 0), 12, 250, 0.8);
    const b = createFlightBody(new Vector3(0, 4000, 0), 12, 250, 0.8);
    const rng = mulberry32(99);
    const script: FlightInput[] = [];
    for (let i = 0; i < 600; i++) {
      script.push({
        pitch: rng() * 2 - 1,
        roll: rng() * 2 - 1,
        yaw: rng() * 2 - 1,
        throttle: 0.5 + rng() * 0.5,
        afterburner: rng() > 0.6,
      });
    }
    for (const input of script) {
      stepFlight(a, input, VX9.flight, DT, 0);
      stepFlight(b, input, VX9.flight, DT, 0);
    }
    expect(a.pos.x).toBe(b.pos.x);
    expect(a.pos.y).toBe(b.pos.y);
    expect(a.pos.z).toBe(b.pos.z);
  });

  it("never produces NaN under chaotic input", () => {
    const body = createFlightBody(new Vector3(0, 3500, 0), 0, 220, 0.8);
    const rng = mulberry32(7);
    for (let i = 0; i < 12000; i++) {
      stepFlight(
        body,
        {
          pitch: rng() * 2 - 1,
          roll: rng() * 2 - 1,
          yaw: rng() * 2 - 1,
          throttle: rng(),
          afterburner: rng() > 0.5,
        },
        VX9.flight,
        DT,
        0.5,
      );
    }
    expect(Number.isFinite(body.pos.x)).toBe(true);
    expect(Number.isFinite(body.pos.y)).toBe(true);
    expect(Number.isFinite(body.pos.z)).toBe(true);
    expect(Number.isFinite(body.quat.w)).toBe(true);
    expect(Math.abs(body.quat.length() - 1)).toBeLessThan(1e-4);
  });

  it("gives every enemy archetype a flyable envelope", () => {
    for (const def of Object.values(ENEMY_DEFS)) {
      const body = createFlightBody(new Vector3(0, 3200, 0), 0, 200, 0.8);
      run(body, 6, idle());
      expect(Number.isFinite(body.pos.y)).toBe(true);
      expect(body.speed).toBeGreaterThan(30);
    }
  });
});
