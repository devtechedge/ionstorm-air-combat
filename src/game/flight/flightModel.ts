import { Euler, Quaternion, Vector3 } from "three";
import { clamp, damp, DEG, G0, lerp, RAD } from "@/game/core/math";
import type { FlightBody, FlightInput, FlightSpec } from "@/game/core/types";

const _fwd = new Vector3();
const _up = new Vector3();
const _right = new Vector3();
const _accel = new Vector3();
const _localVel = new Vector3();
const _invQuat = new Quaternion();
const _deltaQuat = new Quaternion();
const _euler = new Euler();

export interface FlightTelemetry {
  speed: number;
  altitude: number;
  aoa: number;
  gLoad: number;
  stalled: boolean;
  overspeed: boolean;
  bank: number;
  heading: number;
  lift: number;
}

export function createFlightBody(
  pos: Vector3,
  headingDeg: number,
  speed: number,
  throttle = 0.7,
): FlightBody {
  const quat = new Quaternion().setFromEuler(
    new Euler(0, headingDeg * DEG, 0, "YXZ"),
  );
  const fwd = new Vector3(0, 0, -1).applyQuaternion(quat);
  return {
    pos: pos.clone(),
    vel: fwd.multiplyScalar(speed),
    quat,
    throttle,
    afterburner: false,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    speed,
    altitude: pos.y,
    aoa: 0,
    gLoad: 1,
    stalled: false,
    overspeed: false,
    bank: 0,
    heading: headingDeg,
  };
}

export function setHeading(body: FlightBody, headingDeg: number): void {
  body.quat.setFromEuler(new Euler(0, headingDeg * DEG, 0, "YXZ"));
}

/**
 * Fixed-step arcade-simulation flight model.
 *
 * Thrust, quadratic drag, AoA-driven lift with a stall break, induced side-slip
 * damping and rate-limited control. No randomness: identical inputs produce
 * identical outputs, which is what the replay and the tests rely on.
 */
