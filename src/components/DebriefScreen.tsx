"use client";

import React from "react";
import { DIFFICULTY } from "@/game/data/aircraft";
import { MISSIONS, getMission } from "@/game/mission/missions";
import { RANKS, UNLOCK_TABLE, isMissionUnlocked, rankFor } from "@/game/state/profile";
import { itemLabel, useApp } from "@/state/store";

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export default function DebriefScreen() {
  const debrief = useApp((s) => s.debrief);
  const profile = useApp((s) => s.profile);
  const missionId = useApp((s) => s.missionId);
  const retry = useApp((s) => s.retry);
  const quitToCampaign = useApp((s) => s.quitToCampaign);
  const nextMission = useApp((s) => s.nextMission);
  const go = useApp((s) => s.go);

  if (!debrief) {
    return (
      <div className="screen screen--pad">
        <div className="wrap">
          <div className="panel panel--cut overlay__card">
            <div className="eyebrow">Debrief</div>
            <h1 className="overlay__title">No telemetry</h1>
            <p className="brief__body">Fly an operation to file a debrief.</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" onClick={() => go("campaign")}>
                Campaign
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const m = getMission(debrief.missionId);
  const r = debrief.result;
  const won = debrief.won;
  const accuracy = r.shotsFired > 0 ? r.shotsHit / r.shotsFired : 0;
  const idx = MISSIONS.findIndex((x) => x.id === m.id);
  const hasNext = idx + 1 < MISSIONS.length && isMissionUnlocked(profile, idx + 1);
  const nextM = hasNext ? MISSIONS[idx + 1] : null;
  const rank = rankFor(profile.xp);
  const nextXp = rank.next;
  const curXp = RANKS[rank.index].xp;
  const rankFrac = nextXp ? (profile.xp - curXp) / Math.max(1, nextXp - curXp) : 1;
  const unlock = UNLOCK_TABLE[m.id];

  return (
    <div className="screen">
      <header className="topbar">
        <div className="topbar__left">
          <div>
            <div className="topbar__title">Debrief · {m.codename}</div>
            <div className="topbar__sub">
              {m.name} · {DIFFICULTY[profile.settings.difficulty].label} difficulty · {m.location}
            </div>
          </div>
        </div>
        <div className="btn-row">
          <span className="mono tiny dim">RANK {rank.name.toUpperCase()}</span>
        </div>
      </header>

      <div className="screen--pad">
        <div className="wrap">
          <div className="debrief">
            <section className="panel panel--cut">
              <div className="panel-body">
                <div className="eyebrow eyebrow--amber">
                  {m.codename} · {m.name}
                </div>
                <h1 className="debrief__verdict" data-win={won ? "true" : "false"}>
                  {won ? "Mission Complete" : "Sortie Failed"}
                </h1>
                {!won && debrief.reason && (
                  <p className="brief__body">
                    {debrief.reason} The Veyra Expanse keeps its secrets for now — re-arm and go again.
                  </p>
                )}
                {won && (
                  <p className="brief__body">
                    {debrief.firstClear
                      ? "First clear logged. Veyra Command confirms the corridor is open."
                      : "Sortie logged. Veyra Command confirms the objective is held."}
                  </p>
                )}

                <div style={{ marginTop: 18 }}>
                  {won && r.medal !== "none" ? (
                    <span className="medal">◆ {r.medal} medal earned</span>
                  ) : won ? (
                    <span className="medal" style={{ borderColor: "var(--line)", color: "var(--ink-2)", background: "rgba(8,16,28,0.5)" }}>
                      No medal · bronze at {m.medalScore.bronze}
                    </span>
                  ) : (
                    <span className="medal" style={{ borderColor: "rgba(255,79,109,0.4)", color: "#ffd0d7", background: "rgba(80,18,30,0.4)" }}>
                      No score filed
                    </span>
                  )}
                </div>

                <div className="btn-row" style={{ marginTop: 20 }}>
                  <button type="button" className="btn btn--primary" onClick={retry}>
                    {won ? "Re-fly sortie" : "Retry sortie"}
                  </button>
                  {nextM && (
                    <button type="button" className="btn" onClick={nextMission}>
                      Next: {nextM.name}
                    </button>
                  )}
                  <button type="button" className="btn btn--ghost" onClick={quitToCampaign}>
                    Campaign
                  </button>
                </div>
              </div>
            </section>

            <div className="hangar__list">
              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Score breakdown</div>
                  <span className="mono tiny dim">TOTAL {r.score.toLocaleString("en-US")}</span>
                </div>
                <div className="panel-body">
                  <div className="scoregrid">
                    <div className="score">
                      <span>Kills</span>
                      <b>{r.breakdown.kills.toLocaleString("en-US")}</b>
                    </div>
                    <div className="score">
                      <span>Accuracy bonus</span>
                      <b>{r.breakdown.accuracy.toLocaleString("en-US")}</b>
                    </div>
                    <div className="score">
                      <span>Time bonus</span>
                      <b>{r.breakdown.timeBonus.toLocaleString("en-US")}</b>
                    </div>
                    <div className="score">
                      <span>Objectives bonus</span>
                      <b>{r.breakdown.objectiveBonus.toLocaleString("en-US")}</b>
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="kv">
                      <span>Hostiles destroyed</span>
                      <b>{r.kills}</b>
                    </div>
                    <div className="kv">
                      <span>Cannon &amp; weapon accuracy</span>
                      <b>
                        {Math.round(accuracy * 100)}% ({r.shotsHit}/{r.shotsFired})
                      </b>
                    </div>
                    <div className="kv">
                      <span>Sortie time</span>
                      <b>{clock(r.timeSeconds)}</b>
                    </div>
                    <div className="kv">
                      <span>Optional objectives</span>
                      <b>{r.optionalComplete ? "Complete" : "Missed"}</b>
                    </div>
                    <div className="kv">
                      <span>Medal thresholds</span>
                      <b>
                        B {m.medalScore.bronze} · S {m.medalScore.silver} · G {m.medalScore.gold}
                      </b>
                    </div>
                  </div>
                </div>
              </section>

              {(debrief.newUnlocks.length > 0 || (unlock && won)) && (
                <section className="panel panel--cut">
                  <div className="panel-head">
                    <div className="eyebrow eyebrow--amber">Unlocks</div>
                    <span className="mono tiny dim">{unlock?.label ?? "New hardware"}</span>
                  </div>
                  <div className="panel-body">
                    {debrief.newUnlocks.length > 0 ? (
                      <ul className="objlist">
                        {debrief.newUnlocks.map((id) => (
                          <li key={id}>
                            <span className="tick">+</span>
                            <span>
                              <b>{itemLabel(id)}</b> added to the hangar.
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="tiny dim">Already unlocked — fitted and ready in the hangar.</p>
                    )}
                    {debrief.newUnlocks.length > 0 && (
                      <div className="btn-row" style={{ marginTop: 14 }}>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => go("hangar")}>
                          Open hangar
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}

              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Pilot record</div>
                  <span className="mono tiny dim">{rank.name.toUpperCase()}</span>
                </div>
                <div className="panel-body">
                  <div className="scoregrid">
                    <div className="score">
                      <span>XP gained</span>
                      <b>+{debrief.xpGained.toLocaleString("en-US")}</b>
                    </div>
                    <div className="score">
                      <span>Credits gained</span>
                      <b>+{debrief.creditsGained.toLocaleString("en-US")}</b>
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="stat">
                      <div className="stat__label">
                        {nextXp ? `Rank progress · ${nextXp - profile.xp} XP to ${RANKS[rank.index + 1].name}` : "Maximum rank achieved"}
                      </div>
                      <div className="stat__value">
                        <span>{rank.name}</span>
                        <span className="mono tiny dim">{profile.xp.toLocaleString("en-US")} XP</span>
                      </div>
                      <div className="stat__bar">
                        <i style={{ width: `${Math.round(Math.max(0, Math.min(1, rankFrac)) * 100)}%` }} />
                      </div>
                    </div>
                  </div>
                  {debrief.rankUp && (
                    <p className="tiny" style={{ marginTop: 10, color: "var(--green)" }}>
                      Promotion confirmed — welcome to {rank.name}.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
