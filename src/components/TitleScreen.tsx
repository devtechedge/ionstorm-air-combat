"use client";

import React from "react";
import { MISSIONS } from "@/game/mission/missions";
import { rankFor } from "@/game/state/profile";
import { useApp } from "@/state/store";
import ShipSvg from "./ShipSvg";

export default function TitleScreen() {
  const profile = useApp((s) => s.profile);
  const go = useApp((s) => s.go);
  const setOverlay = useApp((s) => s.setOverlay);

  const rank = rankFor(profile.xp);
  const cleared = MISSIONS.filter((m) => profile.missions[m.id]?.completed).length;
  const totalKills = profile.totals.kills;

  return (
    <main className="title">
      <div className="title__sky" aria-hidden="true">
        <div className="title__sun" />
        <div className="title__cloud title__cloud--a" />
        <div className="title__cloud title__cloud--b" />
        <div className="title__cloud title__cloud--c" />
        <div className="title__grid" />
      </div>

      <div className="title__inner">
        <div className="title__left">
          <div className="title__mark">
            <span className="dot" />
            Veyra Defense Directorate · Flight Operations
          </div>
          <h1 className="title__h1">IONSTORM</h1>
          <div className="title__h2">SKYFRONT</div>
          <p className="title__tag">
            Own the storm. Break the formation. Strap into the VX-9 Wraith and
            hold the Veyra Expanse against swarm flights, shielded gunships and
            the SOVEREIGN dreadnought.
          </p>

          <div className="title__actions">
            <button type="button" className="btn btn--primary" onClick={() => go("campaign")}>
              Launch campaign
            </button>
            <button type="button" className="btn" onClick={() => go("hangar")}>
              Hangar
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setOverlay("settings")}>
              Settings
            </button>
          </div>

          <div className="title__meta">
            <div className="title__stat">
              <b>{rank.name}</b>
              <span>Pilot rank</span>
            </div>
            <div className="title__stat">
              <b>{profile.xp.toLocaleString("en-US")}</b>
              <span>XP</span>
            </div>
            <div className="title__stat">
              <b>
                {cleared}/{MISSIONS.length}
              </b>
              <span>Ops cleared</span>
            </div>
            <div className="title__stat">
              <b>{totalKills.toLocaleString("en-US")}</b>
              <span>Confirmed kills</span>
            </div>
          </div>
        </div>

        <div className="title__ship">
          <ShipSvg />
          <div className="title__ship-label">
            <span>VX-9 WRAITH</span>
            <span>VAR-SWEEP INTERCEPTOR</span>
          </div>
        </div>
      </div>

      <footer className="title__foot">
        <span>Procedural WebGL2 · Zero external assets · Installable PWA</span>
        <span>Veyra Expanse / Sector 7 · 4 operations</span>
      </footer>
    </main>
  );
}
