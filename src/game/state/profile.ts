import type { MissionResult } from "@/game/core/types";
import type { DifficultyId, LoadoutId, UpgradeId } from "@/game/data/aircraft";
import { MISSIONS } from "@/game/mission/missions";

export const PROFILE_VERSION = 3;
export const PROFILE_KEY = "ionstorm.profile";

export type Quality = "high" | "balanced" | "performance";
export type Handedness = "right" | "left";

export interface Settings {
  difficulty: DifficultyId;
  sensitivity: number;
  deadzone: number;
  buttonScale: number;
  handedness: Handedness;
  assist: boolean;
  gyro: boolean;
  haptics: boolean;
  sound: boolean;
  music: boolean;
  quality: Quality;
  cameraShake: boolean;
  invertPitch: boolean;
}

export interface MissionRecord {
  completed: boolean;
  bestScore: number;
  medal: "none" | "bronze" | "silver" | "gold";
  attempts: number;
  bestTime: number;
  kills: number;
  optional: boolean;
}

export interface Profile {
  version: number;
  callsign: string;
  xp: number;
  credits: number;
  missions: Record<string, MissionRecord>;
  unlocks: string[];
  loadout: { missiles: LoadoutId; upgrade: UpgradeId | "none" };
  settings: Settings;
  totals: {
    kills: number;
    flightTime: number;
    shots: number;
    hits: number;
    wins: number;
  };
}

export const MEDAL_RANK: Record<MissionRecord["medal"], number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
};

export const UNLOCK_TABLE: Record<string, { label: string; items: string[] }> = {
  redline: { label: "Swarm Rack + Twin Feed", items: ["swarm", "twin-feed"] },
  cloudbreak: { label: "Hammer Pair + Long Burn", items: ["heavy", "long-burn"] },
  iondiv: { label: "Aegis Weave", items: ["aegis-weave"] },
  blackzenith: { label: "Seeker Array", items: ["seeker-array"] },
};

export const RANKS: { xp: number; name: string }[] = [
  { xp: 0, name: "Cadet" },
  { xp: 400, name: "Wingman" },
  { xp: 1200, name: "Ace" },
  { xp: 2600, name: "Stormbreaker" },
  { xp: 5200, name: "Legend" },
];

export function defaultSettings(): Settings {
  return {
    difficulty: "pilot",
    sensitivity: 1,
    deadzone: 0.1,
    buttonScale: 1,
    handedness: "right",
    assist: true,
    gyro: false,
    haptics: true,
    sound: true,
    music: true,
    quality: "balanced",
    cameraShake: true,
    invertPitch: false,
  };
}

export function emptyRecord(): MissionRecord {
  return {
    completed: false,
    bestScore: 0,
    medal: "none",
    attempts: 0,
    bestTime: 0,
    kills: 0,
    optional: false,
  };
}

export function defaultProfile(): Profile {
  const missions: Record<string, MissionRecord> = {};
  for (const m of MISSIONS) missions[m.id] = emptyRecord();
  return {
    version: PROFILE_VERSION,
    callsign: "WRAITH-1",
    xp: 0,
    credits: 0,
    missions,
    unlocks: ["standard"],
    loadout: { missiles: "standard", upgrade: "none" },
    settings: defaultSettings(),
    totals: { kills: 0, flightTime: 0, shots: 0, hits: 0, wins: 0 },
  };
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function sanitizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  const s = obj(raw);
  return {
    difficulty: oneOf(s.difficulty, ["cadet", "pilot", "ace"], d.difficulty),
    sensitivity: num(s.sensitivity, d.sensitivity, 0.4, 2.2),
    deadzone: num(s.deadzone, d.deadzone, 0, 0.4),
    buttonScale: num(s.buttonScale, d.buttonScale, 0.8, 1.25),
    handedness: oneOf(s.handedness, ["right", "left"], d.handedness),
    assist: bool(s.assist, d.assist),
    gyro: bool(s.gyro, d.gyro),
    haptics: bool(s.haptics, d.haptics),
    sound: bool(s.sound, d.sound),
    music: bool(s.music, d.music),
    quality: oneOf(s.quality, ["high", "balanced", "performance"], d.quality),
    cameraShake: bool(s.cameraShake, d.cameraShake),
    invertPitch: bool(s.invertPitch, d.invertPitch),
  };
}

