import { describe, expect, it } from "vitest";
import {
  PROFILE_KEY,
  PROFILE_VERSION,
  defaultProfile,
  isMissionUnlocked,
  loadProfile,
  migrateProfile,
  rankFor,
  recordMissionResult,
  saveProfile,
  setLoadout,
  setSettings,
} from "./profile";
import type { MissionResult } from "@/game/core/types";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

function result(over: Partial<MissionResult> = {}): MissionResult {
  return {
    missionId: "redline",
    won: true,
    score: 2000,
    kills: 7,
    shotsFired: 300,
    shotsHit: 120,
    timeSeconds: 240,
    medal: "silver",
    optionalComplete: false,
    breakdown: { kills: 900, accuracy: 360, timeBonus: 700, objectiveBonus: 40, total: 2000 },
    ...over,
  };
}

describe("profile persistence", () => {
  it("builds a complete default profile", () => {
    const p = defaultProfile();
    expect(p.version).toBe(PROFILE_VERSION);
    expect(Object.keys(p.missions)).toEqual(["redline", "cloudbreak", "iondiv", "blackzenith"]);
    expect(p.unlocks).toEqual(["standard"]);
    expect(p.settings.assist).toBe(true);
    expect(p.settings.deadzone).toBeLessThan(0.3);
  });

  it("migrates a v1 payload to the current version without dropping progress", () => {
    const v1 = {
      version: 1,
      callsign: "ace-7",
      xp: 900,
      missions: { redline: { completed: true, bestScore: 2100, medal: "gold", attempts: 4 } },
      settingsV1: { sensitivity: 1.4, assist: false },
    };
    const p = migrateProfile(v1);
    expect(p.version).toBe(PROFILE_VERSION);
    expect(p.callsign).toBe("ACE-7");
    expect(p.xp).toBe(900);
    expect(p.missions.redline.completed).toBe(true);
    expect(p.missions.redline.bestScore).toBe(2100);
    expect(p.missions.redline.medal).toBe("gold");
    expect(p.settings.sensitivity).toBe(1.4);
    expect(p.settings.assist).toBe(false);
    expect(p.unlocks).toContain("swarm");
    expect(p.unlocks).toContain("twin-feed");
  });

  it("migrates a v2 payload and derives unlocks from completed missions", () => {
    const v2 = {
      version: 2,
      missions: { cloudbreak: { completed: true, bestScore: 2500, medal: "gold" } },
      unlocks: [],
      settings: { difficulty: "ace", quality: "high" },
    };
    const p = migrateProfile(v2);
    expect(p.version).toBe(PROFILE_VERSION);
    expect(p.unlocks).toEqual(expect.arrayContaining(["standard", "heavy", "long-burn"]));
    expect(p.settings.difficulty).toBe("ace");
    expect(p.settings.quality).toBe("high");
  });

  it("survives garbage payloads by clamping and falling back", () => {
    const p = migrateProfile({
      version: 3,
      callsign: "<script>",
      xp: -500,
      credits: Number.NaN,
      missions: { redline: "broken", unknown: { completed: true } },
      unlocks: ["standard", 42, "hacked-item"],
      loadout: { missiles: "nuke", upgrade: "twin-feed" },
      settings: { sensitivity: 99, deadzone: -3, difficulty: "nightmare", quality: "potato", assist: "yes" },
      totals: "nope",
    });
    expect(p.callsign).toBe("WRAITH-1");
    expect(p.xp).toBe(0);
    expect(p.credits).toBe(0);
    expect(p.missions.redline.completed).toBe(false);
    expect(p.missions.unknown).toBeUndefined();
    expect(p.unlocks).not.toContain("hacked-item");
    expect(p.loadout.missiles).toBe("standard");
    expect(p.loadout.upgrade).toBe("none"); // locked upgrade is stripped
    expect(p.settings.sensitivity).toBe(2.2);
    expect(p.settings.deadzone).toBe(0);
    expect(p.settings.difficulty).toBe("pilot");
    expect(p.settings.quality).toBe("balanced");
    expect(p.settings.assist).toBe(true);
    expect(p.totals.kills).toBe(0);
    expect(migrateProfile(null).version).toBe(PROFILE_VERSION);
    expect(migrateProfile("nonsense").version).toBe(PROFILE_VERSION);
    expect(migrateProfile([1, 2, 3]).version).toBe(PROFILE_VERSION);
  });

  it("round-trips through storage and rewrites migrated data", () => {
    const storage = new MemoryStorage();
    expect(loadProfile(storage as unknown as Storage).version).toBe(PROFILE_VERSION);

    let p = loadProfile(storage as unknown as Storage);
    p = recordMissionResult(p, "redline", result({ optionalComplete: true, score: 2400, medal: "gold" }), 1).profile;
    p = setSettings(p, { sensitivity: 1.6, difficulty: "ace" });
    p = setLoadout(p, { missiles: "swarm", upgrade: "twin-feed" });
    expect(saveProfile(p, storage as unknown as Storage)).toBe(true);

    const loaded = loadProfile(storage as unknown as Storage);
    expect(loaded.xp).toBe(180);
    expect(loaded.settings.sensitivity).toBe(1.6);
    expect(loaded.settings.difficulty).toBe("ace");
    expect(loaded.loadout).toEqual({ missiles: "swarm", upgrade: "twin-feed" });
    expect(loaded.missions.redline.optional).toBe(true);

    storage.setItem(PROFILE_KEY, JSON.stringify({ version: 1, xp: 50 }));
    const migrated = loadProfile(storage as unknown as Storage);
    expect(migrated.version).toBe(PROFILE_VERSION);
    expect(JSON.parse(storage.getItem(PROFILE_KEY)!).version).toBe(PROFILE_VERSION);
    expect(migrated.xp).toBe(50);
  });

  it("unlocks gear on first clear and never regresses records", () => {
    const base = defaultProfile();
    const first = recordMissionResult(base, "redline", result({ score: 1800, medal: "silver" }), 1);
    expect(first.firstClear).toBe(true);
    expect(first.newUnlocks).toEqual(expect.arrayContaining(["swarm", "twin-feed"]));
    expect(first.profile.missions.redline.completed).toBe(true);
    expect(isMissionUnlocked(first.profile, 1)).toBe(true);
    expect(isMissionUnlocked(base, 1)).toBe(false);
    expect(isMissionUnlocked(base, 0)).toBe(true);

    const worse = recordMissionResult(first.profile, "redline", result({ score: 900, medal: "bronze", optionalComplete: true }), 1);
    expect(worse.firstClear).toBe(false);
    expect(worse.profile.missions.redline.bestScore).toBe(1800);
    expect(worse.profile.missions.redline.medal).toBe("silver");
    expect(worse.profile.missions.redline.attempts).toBe(2);
    expect(worse.newUnlocks).toEqual([]);

    const loss = recordMissionResult(first.profile, "cloudbreak", result({ missionId: "cloudbreak", won: false, medal: "none" }), 1);
    expect(loss.profile.missions.cloudbreak.completed).toBe(false);
    expect(loss.profile.missions.cloudbreak.attempts).toBe(1);
    expect(loss.profile.totals.wins).toBe(1);
    expect(loss.profile.xp).toBe(first.profile.xp);
  });

  it("keeps locked loadout choices out", () => {
    const p = defaultProfile();
    const patched = setLoadout(p, { missiles: "heavy", upgrade: "seeker-array" });
    expect(patched.loadout).toEqual({ missiles: "standard", upgrade: "none" });
  });

  it("computes pilot rank from xp", () => {
    expect(rankFor(0).name).toBe("Cadet");
    expect(rankFor(1300).name).toBe("Ace");
    expect(rankFor(99999).name).toBe("Legend");
    expect(rankFor(99999).next).toBeNull();
  });
});
