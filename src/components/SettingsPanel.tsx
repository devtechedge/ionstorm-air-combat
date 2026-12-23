"use client";

import React, { useState } from "react";
import { DIFFICULTY, type DifficultyId } from "@/game/data/aircraft";
import type { Handedness, Quality, Settings } from "@/game/state/profile";
import { useApp } from "@/state/store";

function Switch({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-on={on ? "true" : "false"}
      onClick={() => onChange(!on)}
    />
  );
}

function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-active={value === o.value ? "true" : "false"}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Full settings form shared by the title/menu overlay and the in-game pause
 * menu. Every change is written straight through to the persisted profile.
 */
export default function SettingsPanel({ allowReset = true }: { allowReset?: boolean }) {
  const settings = useApp((s) => s.profile.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const resetProgress = useApp((s) => s.resetProgress);
  const [confirmReset, setConfirmReset] = useState(false);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    updateSettings({ [key]: value } as Partial<Settings>);

  return (
    <div className="settings">
      <div className="setting">
        <div>
          <label>Difficulty</label>
          <small>Enemy toughness, damage and scoring multiplier.</small>
        </div>
        <Seg<DifficultyId>
          label="Difficulty"
          value={settings.difficulty}
          options={(Object.keys(DIFFICULTY) as DifficultyId[]).map((id) => ({
            value: id,
            label: DIFFICULTY[id].label,
          }))}
          onChange={(v) => set("difficulty", v)}
        />
      </div>

      <div className="setting">
        <div>
          <label htmlFor="set-sens">Stick sensitivity</label>
          <small>Scales pitch, roll and yaw together.</small>
        </div>
        <span className="mono tiny">{settings.sensitivity.toFixed(2)}×</span>
        <input
          id="set-sens"
          type="range"
          min={0.4}
          max={2.2}
          step={0.05}
          value={settings.sensitivity}
          onChange={(e) => set("sensitivity", Number(e.target.value))}
        />
      </div>

      <div className="setting">
        <div>
          <label htmlFor="set-dz">Touch deadzone</label>
          <small>Ignore small stick deflections around centre.</small>
        </div>
        <span className="mono tiny">{Math.round(settings.deadzone * 100)}%</span>
        <input
          id="set-dz"
          type="range"
          min={0}
          max={0.4}
          step={0.02}
          value={settings.deadzone}
          onChange={(e) => set("deadzone", Number(e.target.value))}
        />
      </div>

      <div className="setting">
        <div>
          <label htmlFor="set-scale">Button scale</label>
          <small>Size of the on-screen touch button cluster.</small>
        </div>
        <span className="mono tiny">{Math.round(settings.buttonScale * 100)}%</span>
        <input
          id="set-scale"
          type="range"
          min={0.8}
          max={1.3}
          step={0.05}
          value={settings.buttonScale}
          onChange={(e) => set("buttonScale", Number(e.target.value))}
        />
      </div>

      <div className="setting">
        <div>
          <label>Touch layout</label>
          <small>Which hand holds the stick and throttle.</small>
        </div>
        <Seg<Handedness>
          label="Handedness"
          value={settings.handedness}
          options={[
            { value: "right", label: "Right" },
            { value: "left", label: "Left" },
          ]}
          onChange={(v) => set("handedness", v)}
        />
      </div>

      <div className="setting">
        <div>
          <label>Fly-by-wire assist</label>
          <small>Auto trim, turn compensation and stability augmentation.</small>
        </div>
        <Switch label="Fly-by-wire assist" on={settings.assist} onChange={(v) => set("assist", v)} />
      </div>

      <div className="setting">
        <div>
          <label>Invert pitch</label>
          <small>Push forward to raise the nose.</small>
        </div>
        <Switch label="Invert pitch" on={settings.invertPitch} onChange={(v) => set("invertPitch", v)} />
      </div>

      <div className="setting">
        <div>
          <label>Render quality</label>
          <small>Cloud density, antialiasing and resolution scale.</small>
        </div>
        <Seg<Quality>
          label="Render quality"
          value={settings.quality}
          options={[
            { value: "performance", label: "Fast" },
            { value: "balanced", label: "Bal" },
            { value: "high", label: "High" },
          ]}
          onChange={(v) => set("quality", v)}
        />
      </div>

      <div className="setting">
        <div>
          <label>Camera shake</label>
          <small>Impact and afterburner buffet.</small>
        </div>
        <Switch label="Camera shake" on={settings.cameraShake} onChange={(v) => set("cameraShake", v)} />
      </div>

      <div className="setting">
        <div>
          <label>Haptics</label>
          <small>Vibration on hits (supported mobile browsers).</small>
        </div>
        <Switch label="Haptics" on={settings.haptics} onChange={(v) => set("haptics", v)} />
      </div>

      <div className="setting">
        <div>
          <label>Sound effects</label>
          <small>Engine, weapons and cockpit callouts.</small>
        </div>
        <Switch label="Sound effects" on={settings.sound} onChange={(v) => set("sound", v)} />
      </div>

      <div className="setting">
        <div>
          <label>Music</label>
          <small>Adaptive procedural score.</small>
        </div>
        <Switch label="Music" on={settings.music} onChange={(v) => set("music", v)} />
      </div>

      {allowReset && (
        <div className="setting">
          <div>
            <label>Reset progression</label>
            <small>Clears campaign records, unlocks and settings on this device.</small>
          </div>
          <button
            type="button"
            className="btn btn--danger btn--sm"
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              setConfirmReset(false);
              resetProgress();
            }}
          >
            {confirmReset ? "Confirm reset" : "Reset"}
          </button>
        </div>
      )}
    </div>
  );
}
