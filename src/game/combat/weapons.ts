export interface CannonSpec {
  damage: number;
  speed: number;
  interval: number;
  heatPerShot: number;
  coolRate: number;
  maxHeat: number;
  overheatRecover: number;
  life: number;
  radius: number;
  spread: number;
}

export const CANNON: CannonSpec = {
  damage: 7,
  speed: 880,
  interval: 0.085,
  heatPerShot: 0.052,
  coolRate: 0.24,
  maxHeat: 1,
  overheatRecover: 0.35,
  life: 1.5,
  radius: 0.9,
  spread: 0.0032,
};

export const ION = {
  damage: 44,
  shieldMul: 2.6,
  speed: 560,
  radius: 3.4,
  life: 2.6,
  chargeTime: 1.15,
  cooldown: 3.2,
  splash: 22,
  splashRadius: 46,
  spread: 0,
} as const;

export const MISSILE = {
  startSpeed: 80,
  maxSpeed: 640,
  accel: 150,
  turnRate: 1.55,
  life: 9,
  lockRange: 2800,
  lockConeCos: Math.cos(0.62),
  loseCone: 1.1,
  damage: 90,
  radius: 1.5,
  proximity: 9,
  splash: 28,
  splashRadius: 46,
  boostTime: 0.28,
} as const;

export const FLARE = {
  count: 6,
  life: 2.6,
  decoyRange: 560,
  decoyConeCos: 0.35,
  decoyRatePerSec: 2.4,
  cooldown: 5.5,
  speed: 95,
  burnInterval: 0.14,
} as const;

export const SHIELD_BURST = {
  duration: 2.2,
  cooldown: 13,
  absorb: 0.82,
} as const;

export const PLAYER_WEAPONS = {
  burstInterval: 0.05,
  ionBurstOnRelease: true,
  missileReloadSeconds: 0,
} as const;

export const ENEMY_WEAPONS = {
  scout: { damage: 3, interval: 0.34, speed: 460, spread: 0.03, life: 2.2, radius: 0.8 },
  interceptor: { damage: 4, interval: 0.16, speed: 500, spread: 0.024, life: 2.0, radius: 0.8 },
  lance: { damage: 13, interval: 1.9, speed: 340, spread: 0.004, life: 4.2, radius: 2.1 },
  shield: { damage: 5, interval: 0.2, speed: 520, spread: 0.02, life: 2.0, radius: 0.9 },
  phantom: { damage: 5, interval: 0.18, speed: 540, spread: 0.022, life: 2.0, radius: 0.9 },
  guardian: { damage: 6, interval: 0.26, speed: 430, spread: 0.03, life: 2.6, radius: 1.1 },
  boss: { damage: 8, interval: 0.2, speed: 430, spread: 0.04, life: 3.2, radius: 1.6 },
} as const;

export const ENEMY_MISSILE = {
  damage: 20,
  turnRate: 1.05,
  maxSpeed: 430,
  accel: 95,
  startSpeed: 60,
  life: 7,
  proximity: 8,
  radius: 1.3,
} as const;

export const HAZARD = {
  lightningDamage: 9,
  lightningInterval: 7.5,
  lightningRadius: 130,
} as const;
