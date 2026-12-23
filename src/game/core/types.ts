import type { Vector3, Quaternion } from "three";

export type Team = "player" | "ally" | "hostile";
export type Difficulty = "cadet" | "pilot" | "ace";
export type CameraMode = "cockpit" | "chase" | "wing" | "tactical";

export type EnemyKind =
  | "scout"
  | "interceptor"
  | "lance"
  | "shield"
  | "phantom"
  | "guardian"
  | "boss";

export type WeaponId = "cannon" | "missile" | "ion";

export interface FlightSpec {
  /** Acceleration at full dry throttle, m/s^2. */
  thrust: number;
  /** Acceleration at full afterburner, m/s^2. */
  afterburner: number;
  /** Quadratic parasite drag coefficient. */
  dragCoef: number;
  /** Lift coefficient scale (already folds in wing area and mass). */
  liftCoef: number;
  /** Structural G limit. */
  maxG: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  stallSpeed: number;
  vne: number;
  sideDamp: number;
  /** Passive pitch stability toward the velocity vector. */
  stability: number;
}

export interface FlightBody {
  pos: Vector3;
  vel: Vector3;
  quat: Quaternion;
  throttle: number;
  afterburner: boolean;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  speed: number;
  altitude: number;
  aoa: number;
  gLoad: number;
  stalled: boolean;
  overspeed: boolean;
  bank: number;
  heading: number;
}

export interface FlightInput {
  pitch: number;
  roll: number;
  yaw: number;
  throttle: number;
  afterburner: boolean;
}

export interface Damageable {
  id: number;
  team: Team;
  pos: Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
}

export interface HitResult {
  target: Damageable;
  damage: number;
  shieldDamage: number;
  killed: boolean;
}

export interface EntitySnapshot {
  id: number;
  pos: [number, number, number];
  vel: [number, number, number];
  quat: [number, number, number, number];
}

export interface ScoreBreakdown {
  kills: number;
  accuracy: number;
  timeBonus: number;
  objectiveBonus: number;
  total: number;
}

export interface MissionResult {
  missionId: string;
  won: boolean;
  score: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  timeSeconds: number;
  medal: "none" | "bronze" | "silver" | "gold";
  optionalComplete: boolean;
  breakdown: ScoreBreakdown;
}

export interface ObjectiveState {
  id: string;
  label: string;
  optional: boolean;
  done: boolean;
  failed: boolean;
  progress: number;
  target: number;
  detail: string;
}
