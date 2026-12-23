"use client";

import React, { useCallback, useRef, useState } from "react";
import { FLARE, ION, SHIELD_BURST } from "@/game/combat/weapons";
import type { VirtualButton } from "@/game/input/input";
import type { Settings } from "@/game/state/profile";
import type { Game } from "@/game/game";

export interface HudSnap {
  missiles: number;
  flares: number;
  flareCd: number;
  ionCharge: number;
  ionCd: number;
  burstCd: number;
  burstActive: number;
  overheated: boolean;
  abLocked: boolean;
}

interface Props {
  getGame: () => Game | null;
  settings: Settings;
  snap: HudSnap;
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

/* ------------------------------ button ------------------------------ */

interface TouchButtonProps {
  className: string;
  label: string;
  hold?: boolean;
  onHold?: (button: VirtualButton) => void;
  onRelease?: (button: VirtualButton) => void;
  onTap?: () => void;
  badge?: React.ReactNode;
  cdDeg?: number;
  dim?: boolean;
  children: React.ReactNode;
}

function TouchButton({
  className,
  label,
  hold = true,
  onHold,
  onRelease,
  onTap,
  badge,
  cdDeg,
  dim,
  children,
}: TouchButtonProps) {
  const [down, setDown] = useState(false);
  const pid = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const press = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pid.current !== null) return;
      e.preventDefault();
      pid.current = e.pointerId;
      try {
        buttonRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* older browsers */
      }
      setDown(true);
      if (hold) onHold?.(className as VirtualButton);
      else onTap?.();
    },
    [hold, onHold, onTap, className],
  );

  const release = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pid.current !== e.pointerId) return;
      pid.current = null;
      setDown(false);
      if (hold) onRelease?.(className as VirtualButton);
      try {
        buttonRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    },
    [hold, onRelease, className],
  );

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`tbtn tbtn--${className}`}
      data-down={down ? "true" : "false"}
      aria-label={label}
      style={dim ? { opacity: 0.42 } : undefined}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span>{children}</span>
      {badge != null && badge !== "" && <span className="tbtn__badge">{badge}</span>}
      {cdDeg != null && cdDeg > 0.5 && (
        <span className="tbtn__cd" style={{ ["--cd" as string]: `${Math.min(360, cdDeg)}deg` }} />
      )}
    </button>
  );
}

/* ------------------------------ controls ------------------------------ */

const STICK_TRAVEL = 46;
const STICK_BASE_TOP = 0.62;

