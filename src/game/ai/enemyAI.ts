import { Quaternion, Vector3 } from "three";
import { clamp, TAU } from "@/game/core/math";
import type { CombatTarget } from "@/game/combat/combat";
import type { AircraftDef } from "@/game/data/aircraft";
import type { FlightBody, FlightInput } from "@/game/core/types";

export type AIStateName =
  | "patrol"
  | "approach"
  | "attack"
  | "evade"
  | "regroup"
  | "retreat";

export interface AIState {
  state: AIStateName;
  stateTime: number;
  anchor: Vector3;
  orbitAngle: number;
  orbitDir: number;
  orbitRadius: number;
  fireTimer: number;
  burst: number;
  heavyTimer: number;
  charge: number;
  chargeActive: boolean;
  flareCooldown: number;
  missileTimer: number;
  evadeCount: number;
  jinkPhase: number;
  cloakTimer: number;
  cloakCooldown: number;
  cloakActive: boolean;
  striker: boolean;
  objectiveId: number | null;
  targetId: number | null;
  /** 0..1 visual cloak alpha target, consumed by the renderer. */
  cloakAlpha: number;
}

export interface AIEntityView {
  id: number;
  kind: string;
  pos: Vector3;
  vel: Vector3;
  body: FlightBody;
  def: AircraftDef;
  hp: number;
  maxHp: number;
  alive: boolean;
  ai: AIState;
}

export interface AIWorldView {
  player: CombatTarget & { forward: Vector3 };
  playerAlive: boolean;
  objective: CombatTarget | null;
  incomingMissiles: number;
  rng: () => number;
  /** 0..1. Cadet AI reacts slower and aims looser, Ace is sharp. */
  aggression: number;
  /** 0..1. Scales fire cadence and aim error. */
  accuracy: number;
  time: number;
  /** Boss only: 1..3. */
  bossPhase?: number;
}

export interface AIAction {
  input: FlightInput;
  firePrimary: boolean;
  fireHeavy: boolean;
  flare: boolean;
  /** Boss radial burst request. */
  fireRadial: boolean;
  targetId: number | null;
}

interface Archetype {
  detect: number;
  attackRange: number;
  preferred: number;
  breakOff: number;
  maxAttackTime: number;
  evadeTime: number;
  fireCone: number;
  gunRange: number;
  burstSize: number;
  burstInterval: number;
  burstPause: number;
  heavy: "lance" | "missile" | "radial" | null;
  heavyInterval: number;
  heavyRange: number;
  heavyCone: number;
  chargeTime: number;
  canRetreat: boolean;
  jinkStrength: number;
  orbitRadius: number;
  cruise: number;
  burn: boolean;
  cloak: boolean;
  cloakInterval: number;
  cloakDuration: number;
}

const BASE: Archetype = {
  detect: 2400,
  attackRange: 1100,
  preferred: 520,
  breakOff: 190,
  maxAttackTime: 12,
  evadeTime: 2.2,
  fireCone: 0.16,
  gunRange: 900,
  burstSize: 3,
  burstInterval: 0.09,
  burstPause: 0.9,
  heavy: null,
  heavyInterval: 4,
  heavyRange: 2000,
  heavyCone: 0.25,
  chargeTime: 1.1,
  canRetreat: true,
  jinkStrength: 1,
  orbitRadius: 520,
  cruise: 0.85,
  burn: false,
  cloak: false,
  cloakInterval: 6.5,
  cloakDuration: 1.4,
};

