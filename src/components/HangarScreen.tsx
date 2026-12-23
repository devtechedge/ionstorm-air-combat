"use client";

import React from "react";
import {
  PLAYER_LOADOUTS,
  UPGRADES,
  VX9,
  type LoadoutId,
  type UpgradeId,
} from "@/game/data/aircraft";
import { useApp, unlockMissionFor } from "@/state/store";
import ShipSvg from "./ShipSvg";
import TopBar from "./TopBar";

const MISSILE_ORDER: LoadoutId[] = ["standard", "swarm", "heavy"];
const UPGRADE_ORDER: (UpgradeId | "none")[] = [
  "none",
  "twin-feed",
  "long-burn",
  "aegis-weave",
  "seeker-array",
];

const UPGRADE_ICON: Record<string, string> = {
  none: "—",
  "twin-feed": "TF",
  "long-burn": "LB",
  "aegis-weave": "AW",
  "seeker-array": "SA",
};

function Stat({
  label,
  value,
  sub,
  frac,
}: {
  label: string;
  value: string;
  sub?: string;
  frac: number;
}) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      <div className="stat__value">
        <span>{value}</span>
        {sub && <span className="mono tiny dim">{sub}</span>}
      </div>
      <div className="stat__bar">
        <i style={{ width: `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%` }} />
      </div>
    </div>
  );
}

export default function HangarScreen() {
  const profile = useApp((s) => s.profile);
  const go = useApp((s) => s.go);
  const selectMissile = useApp((s) => s.selectMissile);
  const selectUpgrade = useApp((s) => s.selectUpgrade);

  const upgrade = profile.loadout.upgrade;
  const missiles = profile.loadout.missiles;
  const missileDef = PLAYER_LOADOUTS[missiles];
  const shield = Math.round(VX9.shield * (upgrade === "aegis-weave" ? 1.35 : 1));
  const topKmh = Math.round(VX9.flight.vne * 3.6);
  const rollDeg = Math.round((VX9.flight.rollRate * 180) / Math.PI);

  return (
    <div className="screen">
      <TopBar
        title="Hangar"
        sub="VX-9 Wraith · loadout and airframe upgrades"
        backLabel="Campaign"
        onBack={() => go("campaign")}
      >
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => go("title")}>
          Main menu
        </button>
      </TopBar>

      <div className="screen--pad">
        <div className="wrap">
          <div className="hangar">
            <section className="panel panel--cut">
              <div className="hangar__ship">
                <ShipSvg />
              </div>
              <div className="hangar__stats">
                <Stat label="Top speed (VNE)" value={`${topKmh.toLocaleString("en-US")} km/h`} frac={0.9} />
                <Stat label="Afterburner thrust" value={`${VX9.flight.afterburner} m/s²`} frac={0.86} />
                <Stat label="Structural limit" value={`${VX9.flight.maxG.toFixed(1)} G`} frac={0.88} />
                <Stat label="Roll rate" value={`${rollDeg}°/s`} frac={0.82} />
                <Stat label="Hull" value={`${VX9.hp}`} frac={0.68} />
                <Stat
                  label="Shield capacity"
                  value={`${shield}`}
                  sub={upgrade === "aegis-weave" ? "Aegis +35%" : undefined}
                  frac={shield / 100}
                />
                <Stat
                  label="Hardpoint rack"
                  value={missileDef.name}
                  sub={`${missileDef.missiles} missiles`}
                  frac={missileDef.missiles / 6}
                />
                <Stat
                  label="Airframe upgrade"
                  value={upgrade === "none" ? "Stock" : UPGRADES[upgrade].name}
                  frac={upgrade === "none" ? 0.4 : 0.9}
                />
              </div>
            </section>

            <div className="hangar__list">
              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Missile rack</div>
                  <span className="mono tiny dim">LOCK {missileDef.lockTime.toFixed(2)} s</span>
                </div>
                <div className="panel-body">
                  <div className="loadout">
                    {MISSILE_ORDER.map((id) => {
                      const def = PLAYER_LOADOUTS[id];
                      const unlocked = profile.unlocks.includes(id);
                      const active = missiles === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          className="loadout__item"
                          data-active={active ? "true" : "false"}
                          disabled={!unlocked}
                          onClick={() => selectMissile(id)}
                        >
                          <span className="loadout__icon">{def.missiles}×</span>
                          <span className="loadout__body">
                            <span className="loadout__name">{def.name}</span>
                            <span className="loadout__desc" style={{ display: "block" }}>
                              {def.desc} Warhead {def.missileDamage} · {def.flareCount} flares.
                            </span>
                          </span>
                          {!unlocked && (
                            <span className="loadout__lock">
                              LOCKED
                              <br />
                              CLEAR {unlockMissionFor(id)?.toUpperCase() ?? "CAMPAIGN"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="panel panel--cut">
                <div className="panel-head">
                  <div className="eyebrow">Airframe upgrade</div>
                  <span className="mono tiny dim">{profile.unlocks.length - 1} / 4 unlocked</span>
                </div>
                <div className="panel-body">
                  <div className="loadout">
                    {UPGRADE_ORDER.map((id) => {
                      const unlocked = id === "none" || profile.unlocks.includes(id);
                      const active = upgrade === id;
                      const def = id === "none" ? null : UPGRADES[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          className="loadout__item"
                          data-active={active ? "true" : "false"}
                          disabled={!unlocked}
                          onClick={() => selectUpgrade(id)}
                        >
                          <span className="loadout__icon">{UPGRADE_ICON[id] ?? "?"}</span>
                          <span className="loadout__body">
                            <span className="loadout__name">{def ? def.name : "Stock airframe"}</span>
                            <span className="loadout__desc" style={{ display: "block" }}>
                              {def ? def.desc : "No experimental modification fitted. Factory trim."}
                            </span>
                          </span>
                          {!unlocked && (
                            <span className="loadout__lock">
                              LOCKED
                              <br />
                              CLEAR {unlockMissionFor(id)?.toUpperCase() ?? "CAMPAIGN"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