export default function TouchControls({ getGame, settings, snap }: Props) {
  const stickRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const stickPid = useRef<number | null>(null);

  const thrRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thrPid = useRef<number | null>(null);

  /* ---- virtual buttons ---- */
  const onHold = useCallback(
    (button: VirtualButton) => getGame()?.pressVirtual(button),
    [getGame],
  );
  const onRelease = useCallback(
    (button: VirtualButton) => getGame()?.releaseVirtual(button),
    [getGame],
  );
  const onTarget = useCallback(() => getGame()?.queueTarget(), [getGame]);
  const onShieldTap = useCallback(() => {
    const g = getGame();
    if (!g) return;
    g.pressVirtual("shield");
    g.releaseVirtual("shield");
  }, [getGame]);
  const onFlareTap = useCallback(() => {
    const g = getGame();
    if (!g) return;
    g.pressVirtual("flare");
    g.releaseVirtual("flare");
  }, [getGame]);

  /* ---- stick ---- */
  const stickMetrics = () => {
    const el = stickRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      cx: r.left + r.width * 0.5,
      cy: r.top + r.height * STICK_BASE_TOP,
    };
  };

  const applyStick = (clientX: number, clientY: number) => {
    const m = stickMetrics();
    if (!m) return;
    let dx = (clientX - m.cx) / STICK_TRAVEL;
    let dy = (clientY - m.cy) / STICK_TRAVEL;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${(dx * STICK_TRAVEL).toFixed(1)}px, ${(dy * STICK_TRAVEL).toFixed(1)}px, 0)`;
    }
    const dz = settings.deadzone;
    let ox = 0;
    let oy = 0;
    const rawLen = Math.min(1, len);
    if (rawLen > dz && rawLen > 0.001) {
      const scaled = (rawLen - dz) / Math.max(0.001, 1 - dz);
      ox = (dx / Math.max(rawLen, 0.0001)) * scaled;
      oy = (dy / Math.max(rawLen, 0.0001)) * scaled;
    }
    getGame()?.setStick(ox, oy, true);
  };

  const resetStick = () => {
    stickPid.current = null;
    if (knobRef.current) knobRef.current.style.transform = "translate3d(0px, 0px, 0)";
    getGame()?.setStick(0, 0, false);
  };

  const stickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPid.current !== null) return;
    e.preventDefault();
    stickPid.current = e.pointerId;
    try {
      stickRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    applyStick(e.clientX, e.clientY);
  };
  const stickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPid.current !== e.pointerId) return;
    applyStick(e.clientX, e.clientY);
  };
  const stickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPid.current !== e.pointerId) return;
    try {
      stickRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    resetStick();
  };

  /* ---- throttle ---- */
  const applyThrottle = (clientY: number) => {
    const el = thrRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const v = clamp(1 - (clientY - r.top) / Math.max(1, r.height), 0, 1);
    if (fillRef.current) fillRef.current.style.height = `${(v * 100).toFixed(1)}%`;
    getGame()?.setThrottle(v);
  };
  const thrDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (thrPid.current !== null) return;
    e.preventDefault();
    thrPid.current = e.pointerId;
    try {
      thrRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    applyThrottle(e.clientY);
  };
  const thrMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (thrPid.current !== e.pointerId) return;
    applyThrottle(e.clientY);
  };
  const thrEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (thrPid.current !== e.pointerId) return;
    thrPid.current = null;
    try {
      thrRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    getGame()?.setThrottle(null);
  };

  /* ---- derived badges ---- */
  const ionCdDeg = snap.ionCd > 0 ? (snap.ionCd / ION.cooldown) * 360 : 0;
  const flareCdDeg = snap.flareCd > 0 ? (snap.flareCd / FLARE.cooldown) * 360 : 0;
  const burstCdDeg = snap.burstCd > 0 ? (snap.burstCd / SHIELD_BURST.cooldown) * 360 : 0;

  return (
    <div
      className="touch"
      data-handed={settings.handedness}
      style={{ ["--btn-scale" as string]: String(settings.buttonScale) }}
    >
      {/* flight stick zone (left by default, mirrored when left-handed) */}
      <div
        ref={stickRef}
        className="touch__stick"
        aria-label="Flight stick"
        onPointerDown={stickDown}
        onPointerMove={stickMove}
        onPointerUp={stickEnd}
        onPointerCancel={stickEnd}
        onLostPointerCapture={stickEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="touch__stick-base" />
        <div ref={knobRef} className="touch__stick-knob" />
      </div>

      {/* throttle lever */}
      <div
        ref={thrRef}
        className="touch__throttle"
        aria-label="Throttle"
        onPointerDown={thrDown}
        onPointerMove={thrMove}
        onPointerUp={thrEnd}
        onPointerCancel={thrEnd}
        onLostPointerCapture={thrEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={fillRef} className="touch__throttle-fill" style={{ height: "78%" }} />
        <div className="touch__throttle-ab">AB</div>
      </div>

      {/* action cluster */}
      <div className="touch__pad">
        <TouchButton className="target" label="Cycle target" hold={false} onTap={onTarget}>
          TGT
        </TouchButton>
        <TouchButton className="missile" label="Missile — hold to lock" onHold={onHold} onRelease={onRelease} badge={snap.missiles} dim={snap.missiles <= 0}>
          MSL
        </TouchButton>
        <TouchButton className="ion" label="Ion lance — hold to charge" onHold={onHold} onRelease={onRelease} cdDeg={ionCdDeg} badge={snap.ionCharge >= 0.999 ? "!" : undefined}>
          ION
        </TouchButton>
        <TouchButton className="flare" label="Deploy flares" hold={false} onTap={onFlareTap} badge={snap.flares} cdDeg={flareCdDeg} dim={snap.flares <= 0}>
          FLR
        </TouchButton>
        <TouchButton className="boost" label="Afterburner" onHold={onHold} onRelease={onRelease} dim={snap.abLocked} badge={snap.abLocked ? "LOCK" : undefined}>
          AB
        </TouchButton>
        <TouchButton className="shield" label="Aegis shield burst" hold={false} onTap={onShieldTap} cdDeg={burstCdDeg} dim={snap.burstCd > 0}>
          AEGIS
        </TouchButton>
        <TouchButton className="cannon" label="Cannon — hold to fire" onHold={onHold} onRelease={onRelease} badge={snap.overheated ? "HOT" : undefined}>
          CANNON
        </TouchButton>
      </div>
    </div>
  );
}