export const ARCHETYPES: Record<string, Archetype> = {
  scout: {
    ...BASE,
    detect: 2600,
    attackRange: 800,
    preferred: 420,
    breakOff: 160,
    evadeTime: 1.6,
    fireCone: 0.2,
    gunRange: 720,
    burstSize: 2,
    burstInterval: 0.12,
    burstPause: 1.1,
    canRetreat: false,
    orbitRadius: 620,
  },
  interceptor: {
    ...BASE,
    detect: 2800,
    attackRange: 1000,
    preferred: 340,
    breakOff: 170,
    evadeTime: 1.5,
    fireCone: 0.18,
    gunRange: 800,
    burstSize: 4,
    burstInterval: 0.075,
    burstPause: 0.75,
    canRetreat: false,
    orbitRadius: 460,
    burn: true,
  },
  lance: {
    ...BASE,
    detect: 3200,
    attackRange: 2100,
    preferred: 1300,
    breakOff: 520,
    maxAttackTime: 18,
    evadeTime: 2.6,
    fireCone: 0.1,
    gunRange: 0,
    burstSize: 0,
    burstPause: 0,
    heavy: "lance",
    heavyInterval: 2.4,
    heavyRange: 2000,
    heavyCone: 0.26,
    chargeTime: 1.25,
    jinkStrength: 1.6,
    orbitRadius: 800,
  },
  shield: {
    ...BASE,
    detect: 3000,
    attackRange: 1150,
    preferred: 460,
    breakOff: 190,
    evadeTime: 1.8,
    fireCone: 0.15,
    gunRange: 920,
    burstSize: 4,
    burstInterval: 0.08,
    burstPause: 0.6,
    canRetreat: false,
    orbitRadius: 520,
    burn: true,
  },
  phantom: {
    ...BASE,
    detect: 3000,
    attackRange: 1000,
    preferred: 380,
    breakOff: 170,
    evadeTime: 1.4,
    fireCone: 0.17,
    gunRange: 860,
    burstSize: 4,
    burstInterval: 0.07,
    burstPause: 0.55,
    heavy: "missile",
    heavyInterval: 6.5,
    heavyRange: 2100,
    heavyCone: 0.24,
    canRetreat: false,
    jinkStrength: 1.5,
    orbitRadius: 500,
    burn: true,
    cloak: true,
    cloakInterval: 6.5,
    cloakDuration: 1.4,
  },
  guardian: {
    ...BASE,
    detect: 3000,
    attackRange: 1500,
    preferred: 820,
    breakOff: 380,
    maxAttackTime: 22,
    evadeTime: 3,
    fireCone: 0.22,
    gunRange: 1150,
    burstSize: 6,
    burstInterval: 0.11,
    burstPause: 0.85,
    heavy: "missile",
    heavyInterval: 5.5,
    heavyRange: 2400,
    heavyCone: 0.3,
    jinkStrength: 0.7,
    orbitRadius: 900,
    cruise: 0.8,
  },
  boss: {
    ...BASE,
    detect: 5000,
    attackRange: 2600,
    preferred: 1200,
    breakOff: 480,
    maxAttackTime: 999,
    evadeTime: 2,
    fireCone: 0.24,
    gunRange: 1500,
    burstSize: 8,
    burstInterval: 0.08,
    burstPause: 0.7,
    heavy: "radial",
    heavyInterval: 4.2,
    heavyRange: 2600,
    heavyCone: 99,
    jinkStrength: 0.4,
    orbitRadius: 1100,
    cruise: 0.65,
  },
};

export function createAIState(
  kind: string,
  anchor: Vector3,
  rng: () => number,
  striker = false,
): AIState {
  const arch = ARCHETYPES[kind] ?? BASE;
  return {
    state: "patrol",
    stateTime: 0,
    anchor: anchor.clone(),
    orbitAngle: rng() * TAU,
    orbitDir: rng() < 0.5 ? -1 : 1,
    orbitRadius: arch.orbitRadius * (0.75 + rng() * 0.5),
    fireTimer: 0.4 + rng() * 1.2,
    burst: 0,
    heavyTimer: arch.heavyInterval * (0.5 + rng() * 0.5),
    charge: 0,
    chargeActive: false,
    flareCooldown: 0,
    missileTimer: 2 + rng() * 4,
    evadeCount: 0,
    jinkPhase: rng() * TAU,
    cloakTimer: arch.cloakInterval * (0.4 + rng() * 0.4),
    cloakCooldown: 0,
    cloakActive: false,
    striker,
    objectiveId: null,
    targetId: null,
    cloakAlpha: 0,
  };
}

const _fwd = new Vector3();
const _up = new Vector3();
const _right = new Vector3();
const _invQ = new Quaternion();
const _to = new Vector3();
const _local = new Vector3();
const _goal = new Vector3();
const _lead = new Vector3();
const _tmp = new Vector3();
const _away = new Vector3();

