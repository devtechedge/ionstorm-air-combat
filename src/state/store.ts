"use client";

import { create } from "zustand";
import type { MissionResult } from "@/game/core/types";
import {
  DIFFICULTY,
  PLAYER_LOADOUTS,
  UPGRADES,
  type DifficultyId,
  type LoadoutId,
  type UpgradeId,
} from "@/game/data/aircraft";
import { MISSIONS, getMission } from "@/game/mission/missions";
import {
  UNLOCK_TABLE,
  defaultProfile,
  emptyRecord,
  isMissionUnlocked,
  loadProfile,
  rankFor,
  recordMissionResult,
  resetProfile,
  saveProfile,
  setLoadout,
  setSettings,
  type Profile,
  type Settings,
} from "@/game/state/profile";

export type Screen = "title" | "campaign" | "hangar" | "brief" | "game" | "debrief";
export type MenuOverlay = "none" | "settings";

export interface DebriefData {
  missionId: string;
  result: MissionResult;
  won: boolean;
  reason: string;
  newUnlocks: string[];
  firstClear: boolean;
  xpGained: number;
  creditsGained: number;
  rankUp: boolean;
}

export type LoadoutSelection = { missiles: LoadoutId; upgrade: UpgradeId | "none" };

export interface AppState {
  ready: boolean;
  screen: Screen;
  profile: Profile;
  missionId: string;
  pendingLoadout: LoadoutSelection;
  debrief: DebriefData | null;
  overlay: MenuOverlay;
  gameNonce: number;

  boot: () => void;
  go: (screen: Screen) => void;
  openBrief: (missionId: string) => void;
  launch: () => void;
  finish: (result: MissionResult, won: boolean, reason: string) => void;
  retry: () => void;
  quitToCampaign: () => void;
  nextMission: () => void;
  selectMissile: (id: LoadoutId) => void;
  selectUpgrade: (id: UpgradeId | "none") => void;
  setDifficulty: (d: DifficultyId) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  resetProgress: () => void;
  setOverlay: (o: MenuOverlay) => void;
}

export function itemLabel(id: string): string {
  if (id in PLAYER_LOADOUTS) return PLAYER_LOADOUTS[id as LoadoutId].name;
  if (id in UPGRADES) return UPGRADES[id as UpgradeId].name;
  return id;
}

/** Which mission clears grants this unlock item (null when unknown). */
export function unlockMissionFor(item: string): string | null {
  for (const m of MISSIONS) {
    const row = UNLOCK_TABLE[m.id];
    if (row && row.items.includes(item)) return m.name;
  }
  return null;
}

function firstOpenMission(profile: Profile): string {
  for (let i = 0; i < MISSIONS.length; i++) {
    const m = MISSIONS[i];
    const rec = profile.missions[m.id] ?? emptyRecord();
    if (isMissionUnlocked(profile, i) && !rec.completed) return m.id;
  }
  return MISSIONS[MISSIONS.length - 1].id;
}

export const useApp = create<AppState>((set, get) => {
  const commitProfile = (profile: Profile) => {
    saveProfile(profile);
    set({ profile });
  };

  return {
    ready: false,
    screen: "title",
    profile: defaultProfile(),
    missionId: MISSIONS[0].id,
    pendingLoadout: { missiles: "standard", upgrade: "none" },
    debrief: null,
    overlay: "none",
    gameNonce: 0,

    boot: () => {
      if (get().ready) return;
      const profile = loadProfile();
      set({
        ready: true,
        profile,
        missionId: firstOpenMission(profile),
        pendingLoadout: { missiles: profile.loadout.missiles, upgrade: profile.loadout.upgrade },
      });
    },

    go: (screen) => set({ screen }),

    openBrief: (missionId) => {
      const { profile } = get();
      const idx = MISSIONS.findIndex((m) => m.id === missionId);
      if (idx < 0 || !isMissionUnlocked(profile, idx)) return;
      set({
        missionId,
        screen: "brief",
        pendingLoadout: { missiles: profile.loadout.missiles, upgrade: profile.loadout.upgrade },
        overlay: "none",
      });
    },

    launch: () => {
      const { missionId, profile } = get();
      const idx = MISSIONS.findIndex((m) => m.id === missionId);
      if (idx < 0 || !isMissionUnlocked(profile, idx)) return;
      set((s) => ({ screen: "game", debrief: null, overlay: "none", gameNonce: s.gameNonce + 1 }));
    },

    finish: (result, won, reason) => {
      const s = get();
      if (s.debrief) return;
      const mission = getMission(s.missionId);
      const diff = DIFFICULTY[s.profile.settings.difficulty];
      const before = s.profile;
      const outcome = recordMissionResult(before, mission.id, result, diff.scoreMul);
      const next = outcome.profile;
      saveProfile(next);
      set({
        profile: next,
        screen: "debrief",
        debrief: {
          missionId: mission.id,
          result,
          won,
          reason,
          newUnlocks: outcome.newUnlocks,
          firstClear: outcome.firstClear,
          xpGained: next.xp - before.xp,
          creditsGained: next.credits - before.credits,
          rankUp: rankIndex(next.xp) > rankIndex(before.xp),
        },
      });
    },

    retry: () => {
      set((s) => ({ screen: "game", debrief: null, overlay: "none", gameNonce: s.gameNonce + 1 }));
    },

    quitToCampaign: () => {
      set({ screen: "campaign", debrief: null });
    },

    nextMission: () => {
      const s = get();
      const idx = MISSIONS.findIndex((m) => m.id === s.missionId);
      const next = MISSIONS[idx + 1];
      if (next && isMissionUnlocked(s.profile, idx + 1)) {
        set({
          missionId: next.id,
          screen: "brief",
          debrief: null,
          pendingLoadout: { missiles: s.profile.loadout.missiles, upgrade: s.profile.loadout.upgrade },
        });
      } else {
        set({ screen: "campaign", debrief: null });
      }
    },

    selectMissile: (id) => {
      const { profile } = get();
      if (id !== "standard" && !profile.unlocks.includes(id)) return;
      const next = setLoadout(profile, { missiles: id });
      commitProfile(next);
      set({ pendingLoadout: { missiles: next.loadout.missiles, upgrade: next.loadout.upgrade } });
    },

    selectUpgrade: (id) => {
      const { profile } = get();
      if (id !== "none" && !profile.unlocks.includes(id)) return;
      const next = setLoadout(profile, { upgrade: id });
      commitProfile(next);
      set({ pendingLoadout: { missiles: next.loadout.missiles, upgrade: next.loadout.upgrade } });
    },

    setDifficulty: (d) => {
      if (!(d in DIFFICULTY)) return;
      commitProfile(setSettings(get().profile, { difficulty: d }));
    },

    updateSettings: (patch) => {
      commitProfile(setSettings(get().profile, patch));
    },

    resetProgress: () => {
      const fresh = resetProfile();
      set({
        screen: "title",
        profile: fresh,
        missionId: MISSIONS[0].id,
        pendingLoadout: { missiles: fresh.loadout.missiles, upgrade: fresh.loadout.upgrade },
        debrief: null,
        overlay: "none",
      });
    },

    setOverlay: (overlay) => set({ overlay }),
  };
});

function rankIndex(xp: number): number {
  return rankFor(xp).index;
}