function sanitizeRecord(raw: unknown): MissionRecord {
  const s = obj(raw);
  const e = emptyRecord();
  return {
    completed: bool(s.completed, e.completed),
    bestScore: Math.round(num(s.bestScore, 0, 0, 10_000_000)),
    medal: oneOf(s.medal, ["none", "bronze", "silver", "gold"], "none"),
    attempts: Math.round(num(s.attempts, 0, 0, 1_000_000)),
    bestTime: num(s.bestTime, 0, 0, 100_000),
    kills: Math.round(num(s.kills, 0, 0, 1_000_000)),
    optional: bool(s.optional, false),
  };
}

/**
 * Migrates any stored payload (including unknown/corrupt shapes) to the
 * current profile schema. Never throws and never drops earned progression.
 */
export function migrateProfile(raw: unknown): Profile {
  const base = defaultProfile();
  const src = obj(raw);
  const version = typeof src.version === "number" ? src.version : 0;
  if (version > PROFILE_VERSION) {
    // Written by a newer build: keep what we understand, don't clobber data.
    return sanitizeProfile(src, base);
  }

  // v1 stored a flat settings bag and no totals; v2 added unlocks and totals.
  let working: Record<string, unknown> = { ...src };
  if (version < 2) {
    working = {
      ...working,
      unlocks: Array.isArray(working.unlocks) ? working.unlocks : ["standard"],
      totals: working.totals ?? {},
    };
  }
  if (version < 3) {
    working = {
      ...working,
      settings: { ...obj(working.settings), ...(working.settingsV1 ? obj(working.settingsV1) : {}) },
      loadout: working.loadout ?? {},
    };
  }
  return sanitizeProfile(working, base);
}

function sanitizeProfile(src: Record<string, unknown>, base: Profile): Profile {
  const missionsSrc = obj(src.missions);
  const missions: Record<string, MissionRecord> = {};
  for (const m of MISSIONS) {
    missions[m.id] = sanitizeRecord(missionsSrc[m.id]);
  }

  const knownUnlocks = new Set([
    "standard",
    "swarm",
    "heavy",
    "twin-feed",
    "long-burn",
    "aegis-weave",
    "seeker-array",
  ]);
  const rawUnlocks = Array.isArray(src.unlocks) ? src.unlocks.filter((u): u is string => typeof u === "string") : [];
  const unlocks = Array.from(new Set(["standard", ...rawUnlocks.filter((u) => knownUnlocks.has(u))]));
  // Re-derive unlocks from completed missions so progression can never be lost.
  for (const m of MISSIONS) {
    if (missions[m.id]?.completed) {
      for (const item of UNLOCK_TABLE[m.id]?.items ?? []) unlocks.push(item);
    }
  }

  const loadoutSrc = obj(src.loadout);
  const loadout = {
    missiles: oneOf<LoadoutId>(loadoutSrc.missiles, ["standard", "swarm", "heavy"], "standard"),
    upgrade: oneOf<UpgradeId | "none">(
      loadoutSrc.upgrade,
      ["none", "twin-feed", "long-burn", "aegis-weave", "seeker-array"],
      "none",
    ),
  };
  if (!unlocks.includes(loadout.missiles)) loadout.missiles = "standard";
  if (loadout.upgrade !== "none" && !unlocks.includes(loadout.upgrade)) loadout.upgrade = "none";

  const totalsSrc = obj(src.totals);
  const callsign =
    typeof src.callsign === "string" && /^[A-Z0-9 _-]{2,14}$/i.test(src.callsign)
      ? src.callsign.slice(0, 14).toUpperCase()
      : base.callsign;

  return {
    version: PROFILE_VERSION,
    callsign,
    xp: Math.round(num(src.xp, 0, 0, 100_000_000)),
    credits: Math.round(num(src.credits, 0, 0, 100_000_000)),
    missions,
    unlocks: Array.from(new Set(unlocks)),
    loadout,
    settings: sanitizeSettings(src.settings),
    totals: {
      kills: Math.round(num(totalsSrc.kills, 0, 0, 100_000_000)),
      flightTime: num(totalsSrc.flightTime, 0, 0, 1_000_000_000),
      shots: Math.round(num(totalsSrc.shots, 0, 0, 1_000_000_000)),
      hits: Math.round(num(totalsSrc.hits, 0, 0, 1_000_000_000)),
      wins: Math.round(num(totalsSrc.wins, 0, 0, 1_000_000)),
    },
  };
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadProfile(storage: Storage | null = storageOrNull()): Profile {
  if (!storage) return defaultProfile();
  try {
    const raw = storage.getItem(PROFILE_KEY);
    if (!raw) return defaultProfile();
    const parsed: unknown = JSON.parse(raw);
    const migrated = migrateProfile(parsed);
    // Persist the migrated shape so later loads are cheap.
    if (obj(parsed).version !== PROFILE_VERSION) {
      try {
        storage.setItem(PROFILE_KEY, JSON.stringify(migrated));
      } catch {
        /* storage full or blocked: keep in-memory */
      }
    }
    return migrated;
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: Profile, storage: Storage | null = storageOrNull()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROFILE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function resetProfile(storage: Storage | null = storageOrNull()): Profile {
  const fresh = defaultProfile();
  saveProfile(fresh, storage);
  return fresh;
}

export function isMissionUnlocked(profile: Profile, index: number): boolean {
  if (index <= 0) return true;
  const prev = MISSIONS[index - 1];
  return !!prev && !!profile.missions[prev.id]?.completed;
}

export function rankFor(xp: number): { name: string; index: number; next: number | null } {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].xp) index = i;
  }
  const next = index + 1 < RANKS.length ? RANKS[index + 1].xp : null;
  return { name: RANKS[index].name, index, next };
}