/** Bank-to-turn steering: turns a desired 3D point into stick inputs. */
export function steerToward(
  body: FlightBody,
  point: Vector3,
  throttle: number,
  afterburner: boolean,
  rollBias = 0,
): FlightInput {
  _fwd.set(0, 0, -1).applyQuaternion(body.quat);
  _to.copy(point).sub(body.pos);
  const dist = _to.length();
  if (dist < 1e-3) {
    return { pitch: 0, roll: 0, yaw: 0, throttle, afterburner };
  }
  _to.multiplyScalar(1 / dist);
  _invQ.copy(body.quat).invert();
  _local.copy(_to).applyQuaternion(_invQ);

  const yawErr = Math.atan2(_local.x, Math.max(0.0001, -_local.z));
  // Behind the aircraft: atan2 above returns near ±PI/2 for x, and -z small.
  const behind = -_local.z < 0 && Math.abs(_local.x) > Math.abs(_local.z) * 0.6;
  let pitchErr = Math.atan2(_local.y, Math.max(0.001, Math.hypot(_local.x, _local.z)));

  _up.set(0, 1, 0).applyQuaternion(body.quat);
  _right.set(1, 0, 0).applyQuaternion(body.quat);
  const bank = Math.atan2(-_right.y, _up.y);

  const turnSign = Math.sign(yawErr);
  const yawAbs = Math.abs(yawErr);
  let desiredBank = clamp(yawErr * 2.4 + rollBias, -1.4, 1.4);
  if (behind) desiredBank = turnSign * 1.35;

  let pitch = clamp(pitchErr * 2.8, -1, 1);
  // Pull hard while banked so the lift vector does the turning.
  if (yawAbs > 0.3 || behind) {
    pitch = clamp(Math.max(pitch, 0.45 + Math.min(0.55, yawAbs * 0.45)), -1, 1);
  }

  const roll = clamp((bank - desiredBank) * 2.4, -1, 1);
  const yaw = Math.abs(yawErr) < 0.3 ? clamp(yawErr * 0.8, -1, 1) : 0;
  // Positive yaw turns the nose left, so invert the right-hand error.
  const input: FlightInput = { pitch, roll, yaw: -yaw, throttle, afterburner };
  return input;
}

/** Steers away from a threat point, jinking laterally. */
function evadeSteer(
  e: AIEntityView,
  threatPos: Vector3,
  jinkDir: number,
  jinkStrength: number,
  throttle: number,
  burn: boolean,
): FlightInput {
  const body = e.body;
  _away.copy(body.pos).sub(threatPos);
  const d = _away.length();
  if (d > 1e-3) _away.multiplyScalar(1 / d);
  else _away.set(0, 0, -1);

  _fwd.set(0, 0, -1).applyQuaternion(body.quat);
  _right.set(1, 0, 0).applyQuaternion(body.quat);
  // Lateral component in the horizontal plane.
  _tmp.set(-_fwd.z, 0, _fwd.x);
  if (_tmp.lengthSq() < 1e-4) _tmp.set(1, 0, 0);
  _tmp.normalize().multiplyScalar(jinkDir * jinkStrength * 260);

  _goal.copy(body.pos).addScaledVector(_away, 340).add(_tmp);
  // Keep above the deck during defensive breaks.
  if (_goal.y < 1600) _goal.y = 1600 + 220 * jinkDir;
  return steerToward(body, _goal, throttle, burn, jinkDir * 0.35);
}

