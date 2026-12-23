"use client";

import React from "react";
import {
  DIFFICULTY,
  PLAYER_LOADOUTS,
  UPGRADES,
  type DifficultyId,
} from "@/game/data/aircraft";
import { MISSIONS, getMission } from "@/game/mission/missions";
import { UNLOCK_TABLE } from "@/game/state/profile";
import { useApp } from "@/state/store";
import TopBar from "./TopBar";

const DIFF_ORDER: DifficultyId[] = ["cadet", "pilot", "ace"];
const DIFF_HINT: Record<DifficultyId, string> = {
  cadet: "Enemy hull 80% · enemy damage 62% · full assist · 0.8× score",
  pilot: "Baseline threat · standard assist · 1.0× score",
  ace: "Enemy hull 125% · enemy damage 145% · minimal assist · 1.4× score",
};

const WEATHER_LABEL: Record<string, string> = {
  clear: "Clear dawn over the cloud deck",
  storm: "Cumulonimbus cell — lightning hazard",
  ion: "Ion storm — charged lightning and violet haze",
  eclipse: "Eclipse front — crimson horizon and heavy strikes",
};

function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export default function BriefScreen() {
  const profile = useApp((s) => s.profile);
  const missionId = useApp((s) => s.missionId);
  const launch = useApp((s) => s.launch);
  const go = useApp((s) => s.go);
  const setDifficulty = useApp((s) => s.setDifficulty);

  const m = getMission(missionId);
  const settings = profile.settings;
  const diff = DIFFICULTY[settings.difficulty];
  const loadout = PLAYER_LOADOUTS[profile.loadout.missiles];
  const upgrade = profile.loadout.upgrade;
  const unlock = UNLOCK_TABLE[m.id];
  const idx = MISSIONS.findIndex((x) => x.id === m.id);

  return (
    <div className="screen">
      <TopBar
        title={`Briefing · ${m.codename}`}
        sub={`${m.location} · ${m.clock}`}
        backLabel="Campaign"
        onBack={() => go("campaign")}
      >
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => go("hangar")}>
          Hangar
        </button>
      </TopBar>

      <div className="screen--pad">
        <div className="wrap">
          <div className="brief">
            <section>
              <div className="eyebrow eyebrow--amber">
                {m.codename} · Operation {m.number} of {MISSIONS.length}
              </div>
              <h1 className="brief__title">{m.name}</h1>
              <div className="brief__sub">{m.tagline}</div>
              <p className="brief__body">{m.brief}</p>

              <div className="section">
                <div className="section__head">
                  <span className="eyebrow">Flight intel</span>
                </div>
                <ul className="objlist">
                  {m.intel.map((line, i) => (
                    <li key={i}>
                      <span className="tick">i</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="section">
                <div className="section__head">
                  <span className="eyebrow">Objectives</span>
                  <span className="mono tiny dim">
                    {m.objectives.filter((o) => !o.optional).length} required ·{" "}
                    {m.objectives.filter((o) => o.optional).length} optional
                  </span>
                </div>
                <ul className="objlist">
                  {m.objectives.map((o) => (
                    <li key={o.id} data-optional={o.optional ? "true" : "false"}>
                      <span className="tick">{o.optional ? "★" : "◆"}</span>
                      <span>
                        {o.label}
                        {o.optional ? " (optional bonus)" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <div className="hangar__list">
              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Threat picture</div>
                  <span className="mono tiny dim">{m.codename}</span>
                </div>
                <div className="panel-body">
                  <div className="kv">
                    <span>Weather</span>
                    <b>{WEATHER_LABEL[m.weather] ?? m.weather}</b>
                  </div>
                  <div className="kv">
                    <span>Hostiles</span>
                    <b>{m.enemySummary}</b>
                  </div>
                  <div className="kv">
                    <span>Time limit</span>
                    <b>{clockLabel(m.timeLimit)}</b>
                  </div>
                  <div className="kv">
                    <span>Medal thresholds</span>
                    <b>
                      {m.medalScore.bronze} / {m.medalScore.silver} / {m.medalScore.gold}
                    </b>
                  </div>
                  <div className="kv">
                    <span>Your aircraft</span>
                    <b>
                      VX-9 Wraith · {loadout.name}
                      {upgrade !== "none" ? ` · ${UPGRADES[upgrade].name}` : ""}
                    </b>
                  </div>
                  {unlock && (
                    <div className="kv">
                      <span>First clear unlocks</span>
                      <b>{unlock.label}</b>
                    </div>
                  )}
                </div>
              </section>

              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Difficulty</div>
                  <span className="mono tiny dim">×{diff.scoreMul.toFixed(1)} score</span>
                </div>
                <div className="panel-body">
                  <div className="diff" role="group" aria-label="Difficulty">
                    {DIFF_ORDER.map((id) => (
                      <button
                        key={id}
                        type="button"
                        data-active={settings.difficulty === id ? "true" : "false"}
                        aria-pressed={settings.difficulty === id}
                        onClick={() => setDifficulty(id)}
                      >
                        {DIFFICULTY[id].label}
                      </button>
                    ))}
                  </div>
                  <p className="tiny dim" style={{ marginTop: 10, lineHeight: 1.5 }}>
                    {DIFF_HINT[settings.difficulty]}
                  </p>
                </div>
              </section>

              <div className="btn-row">
                <button type="button" className="btn btn--primary btn--block" onClick={launch} autoFocus>
                  Launch sortie
                </button>
              </div>
              <p className="tiny dim" style={{ lineHeight: 1.5 }}>
                {idx === 0
                  ? "First flight? Pull the stick back (S or ↓) to raise the nose, hold the missile button to lock, release to fire."
                  : "Regroup in the hangar if the sortie goes badly — loadout changes apply on launch."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
