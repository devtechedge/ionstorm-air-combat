"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { CameraMode } from "@/game/core/types";
import { DIFFICULTY } from "@/game/data/aircraft";
import { Game } from "@/game/game";
import { getMission } from "@/game/mission/missions";
import { useApp } from "@/state/store";
import SettingsPanel from "./SettingsPanel";
import TouchControls, { type HudSnap } from "./TouchControls";

interface ToastItem {
  id: number;
  text: string;
  kind: "info" | "warn" | "good";
}

const EMPTY_SNAP: HudSnap = {
  missiles: 0,
  flares: 0,
  flareCd: 0,
  ionCharge: 0,
  ionCd: 0,
  burstCd: 0,
  burstActive: 0,
  overheated: false,
  abLocked: false,
};

const CAMERA_LABEL: Record<CameraMode, string> = {
  cockpit: "Cockpit",
  chase: "Chase",
  wing: "Wing",
  tactical: "Tactical",
};

const CAMERA_SHORT: Record<CameraMode, string> = {
  cockpit: "CPT",
  chase: "CHS",
  wing: "WNG",
  tactical: "TAC",
};

function detectTouchUi(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const noHover = window.matchMedia("(hover: none)").matches;
    return coarse || noHover || (navigator.maxTouchPoints ?? 0) > 0;
  } catch {
    return false;
  }
}

function sameSnap(a: HudSnap, b: HudSnap): boolean {
  return (
    a.missiles === b.missiles &&
    a.flares === b.flares &&
    Math.abs(a.flareCd - b.flareCd) < 0.05 &&
    Math.abs(a.ionCharge - b.ionCharge) < 0.01 &&
    Math.abs(a.ionCd - b.ionCd) < 0.05 &&
    Math.abs(a.burstCd - b.burstCd) < 0.05 &&
    Math.abs(a.burstActive - b.burstActive) < 0.05 &&
    a.overheated === b.overheated &&
    a.abLocked === b.abLocked
  );
}

/**
 * Live sortie: owns one `Game` runtime for the lifetime of the screen, plus
 * the DOM chrome layered over the WebGL canvas (mission tag, pause hotkey,
 * toasts, damage vignette, pause/settings overlays and touch controls).
 */