export function updateAI(e: AIEntityView, dt: number, world: AIWorldView): AIAction {
  const ai = e.ai;
  const body = e.body;
  const arch = ARCHETYPES[e.kind] ?? BASE;
  const action: AIAction = {
    input: { pitch: 0, roll: 0, yaw: 0, throttle: arch.cruise, afterburner: false },
    firePrimary: false,
    fireHeavy: false,
    flare: false,
    fireRadial: false,
    targetId: null,
  };

  ai.stateTime += dt;
  ai.fireTimer = Math.max(0, ai.fireTimer - dt);
  ai.heavyTimer = Math.max(0, ai.heavyTimer - dt);
  ai.flareCooldown = Math.max(0, ai.flareCooldown - dt);

  // ---- choose target: strikers prefer the objective unless the player is close ----
  let target: (CombatTarget & { forward?: Vector3 }) | null = null;
  let targetIsObjective = false;
  if (ai.striker && world.objective && world.objective.alive) {
    target = world.objective;
    targetIsObjective = true;
  }
  if (!target && world.playerAlive) target = world.player;
  ai.targetId = target ? target.id : null;
  if (!target) {
    ai.state = "patrol";
    action.input = steerToward(body, patrolPoint(e, arch, dt), arch.cruise, false);
    return action;
  }

  const toTarget = _to.copy(target.pos).sub(body.pos);
  const dist = toTarget.length();
  if (dist > 0.001) toTarget.multiplyScalar(1 / dist);
  _fwd.set(0, 0, -1).applyQuaternion(body.quat);
  const facing = _fwd.dot(toTarget);
  const offAngle = Math.acos(clamp(facing, -1, 1));

  // ---- phantom cloak cycle ----
  if (arch.cloak) {
    ai.cloakCooldown = Math.max(0, ai.cloakCooldown - dt);
    if (ai.cloakActive) {
      ai.cloakTimer -= dt;
      if (ai.cloakTimer <= 0 || ai.state === "retreat") {
        ai.cloakActive = false;
        ai.cloakCooldown = arch.cloakInterval * 0.7;
      }
    } else if (ai.cloakCooldown <= 0 && ai.state !== "patrol" && dist < arch.detect) {
      ai.cloakActive = true;
      ai.cloakTimer = arch.cloakDuration;
    }
  }
  ai.cloakAlpha = ai.cloakActive ? 1 : Math.max(0, ai.cloakAlpha - dt * 3);

  // ---- radar / awareness ----
  const aware = dist < arch.detect;
  const lowHp = e.hp / e.maxHp < 0.22;
  const threatened = world.incomingMissiles > 0;

  // ---- state transitions ----
  switch (ai.state) {
    case "patrol":
      if (aware) {
        ai.state = "approach";
        ai.stateTime = 0;
      }
      break;
    case "approach":
      if (dist < arch.attackRange) {
        ai.state = "attack";
        ai.stateTime = 0;
      } else if (!aware) {
        ai.state = "regroup";
        ai.stateTime = 0;
      }
      break;
    case "attack":
      if (
        (threatened && ai.flareCooldown <= 0) ||
        (!targetIsObjective && dist < arch.breakOff) ||
        ai.stateTime > arch.maxAttackTime / Math.max(0.5, world.aggression)
      ) {
        ai.state = "evade";
        ai.stateTime = 0;
        ai.evadeCount++;
        ai.jinkPhase = world.rng() * TAU;
      } else if (!targetIsObjective && lowHp && arch.canRetreat) {
        ai.state = "retreat";
        ai.stateTime = 0;
      } else if (dist > arch.detect * 1.5) {
        ai.state = "approach";
        ai.stateTime = 0;
      }
      break;
    case "evade":
      if (ai.stateTime > arch.evadeTime) {
        ai.state = "approach";
        ai.stateTime = 0;
      }
      break;
    case "retreat":
      if (ai.stateTime > 5 || e.hp / e.maxHp > 0.55) {
        ai.state = "regroup";
        ai.stateTime = 0;
      }
      break;
    case "regroup":
      if (dist < arch.detect * 0.85 && world.playerAlive) {
        ai.state = "approach";
        ai.stateTime = 0;
      }
      break;
  }

  // ---- steering per state ----
  let input: FlightInput;
  const tgtVel = target.vel ?? _tmp.set(0, 0, 0);
  const tGo = clamp(dist / Math.max(120, body.speed + 180), 0.15, 2.4);
  _lead.copy(target.pos).addScaledVector(tgtVel, tGo);

  // Aim wobble grows as accuracy drops, so cadet enemies genuinely miss.
  const wobble = (1 - world.accuracy) * 0.085 * Math.min(1, dist / 420);
  if (wobble > 0.001) {
    const ph = ai.jinkPhase + world.time * 1.7;
    _lead.x += Math.sin(ph) * wobble * dist;
    _lead.y += Math.cos(ph * 1.3) * wobble * dist * 0.7;
    _lead.z += Math.sin(ph * 0.7 + 1.3) * wobble * dist;
  }

  if (ai.state === "patrol") {
    input = steerToward(body, patrolPoint(e, arch, dt), arch.cruise, false);
  } else if (ai.state === "approach") {
    input = steerToward(body, _lead, 1, arch.burn && dist > 900);
  } else if (ai.state === "attack") {
    if (dist < arch.preferred * 0.62 && !targetIsObjective) {
      // Too close: extend away and come around.
      _fwd.set(0, 0, -1).applyQuaternion(body.quat);
      _goal.copy(body.pos).addScaledVector(_fwd, 600);
      _goal.y += 140;
      input = steerToward(body, _goal, 1, arch.burn);
    } else if (arch.heavy === "lance" || arch.heavy === "radial") {
      // Stand off and strafe laterally while charging.
      _right.set(1, 0, 0).applyQuaternion(body.quat);
      const t = world.time * 0.35 + ai.orbitAngle;
      _goal.copy(target.pos).addScaledVector(_right, Math.sin(t) * 380);
      _goal.addScaledVector(_to, -Math.min(dist, arch.preferred));
      _goal.addScaledVector(_to, Math.max(0, dist - arch.preferred));
      input = steerToward(body, _lead, 0.7, false);
      // lateral bias keeps the duel moving
      input.roll = clamp(input.roll + Math.sin(t) * 0.35, -1, 1);
    } else if (arch.heavy === "missile" && dist > arch.preferred * 1.5) {
      input = steerToward(body, _lead, 0.95, false);
    } else {
      input = steerToward(body, _lead, 1, arch.burn && dist > arch.preferred * 1.5);
    }
  } else if (ai.state === "evade") {
    ai.jinkPhase += dt * 2.4;
    const jinkDir = ai.evadeCount % 2 === 0 ? 1 : -1;
    input = evadeSteer(
      e,
      target.pos,
      jinkDir,
      arch.jinkStrength,
      1,
      ai.stateTime < arch.evadeTime * 0.6,
    );
    // Phantom blinks unpredictably mid-evasion.
    if (arch.cloak && !ai.cloakActive && ai.cloakCooldown <= 0 && ai.stateTime > 0.4) {
      ai.cloakActive = true;
      ai.cloakTimer = arch.cloakDuration * 0.8;
    }
  } else if (ai.state === "retreat") {
    _away.copy(body.pos).sub(target.pos);
    const d = Math.max(1, _away.length());
    _away.multiplyScalar(1 / d);
    _goal.copy(body.pos).addScaledVector(_away, 900);
    _goal.y += 180;
    input = steerToward(body, _goal, 1, true);
  } else {
    // regroup
    _goal.copy(ai.anchor);
    _goal.y += Math.sin(world.time * 0.3 + ai.jinkPhase) * 160;
    input = steerToward(body, _goal, arch.cruise, false);
  }

  // Cloaked phantoms jink hard while closing.
  if (ai.cloakActive && ai.state === "attack") {
    input.roll = clamp(input.roll + Math.sin(world.time * 5 + ai.jinkPhase) * 0.55, -1, 1);
  }

  action.input = input;
  action.targetId = target.id;

  // ---- weapons ----
  const canEngage = ai.state === "attack" || ai.state === "approach" || ai.state === "evade";
  const cadence = 1 / Math.max(0.35, world.accuracy);

  if (arch.gunRange > 0 && canEngage && dist < arch.gunRange) {
    const leadDir = _goal.copy(_lead).sub(body.pos).normalize();
    _fwd.set(0, 0, -1).applyQuaternion(body.quat);
    const leadOff = Math.acos(clamp(_fwd.dot(leadDir), -1, 1));
    if (leadOff < arch.fireCone + (1 - world.accuracy) * 0.05 && ai.fireTimer <= 0) {
      if (ai.burst <= 0) ai.burst = arch.burstSize;
      action.firePrimary = true;
      ai.burst--;
      ai.fireTimer = (ai.burst > 0 ? arch.burstInterval : arch.burstPause) * cadence;
    }
  }

  // Heavy weapons
  if (arch.heavy === "lance") {
    const inEnvelope = dist < arch.heavyRange && offAngle < arch.heavyCone;
    if (canEngage && inEnvelope && ai.heavyTimer <= 0) {
      ai.chargeActive = true;
      ai.charge = Math.min(1, ai.charge + dt / arch.chargeTime);
      if (ai.charge >= 1) {
        action.fireHeavy = true;
        ai.charge = 0;
        ai.chargeActive = false;
        ai.heavyTimer = arch.heavyInterval / Math.max(0.5, world.accuracy);
      }
    } else {
      ai.chargeActive = false;
      ai.charge = Math.max(0, ai.charge - dt * 2);
    }
  } else if (arch.heavy === "missile") {
    if (
      canEngage &&
      dist > 420 &&
      dist < arch.heavyRange &&
      offAngle < arch.heavyCone &&
      ai.heavyTimer <= 0
    ) {
      action.fireHeavy = true;
      ai.heavyTimer = arch.heavyInterval / Math.max(0.5, world.accuracy);
    }
  } else if (arch.heavy === "radial") {
    const phase = world.bossPhase ?? 1;
    const interval = phase >= 3 ? 2.6 : phase === 2 ? 3.4 : 4.2;
    if (canEngage && dist < arch.heavyRange && ai.heavyTimer <= 0) {
      action.fireRadial = true;
      ai.heavyTimer = interval;
    }
  }

  // ---- countermeasures ----
  if (
    threatened &&
    ai.flareCooldown <= 0 &&
    (ai.state === "evade" || ai.state === "attack") &&
    world.rng() < 0.55 + 0.35 * arch.jinkStrength
  ) {
    action.flare = true;
    ai.flareCooldown = 4.5;
  }

  return action;
}

function patrolPoint(e: AIEntityView, arch: Archetype, dt: number): Vector3 {
  const ai = e.ai;
  ai.orbitAngle += ai.orbitDir * dt * (0.24 + 40 / Math.max(120, e.body.speed));
  const a = ai.orbitAngle;
  _goal.set(
    ai.anchor.x + Math.cos(a) * ai.orbitRadius,
    ai.anchor.y + Math.sin(a * 1.7) * 90,
    ai.anchor.z + Math.sin(a) * ai.orbitRadius,
  );
  return _goal;
}