export function stepFlight(
  body: FlightBody,
  input: FlightInput,
  spec: FlightSpec,
  dt: number,
  assist = 0,
): FlightTelemetry {
  _fwd.set(0, 0, -1).applyQuaternion(body.quat);
  _up.set(0, 1, 0).applyQuaternion(body.quat);
  _right.set(1, 0, 0).applyQuaternion(body.quat);

  const speed = body.vel.length();
  const altitude = Math.max(0, body.pos.y);
  const rho = Math.exp(-altitude / 9000);

  body.altitude = altitude;
  body.speed = speed;
  body.throttle = clamp(input.throttle, 0, 1);
  body.afterburner = input.afterburner && body.throttle > 0.55;

  // ---- control authority falls off with airspeed ----
  const authority = clamp(speed / 130, 0.08, 1) * (body.stalled ? 0.45 : 1);

  // ---- body-frame velocity: angle of attack and slip ----
  _invQuat.copy(body.quat).invert();
  _localVel.copy(body.vel).applyQuaternion(_invQuat);
  const forwardSpeed = Math.max(0.001, -_localVel.z);
  const aoa = Math.atan2(-_localVel.y, forwardSpeed);
  const slip = Math.atan2(_localVel.x, forwardSpeed);
  const aoaAbs = Math.abs(aoa);

  body.aoa = aoa;

  // ---- pitch / roll / yaw rates ----
  const bank = Math.atan2(-_right.y, _up.y);
  body.bank = bank;

  const stallAoa = 0.3;
  let cl = clamp(0.25 + aoa * 3.2, 0, 1.2);

  // Fly-by-wire trim: with the stick near neutral the flight computer biases the
  // wing toward a 1g balance, which is what keeps a modern jet level hands-off.
  const trimCl = clamp(
    G0 / Math.max(1e-3, rho * speed * speed * spec.liftCoef),
    0.02,
    1.15,
  );
  const trimWeight = (1 - clamp(Math.abs(input.pitch) * 1.7, 0, 1)) * 0.9;
  cl = lerp(cl, trimCl, trimWeight);

  // Turn compensation assist: hold altitude in a bank by pulling the extra lift
  // the vertical component needs. Off on Ace, where the pilot flies the turn.
  if (assist > 0.01) {
    const comp = 1 / Math.max(0.42, Math.cos(bank));
    cl = Math.min(1.32, cl * lerp(1, comp, assist));
  }

  let stalled = aoaAbs > stallAoa || speed < spec.stallSpeed * 0.9;
  if (aoaAbs > stallAoa) {
    const over = aoaAbs - stallAoa;
    cl *= clamp(1 - over * 3.4, 0.12, 1);
  }

  const pitchTarget =
    input.pitch * spec.pitchRate * authority -
    aoa * spec.stability * (1 - Math.abs(input.pitch) * 0.6) * (1 - assist * 0.4);
  const rollTarget = input.roll * spec.rollRate * authority;
  const yawTarget = input.yaw * spec.yawRate * authority;

  body.pitchRate = damp(body.pitchRate, pitchTarget, 7, dt);
  body.rollRate = damp(body.rollRate, rollTarget, 9, dt);
  body.yawRate = damp(body.yawRate, yawTarget, 5, dt);

  // ---- coordinated turn: nose follows the flight path ----
  body.yawRate += -slip * 1.6 * authority;

  // ---- optional assists: auto-level and stall recovery ----
  if (assist > 0.01) {
    if (Math.abs(input.roll) < 0.06) {
      body.rollRate += bank * 1.35 * assist * authority;
    }
    if (stalled) {
      body.pitchRate -= 0.35 * assist * authority;
    }
  }

  if (stalled) {
    body.pitchRate -= 0.55 * (1 - assist * 0.5);
  }

  // ---- integrate rotation ----
  _euler.set(body.pitchRate * dt, body.yawRate * dt, body.rollRate * dt, "YXZ");
  _deltaQuat.setFromEuler(_euler);
  body.quat.multiply(_deltaQuat).normalize();

  // ---- forces ----
  const thrustAccel =
    (body.afterburner ? spec.afterburner : spec.thrust) *
    body.throttle *
    (0.6 + 0.4 * rho);

  _accel.copy(_fwd).multiplyScalar(thrustAccel);

  const dragAccel = speed * speed * spec.dragCoef * rho + 1.6;
  if (speed > 0.001) {
    _accel.addScaledVector(body.vel, -dragAccel / speed);
  }

  let lift = rho * speed * speed * cl * spec.liftCoef;
  const liftCap = spec.maxG * G0;
  if (lift > liftCap) lift = liftCap;
  if (speed < spec.stallSpeed) lift *= clamp(speed / spec.stallSpeed, 0.1, 1);
  _accel.addScaledVector(_up, lift);

  _accel.y -= G0;

  // A banked wing turns the velocity vector; the nose then weathercocks into the
  // new relative wind through the yaw term above. Pulling the velocity back onto
  // the nose here (a "side force") would cancel the turn, so it is deliberately
  // absent: slip is what the yaw feedback is for.

  // ---- overspeed buffet: the airframe refuses to keep accelerating past VNE ----
  if (speed > spec.vne) {
    _accel.addScaledVector(body.vel, -((speed - spec.vne) * 0.55) / Math.max(1, speed));
  }

  body.vel.addScaledVector(_accel, dt);
  body.pos.addScaledVector(body.vel, dt);

  const newSpeed = body.vel.length();
  body.speed = newSpeed;
  body.gLoad = lift / G0;
  body.stalled = stalled;
  body.overspeed = newSpeed > spec.vne;
  _fwd.set(0, 0, -1).applyQuaternion(body.quat);
  body.heading = (Math.atan2(_fwd.x, -_fwd.z) * RAD + 360) % 360;

  return {
    speed: newSpeed,
    altitude,
    aoa: aoa * RAD,
    gLoad: body.gLoad,
    stalled,
    overspeed: body.overspeed,
    bank,
    heading: body.heading,
    lift,
  };
}

/** Straight-line ballistic step used by projectiles. */
export function stepBallistic(
  pos: Vector3,
  vel: Vector3,
  dt: number,
  gravity = 0,
  drag = 0,
): void {
  pos.addScaledVector(vel, dt);
  if (drag > 0) {
    vel.multiplyScalar(Math.max(0, 1 - drag * dt));
  }
  vel.y -= gravity * dt;
}

/** Rotate a direction toward a target direction with a capped angular rate. */
export function turnToward(
  current: Vector3,
  target: Vector3,
  maxRadians: number,
  out: Vector3,
): Vector3 {
  out.copy(current).normalize();
  const t = target.lengthSq() > 0 ? target.clone().normalize() : new Vector3(0, 0, -1);
  const dot = clamp(out.dot(t), -1, 1);
  const angle = Math.acos(dot);
  if (angle < 1e-5) return out;
  const step = Math.min(angle, maxRadians);
  if (angle > Math.PI - 1e-4) {
    // Opposite directions: pick any perpendicular axis.
    const axis = new Vector3(0, 1, 0).cross(out);
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    axis.normalize();
    out.applyAxisAngle(axis, step);
    return out;
  }
  const axis = out.clone().cross(t).normalize();
  out.applyAxisAngle(axis, step);
  return out;
}

/** Standard atmosphere approximation, used by the HUD and audio. */
export function airDensity(altitude: number): number {
  return Math.exp(-Math.max(0, altitude) / 9000);
}