export default function GameView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  const settings = useApp((s) => s.profile.settings);
  const missionId = useApp((s) => s.missionId);
  const mission = getMission(missionId);

  const [booted, setBooted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [pauseSettings, setPauseSettings] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [flash, setFlash] = useState(false);
  const [camera, setCamera] = useState<CameraMode>("cockpit");
  const [snap, setSnap] = useState<HudSnap>(EMPTY_SNAP);
  const [touchUi, setTouchUi] = useState(false);
  const [portraitLock, setPortraitLock] = useState(false);

  const toastId = useRef(0);
  const toastTimers = useRef<number[]>([]);
  const flashTimer = useRef<number | null>(null);
  const pauseSettingsRef = useRef(false);
  const portraitRef = useRef(false);

  useEffect(() => {
    pauseSettingsRef.current = pauseSettings;
  }, [pauseSettings]);

  useEffect(() => {
    setTouchUi(detectTouchUi());
  }, []);

  // The cockpit and thumb zones are laid out for a wide view, so on touch
  // devices held upright we pause under a rotate prompt until they turn.
  useEffect(() => {
    if (!touchUi) {
      portraitRef.current = false;
      setPortraitLock(false);
      return;
    }
    const mq = window.matchMedia("(orientation: portrait)");
    const update = () => {
      portraitRef.current = mq.matches;
      setPortraitLock(mq.matches);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [touchUi]);

  /* ----------------------- pause hotkey (stable callback) ----------------------- */

  const handlePauseRequest = useCallback(() => {
    if (portraitRef.current) return;
    if (pauseSettingsRef.current) {
      setPauseSettings(false);
      return;
    }
    const g = gameRef.current;
    if (!g || g.sim.finished) return;
    setPaused((p) => !p);
  }, []);

  /* ------------------------------- runtime mount ------------------------------- */

  useEffect(() => {
    const root = rootRef.current;
    const scene = sceneRef.current;
    const hud = hudRef.current;
    if (!root || !scene || !hud) return;

    const store = useApp.getState();
    const profile = store.profile;
    const loadout = store.pendingLoadout;

    let game: Game;
    try {
      game = new Game({
        root,
        sceneCanvas: scene,
        hudCanvas: hud,
        config: {
          missionId: store.missionId,
          difficulty: profile.settings.difficulty,
          loadout: loadout.missiles ?? profile.loadout.missiles,
          upgrade: loadout.upgrade ?? profile.loadout.upgrade,
        },
        settings: profile.settings,
        callbacks: {
          onToast: (text, kind) => {
            const id = ++toastId.current;
            setToasts((prev) => [...prev.slice(-3), { id, text, kind }]);
            const timer = window.setTimeout(() => {
              setToasts((prev) => prev.filter((t) => t.id !== id));
            }, 2600);
            toastTimers.current.push(timer);
          },
          onFinish: (result, won, reason) => {
            useApp.getState().finish(result, won, reason);
          },
          onPauseRequest: handlePauseRequest,
          onPlayerHit: (info) => {
            setFlash(true);
            if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
            flashTimer.current = window.setTimeout(
              () => setFlash(false),
              info.lethal ? 600 : info.shield ? 130 : 210,
            );
          },
          onCamera: (mode) => setCamera(mode),
        },
      });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "WebGL2 could not be initialized on this device.",
      );
      return;
    }

    gameRef.current = game;
    setBooted(true);
    setSnap(game.touchSnapshot());

    const snapTimer = window.setInterval(() => {
      const g = gameRef.current;
      if (!g) return;
      const next = g.touchSnapshot();
      setSnap((prev) => (sameSnap(prev, next) ? prev : next));
    }, 110);

    return () => {
      window.clearInterval(snapTimer);
      for (const t of toastTimers.current) window.clearTimeout(t);
      toastTimers.current = [];
      if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
      flashTimer.current = null;
      gameRef.current = null;
      game.dispose();
    };
  }, [handlePauseRequest]);

  /* ----------------------------------- sync ----------------------------------- */

  useEffect(() => {
    gameRef.current?.setPaused(paused || portraitLock);
    if (paused || portraitLock) setPauseSettings(false);
  }, [paused, portraitLock]);

  useEffect(() => {
    gameRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const getGame = useCallback(() => gameRef.current, []);

  const retry = useCallback(() => {
    useApp.getState().retry();
  }, []);

  const abort = useCallback(() => {
    useApp.getState().quitToCampaign();
  }, []);

  const cycleCamera = useCallback(() => {
    gameRef.current?.cycleCamera();
  }, []);

  return (
    <div className="game" ref={rootRef} data-testid="game">
      <canvas ref={sceneRef} className="scene" aria-hidden="true" />
      <canvas ref={hudRef} className="hud" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />
      <div className="damage-flash" data-on={flash ? "true" : "false"} aria-hidden="true" />

      <div className="game__top">
        <div className="game__mission">
          <b>{mission.name}</b>
          <span>
            {mission.codename} · {mission.location} · {DIFFICULTY[settings.difficulty].label}
          </span>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="icon-btn"
            aria-label={`Cycle camera (currently ${CAMERA_LABEL[camera]})`}
            title={`Camera: ${CAMERA_LABEL[camera]} (C)`}
            onClick={cycleCamera}
          >
            <span className="mono" style={{ fontSize: 9, letterSpacing: "0.08em" }}>
              {CAMERA_SHORT[camera]}
            </span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Pause sortie"
            title="Pause (P / Esc)"
            data-testid="pause-btn"
            onClick={() => setPaused(true)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <rect x="2" y="2" width="3.4" height="10" fill="currentColor" />
              <rect x="8.6" y="2" width="3.4" height="10" fill="currentColor" />
            </svg>
          </button>
        </div>
      </div>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" data-kind={t.kind}>
            {t.text}
          </div>
        ))}
      </div>

      {booted && touchUi && (
        <TouchControls getGame={getGame} settings={settings} snap={snap} />
      )}

      {!touchUi && (
        <div className="keyhints" aria-hidden="true">
          WASD / Arrows fly · Q E yaw · Z X throttle · Shift AB
          <br />
          Space cannon · F missile · R ion · V flare · G aegis · Tab target · C camera · P pause
        </div>
      )}

      {!booted && !error && (
        <div className="loading" role="status" aria-live="polite">
          <div className="loading__ring" />
          <div className="loading__text">Spooling VX-9 systems</div>
        </div>
      )}

      {error && (
        <div className="overlay" role="alertdialog" aria-modal="true" aria-label="Unable to start">
          <div className="panel panel--cut overlay__card">
            <div className="eyebrow eyebrow--amber">Flight systems offline</div>
            <h2 className="overlay__title">Unable to launch</h2>
            <p className="brief__body" style={{ marginTop: 10 }}>
              {error} IONSTORM needs a browser with WebGL enabled. Try a recent
              Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is
              switched on.
            </p>
            <div className="btn-row" style={{ marginTop: 18 }}>
              <button type="button" className="btn btn--primary" onClick={abort}>
                Back to campaign
              </button>
            </div>
          </div>
        </div>
      )}

      {portraitLock && !error && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Rotate device"
          data-testid="rotate-hint"
        >
          <div className="panel panel--cut overlay__card rotate__card">
            <div className="rotate__icon" aria-hidden="true">
              <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="21" y="8" width="22" height="38" rx="4" />
                <circle cx="32" cy="40" r="1.6" fill="currentColor" stroke="none" />
                <path d="M10 34a23 23 0 0 1 6-15" strokeLinecap="round" />
                <path d="M8 22l8 2-2 8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M54 30a23 23 0 0 1-6 15" strokeLinecap="round" />
                <path d="M56 42l-8-2 2-8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="eyebrow eyebrow--amber">VX-9 flight deck</div>
            <h2 className="overlay__title">Rotate to landscape</h2>
            <p className="brief__body rotate__text">
              The cockpit and thumb controls need a wide canopy. Turn your device
              sideways to continue the sortie.
            </p>
          </div>
        </div>
      )}

      {paused && !error && !portraitLock && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Sortie paused" data-testid="pause-overlay">
          <div className="panel panel--cut overlay__card">
            {pauseSettings ? (
              <>
                <div className="eyebrow eyebrow--amber">Paused · Flight config</div>
                <h2 className="overlay__title">Settings</h2>
                <SettingsPanel allowReset={false} />
                <div className="btn-row" style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => setPauseSettings(false)}
                  >
                    ← Back to pause
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="eyebrow eyebrow--amber">
                  Sortie paused · {mission.codename}
                </div>
                <h2 className="overlay__title">{mission.name}</h2>
                <p className="tiny dim" style={{ marginTop: 8, lineHeight: 1.55 }}>
                  {mission.location} · {DIFFICULTY[settings.difficulty].label} difficulty.
                  Live settings changes below take effect immediately when you resume.
                </p>
                <div className="pause" style={{ marginTop: 18 }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => setPaused(false)}
                    autoFocus
                    data-testid="resume-btn"
                  >
                    ▶ Resume sortie
                  </button>
                  <button type="button" className="btn" onClick={retry}>
                    ↻ Restart sortie
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => setPauseSettings(true)}
                  >
                    ⚙ Settings
                  </button>
                  <button type="button" className="btn btn--danger" onClick={abort}>
                    ✕ Abort to campaign
                  </button>
                </div>
                <p className="tiny dim" style={{ marginTop: 14 }}>
                  P or Esc resumes. Aborting discards this sortie without a debrief.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
