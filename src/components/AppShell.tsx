"use client";

import React, { useEffect } from "react";

import { useApp } from "@/state/store";
import BriefScreen from "./BriefScreen";
import CampaignScreen from "./CampaignScreen";
import DebriefScreen from "./DebriefScreen";
import GameView from "./GameView";
import HangarScreen from "./HangarScreen";
import PwaRegister from "./PwaRegister";
import SettingsPanel from "./SettingsPanel";
import TitleScreen from "./TitleScreen";

function SettingsOverlay() {
  const setOverlay = useApp((s) => s.setOverlay);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOverlay("none");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOverlay]);

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      data-testid="settings-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOverlay("none");
      }}
    >
      <div className="panel panel--cut overlay__card">
        <div className="eyebrow eyebrow--amber">Flight config</div>
        <h2 className="overlay__title">Settings</h2>
        <SettingsPanel />
        <div className="btn-row" style={{ marginTop: 18 }}>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setOverlay("none")}
            autoFocus
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Client shell: boots the persisted profile, routes between the campaign
 * screens and mounts the live WebGL sortie only while `screen === "game"`.
 */
export default function AppShell() {
  const boot = useApp((s) => s.boot);
  const ready = useApp((s) => s.ready);
  const screen = useApp((s) => s.screen);
  const overlay = useApp((s) => s.overlay);
  const gameNonce = useApp((s) => s.gameNonce);

  useEffect(() => {
    boot();
  }, [boot]);

  if (!ready) {
    return (
      <div className="loading" data-testid="boot-loading">
        <div className="loading__ring" />
        <div className="loading__text">Loading flight systems</div>
      </div>
    );
  }

  return (
    <div className="app" data-screen={screen}>
      {screen === "title" && <TitleScreen />}
      {screen === "campaign" && <CampaignScreen />}
      {screen === "hangar" && <HangarScreen />}
      {screen === "brief" && <BriefScreen />}
      {screen === "game" && <GameView key={gameNonce} />}
      {screen === "debrief" && <DebriefScreen />}
      {overlay === "settings" && screen !== "game" && <SettingsOverlay />}
      <PwaRegister />
    </div>
  );
}