export interface RecordOutcome {
  profile: Profile;
  newUnlocks: string[];
  firstClear: boolean;
}

/** Pure: applies a mission result to the profile and returns the new one. */
export function recordMissionResult(
  profile: Profile,
  missionId: string,
  result: MissionResult,
  difficultyBonus: number,
): RecordOutcome {
  const next: Profile = JSON.parse(JSON.stringify(profile));
  const mission = MISSIONS.find((m) => m.id === missionId);
  if (!mission) return { profile: next, newUnlocks: [], firstClear: false };

  const rec = next.missions[missionId] ?? emptyRecord();
  const prevMedal = MEDAL_RANK[rec.medal];
  const firstClear = result.won && !rec.completed;
  rec.attempts += 1;
  rec.kills += result.kills;
  next.totals.kills += result.kills;
  next.totals.shots += result.shotsFired;
  next.totals.hits += result.shotsHit;
  next.totals.flightTime += result.timeSeconds;

  if (result.won) {
    rec.completed = true;
    if (result.score > rec.bestScore) rec.bestScore = result.score;
    if (rec.bestTime === 0 || result.timeSeconds < rec.bestTime) rec.bestTime = result.timeSeconds;
    if (MEDAL_RANK[result.medal] > prevMedal) rec.medal = result.medal;
    if (result.optionalComplete) rec.optional = true;
    rec.kills = Math.max(rec.kills, result.kills);
    next.totals.wins += 1;
    next.xp += Math.round((120 + result.score / 40) * difficultyBonus);
    next.credits += Math.round((result.score / 10) * difficultyBonus);
  }

  const newUnlocks: string[] = [];
  if (rec.completed) {
    for (const item of UNLOCK_TABLE[missionId]?.items ?? []) {
      if (!next.unlocks.includes(item)) {
        next.unlocks.push(item);
        newUnlocks.push(item);
      }
    }
  }
  next.missions[missionId] = rec;
  return { profile: next, newUnlocks, firstClear };
}

export function setSettings(profile: Profile, patch: Partial<Settings>): Profile {
  return { ...profile, settings: sanitizeSettings({ ...profile.settings, ...patch }) };
}

export function setLoadout(
  profile: Profile,
  patch: Partial<Profile["loadout"]>,
): Profile {
  const merged = { ...profile.loadout, ...patch };
  const allowedMissiles = ["standard", "swarm", "heavy"].filter((m) => profile.unlocks.includes(m));
  const allowedUpgrades = ["none", ...profile.unlocks.filter((u) => u !== "standard")];
  return {
    ...profile,
    loadout: {
      missiles: allowedMissiles.includes(merged.missiles) ? merged.missiles : "standard",
      upgrade: allowedUpgrades.includes(merged.upgrade)
        ? (merged.upgrade as UpgradeId | "none")
        : "none",
    },
  };
}
