"use client";

import React from "react";
import { MISSIONS } from "@/game/mission/missions";
import { emptyRecord, isMissionUnlocked } from "@/game/state/profile";
import { useApp } from "@/state/store";
import TopBar from "./TopBar";

const WEATHER_LABEL: Record<string, string> = {
  clear: "Clear dawn",
  storm: "Cumulonimbus",
  ion: "Ion storm",
  eclipse: "Eclipse front",
};

export default function CampaignScreen() {
  const profile = useApp((s) => s.profile);
  const go = useApp((s) => s.go);
  const openBrief = useApp((s) => s.openBrief);
  const setOverlay = useApp((s) => s.setOverlay);

  const cleared = MISSIONS.filter((m) => profile.missions[m.id]?.completed).length;

  return (
    <div className="screen">
      <TopBar
        title="Campaign"
        sub={`Veyra Expanse · ${cleared}/${MISSIONS.length} operations cleared`}
        backLabel="Menu"
        onBack={() => go("title")}
      >
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => go("hangar")}>
          Hangar
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOverlay("settings")}>
          Settings
        </button>
      </TopBar>

      <div className="screen--pad">
        <div className="wrap">
          <div className="campaign">
            {MISSIONS.map((m, i) => {
              const rec = profile.missions[m.id] ?? emptyRecord();
              const unlocked = isMissionUnlocked(profile, i);
              const prev = MISSIONS[i - 1];
              return (
                <button
                  key={m.id}
                  type="button"
                  className="op"
                  disabled={!unlocked}
                  data-done={rec.completed ? "true" : "false"}
                  onClick={() => openBrief(m.id)}
                >
                  <div className="op__num">{String(m.number).padStart(2, "0")}</div>
                  <div>
                    <div className="op__name">{m.name}</div>
                    <div className="op__desc">
                      {m.tagline} {m.enemySummary}.
                    </div>
                    <div className="op__meta">
                      <span>
                        {m.codename} · <b>{m.location}</b>
                      </span>
                      <span>
                        WEATHER <b>{WEATHER_LABEL[m.weather] ?? m.weather}</b>
                      </span>
                      <span>
                        CLOCK <b>{m.clock}</b>
                      </span>
                      {rec.completed ? (
                        <>
                          <span>
                            BEST <b>{rec.bestScore.toLocaleString("en-US")}</b>
                          </span>
                          <span>
                            MEDAL <b>{rec.medal.toUpperCase()}</b>
                          </span>
                        </>
                      ) : unlocked ? (
                        <span>
                          STATUS <b>READY TO FLY</b>
                        </span>
                      ) : (
                        <span>
                          LOCKED <b>CLEAR {prev ? prev.name.toUpperCase() : "PREVIOUS OP"}</b>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="op__cta">
                    {rec.completed && <span className="op__medal">◆ {rec.medal} · optional {rec.optional ? "done" : "open"}</span>}
                    <span className={`btn btn--sm ${unlocked ? "btn--primary" : "btn--ghost"}`}>
                      {unlocked ? (rec.completed ? "Re-fly" : "Brief") : "Locked"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
