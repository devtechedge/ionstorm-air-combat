import type { EnemyKind, FlightSpec } from "@/game/core/types";

export interface AircraftDef {
  id: string;
  name: string;
  role: string;
  flight: FlightSpec;
  hp: number;
  shield: number;
  radius: number;
  score: number;
  accent: number;
  emissive: number;
  body: number;
}

const playerFlight: FlightSpec = {
  thrust: 44,
  afterburner: 92,
  dragCoef: 0.00034,
  liftCoef: 0.0006,
  maxG: 9,
  pitchRate: 1.5,
  rollRate: 3.1,
  yawRate: 0.55,
  stallSpeed: 112,
  vne: 512,
  sideDamp: 1.9,
  stability: 0.9,
};

export const VX9: AircraftDef = {
  id: "vx9-wraith",
  name: "VX-9 Wraith",
  role: "Variable-geometry interceptor",
  flight: playerFlight,
  hp: 100,
  shield: 60,
  radius: 7.2,
  score: 0,
  accent: 0x56e7ff,
  emissive: 0x2ad8ff,
  body: 0x2a3138,
};

const enemyBase: FlightSpec = {
  thrust: 30,
  afterburner: 52,
  dragCoef: 0.00042,
  liftCoef: 0.00068,
  maxG: 7,
  pitchRate: 1.25,
  rollRate: 2.6,
  yawRate: 0.5,
  stallSpeed: 70,
  vne: 560,
  sideDamp: 2.1,
  stability: 1.1,
};

export const ENEMY_DEFS: Record<EnemyKind, AircraftDef> = {
  scout: {
    id: "scout",
    name: "Wisp Scout",
    role: "Reconnaissance drone",
    flight: { ...enemyBase, thrust: 38, afterburner: 66, pitchRate: 1.6, rollRate: 3.2, liftCoef: 0.00082 },
    hp: 26,
    shield: 0,
    radius: 5.2,
    score: 120,
    accent: 0xc084ff,
    emissive: 0xb06bff,
    body: 0x2b2440,
  },
  interceptor: {
    id: "interceptor",
    name: "Rake Interceptor",
    role: "Close-range attack drone",
    flight: { ...enemyBase, thrust: 34, afterburner: 60, pitchRate: 1.45, liftCoef: 0.00074 },
    hp: 40,
    shield: 12,
    radius: 6,
    score: 180,
    accent: 0xff8a5c,
    emissive: 0xff6a3d,
    body: 0x3a2a26,
  },
  lance: {
    id: "lance",
    name: "Lance Battery",
    role: "Ranged energy platform",
    flight: { ...enemyBase, thrust: 28, afterburner: 46, pitchRate: 1.0, rollRate: 2.0 },
    hp: 46,
    shield: 18,
    radius: 6.4,
    score: 210,
    accent: 0xff5c9a,
    emissive: 0xff3d7f,
    body: 0x38212f,
  },
  shield: {
    id: "shield",
    name: "Bulwark Fighter",
    role: "Directional-shield dogfighter",
    flight: { ...enemyBase, thrust: 36, afterburner: 62, pitchRate: 1.35, liftCoef: 0.00078 },
    hp: 58,
    shield: 52,
    radius: 7,
    score: 300,
    accent: 0x6b9dff,
    emissive: 0x4a7dff,
    body: 0x1f2b44,
  },
  phantom: {
    id: "phantom",
    name: "Phantom Cipher",
    role: "Camouflage interceptor",
    flight: { ...enemyBase, thrust: 40, afterburner: 70, pitchRate: 1.7, rollRate: 3.4 },
    hp: 44,
    shield: 22,
    radius: 6.2,
    score: 340,
    accent: 0x8cf0d8,
    emissive: 0x5ef2c4,
    body: 0x1c3a37,
  },
  guardian: {
    id: "guardian",
    name: "Aegis Guardian",
    role: "Heavy defensive craft",
    flight: { ...enemyBase, thrust: 22, afterburner: 34, pitchRate: 0.7, rollRate: 1.2, maxG: 3.4 },
    hp: 190,
    shield: 70,
    radius: 12,
    score: 520,
    accent: 0xffc46b,
    emissive: 0xffa23d,
    body: 0x3a3324,
  },
  boss: {
    id: "boss",
    name: "SOVEREIGN",
    role: "Energy command carrier",
    flight: { ...enemyBase, thrust: 20, afterburner: 30, pitchRate: 0.42, rollRate: 0.7, maxG: 2.2, liftCoef: 0.0012 },
    hp: 1500,
    shield: 900,
    radius: 30,
    score: 3000,
    accent: 0xff4d7a,
    emissive: 0xff2f6a,
    body: 0x2a1220,
  },
};

export const PLAYER_LOADOUTS = {
  standard: {
    id: "standard",
    name: "Standard",
    desc: "Balanced seeker load. Four medium-range missiles.",
    missiles: 4,
    lockTime: 1.35,
    missileDamage: 90,
    flareCount: 6,
  },
  swarm: {
    id: "swarm",
    name: "Swarm Rack",
    desc: "Six short-range missiles. Faster lock, weaker warheads.",
    missiles: 6,
    lockTime: 0.95,
    missileDamage: 64,
    flareCount: 6,
  },
  heavy: {
    id: "heavy",
    name: "Hammer Pair",
    desc: "Two heavy missiles. Slow lock, brutal damage.",
    missiles: 2,
    lockTime: 2.0,
    missileDamage: 175,
    flareCount: 8,
  },
} as const;

export type LoadoutId = keyof typeof PLAYER_LOADOUTS;

export const UPGRADES = {
  "twin-feed": {
    id: "twin-feed",
    name: "Twin Feed",
    desc: "Cannon fire rate +28%, damage per round -14%.",
  },
  "long-burn": {
    id: "long-burn",
    name: "Long Burn",
    desc: "Afterburner thrust +14%, heat build +18%.",
  },
  "aegis-weave": {
    id: "aegis-weave",
    name: "Aegis Weave",
    desc: "Shield capacity +35%, top speed -4%.",
  },
  "seeker-array": {
    id: "seeker-array",
    name: "Seeker Array",
    desc: "Lock acquisition +30%, missile turn rate -8%.",
  },
} as const;

export type UpgradeId = keyof typeof UPGRADES;

export const DIFFICULTY = {
  cadet: {
    id: "cadet",
    label: "Cadet",
    enemyHp: 0.8,
    enemyDamage: 0.62,
    playerDamage: 1.25,
    assists: 1,
    scoreMul: 0.8,
  },
  pilot: {
    id: "pilot",
    label: "Pilot",
    enemyHp: 1,
    enemyDamage: 1,
    playerDamage: 1,
    assists: 0.6,
    scoreMul: 1,
  },
  ace: {
    id: "ace",
    label: "Ace",
    enemyHp: 1.25,
    enemyDamage: 1.45,
    playerDamage: 0.9,
    assists: 0.25,
    scoreMul: 1.4,
  },
} as const;

export type DifficultyId = keyof typeof DIFFICULTY;

export function enemyDef(kind: EnemyKind): AircraftDef {
  return ENEMY_DEFS[kind];
}
