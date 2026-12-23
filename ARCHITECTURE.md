# Architecture

IONSTORM: SKYFRONT separates a deterministic, render-free simulation from a thin Three.js/Web Audio runtime. That split is what makes the game testable in Node with Vitest, reproducible at a fixed 120 Hz step, and cheap to render on phones.

```text
src/app, src/components, src/state   ← React shell: menus, briefings, HUD chrome, touch controls
                │  config / callbacks
                ▼
src/game/game.ts                     ← runtime: Three.js scene, effects, HUD canvas, audio, input
                │  fixed step 1/120 s + sampled input
                ▼
src/game/sim/simulation.ts           ← pure Simulation → SimEvent[]
   ├─ flight/flightModel.ts          flight body integration
   ├─ combat/*                       weapons, projectiles, missiles, tracking, damage
   ├─ ai/enemyAI.ts                  enemy finite-state machine
   ├─ mission/missions.ts + director wave scripting and objectives
   └─ data/aircraft.ts               aircraft, racks, upgrades, difficulty tables
```

## Simulation core

- **Fixed step.** `Simulation.update(STEP, input)` runs with `STEP = 1/120` s. `Game` accumulates frame time, runs at most 12 steps per frame and drops the remainder on long stalls, so a slow device slows the frame rate rather than teleporting aircraft.
- **No rendering imports.** The simulation touches only `three` math primitives (`Vector3`, `Quaternion`) and local modules. It never reads the DOM, WebGL or audio.
- **Events, not side effects.** Damage, kills, launches, lock changes, objective updates, callouts, lightning and mission end are emitted as `SimEvent[]`. `Game.consumeEvents()` maps them to particles, screen shake, toasts, audio and HUD callouts.
- **One input shape.** `InputManager.sample()` produces a `FlightInput` from keyboard, mouse, gamepad and the virtual touch bus; the simulation cannot tell them apart.

### Conventions

| Term | Meaning |
| --- | --- |
| Forward | local −Z |
| Up | local +Y |
| Right | local +X |
| `pitch` | positive = nose up (pilot pulls back; `S` / `↓`) |
| `roll` | positive = roll right |
| `yaw` | positive = nose left |
| Bank | `atan2(-right.y, up.y)` |
| Heading | `atan2(fwd.x, -fwd.z)` in degrees |

### Flight model (`flight/flightModel.ts`)

Each step:

1. Air density `rho = exp(-altitude / 9000)`.
2. Body-frame velocity gives angle of attack and slip. Control authority falls off below 130 m/s and drops to 45% when stalled.
3. Lift coefficient starts at `clamp(0.25 + aoa * 3.2, 0, 1.2)`. With the stick near neutral, fly-by-wire trim blends it toward the 1 g coefficient `G0 / (rho · v² · liftCoef)`. Assist adds turn compensation `1 / cos(bank)` (clamped) and auto-levels when roll input is centred.
4. Lift is `rho · v² · cl · liftCoef`, capped at `maxG · G0`; below stall speed it scales down linearly and excess AoA breaks lift. Pitch/roll/yaw rates are rate-limited and damped; slip feeds a weathercock yaw term so banked lift curves the velocity vector.
5. Forces: thrust (afterburner above 55% throttle), quadratic drag + parasitic drag, lift along body up, gravity, and a VNE ramp above `vne`.
6. Rotation integrates as a body-frame quaternion delta (YXZ).

`stepFlight` returns telemetry (speed, altitude, AoA, G, stall, overspeed, bank, heading) used by the HUD, AI and audio. Player specs live in `data/aircraft.ts` (`maxG 9`, `vne 512`, `pitchRate 1.5`, `rollRate 3.1`, `yawRate 0.55`).

## Combat

- **Pooled projectiles** (320 cannon rounds) and **missiles** (48) live in pre-allocated arrays. Hits use swept segment-sphere tests between the previous and current positions, so fast rounds cannot tunnel through targets.
- **Damage funnel.** All damage flows through `applyDamage(target, amount, { shieldMul, bypassShield, reduction })`. Shields absorb first unless bypassed; ion damage uses `shieldMul 2.6`; the Aegis burst absorbs 82% for 2.2 s.
- **Cannon.** 7 damage, 0.085 s interval, heat per shot 0.052, cooling 0.24/s, overheat lockout until heat drops to 0.35. Upgrades modify fire rate and damage.
- **Missiles.** Lock requires the target inside a 2800 m, ~35° cone; lock time depends on the rack (Standard 1.35 s / 4 rounds, Swarm 0.95 s / 6, Hammer 2.0 s / 2). Missiles accelerate to 640 m/s with a capped turn rate, proximity fuse and splash.
- **Flares.** Six decoys with a 2.6 s life; incoming missiles within 560 m and a 35° cone are deflected at 2.4/s. 5.5 s cooldown.
- **Ion Lance.** 1.15 s charge, 3.2 s cooldown, 44 direct damage + 22 splash, 2.6× against shields.
- **Aegis burst.** 13 s cooldown, 2.2 s duration, 82% absorption.
- **Allies and structures.** The player and allied craft share one coalition, so friendly fire and targeting rules are consistent for Kestrel 2, the Aerie platform and escort flights.

## AI and missions

- **Enemy FSM** (`ai/enemyAI.ts`): patrol → approach → attack → evade → regroup → retreat, with archetype modifiers:
  - *Wisp Scout*: fast, fragile swarmers that attack in loose packs.
  - *Rake Interceptor*: aggressive close-range dogfighters.
  - *Lance Battery*: stand-off snipers that charge telegraphed shots.
  - *Bulwark Fighter*: directional shields that reward flanking and ion damage.
  - *Phantom Cipher*: cloaks when pressured and re-emerges on an attack vector.
  - *Aegis Guardian*: slow heavy with strong shields and escorts.
  - *SOVEREIGN*: three-phase boss with destructible pods, radial fire, charge telegraphs and storm escalation.
- **Director** (`mission/director.ts`): waves trigger on time, objective state or tagged kill counts; objectives cover destroy, disable, reach, protect, survive and accuracy. Missions are declarative data in `mission/missions.ts`.
- **Scoring.** Kills, accuracy, time bonus and objective bonus roll into a score; medal thresholds and difficulty multipliers (`cadet 0.8`, `pilot 1.0`, `ace 1.4`) feed XP, credits and unlocks.

## Runtime (`game.ts`)

`Game` owns the `Simulation`, the Three.js `WebGLRenderer`, the scene and camera, the HUD 2D canvas, `Effects`, `Environment`, `GameAudio`, `InputManager` and the DOM-rooted cockpit.

- **Fixed-step loop.** `requestAnimationFrame` → sample input → pause/camera edges → accumulate → `sim.update` → consume events → sync visual transforms → camera → effects/environment → audio → render scene and HUD.
- **Cameras.** `cockpit`, `chase`, `wing` and `tactical` (FOV 74 / 70 / 64 / 56). The cockpit group scales horizontally with aspect ratio (`clamp(aspect / 1.6, 0.78, 1.35)`) so MFDs stay in the lower corners on phones.
- **Render quality.** `high` (MSAA, 2× DPR cap), `balanced` (MSAA, 1.5×), `performance` (no MSAA, 1×) tune renderer pixel ratio, antialiasing and cloud density at runtime. The HUD canvas renders at up to 2× DPR independently.
- **Pause semantics.** Pausing stops simulation and effects, releases virtual buttons, suspends the audio context and keeps rendering the last frame. `visibilitychange` auto-pauses. In portrait on touch devices a rotate guard pauses the sortie instead of the pause menu.

### Rendering (`render/`, `world/`)

- `models.ts` builds every aircraft, the SOVEREIGN carrier, structures and the cockpit from primitives with shared materials. The cockpit dash sits on a plane in front of the camera and uses self-lit `MeshBasicMaterial` textures so it stays readable in any sky.
- `materials.ts` paints 320×224 MFD textures (radar sweep, systems schematic, weapons loadout) on 2D canvases at startup; each screen uses its own procedural texture.
- `effects.ts` manages pooled tracers, explosions, flares, shield shells, ion beams and lightning with additive sprites and simple meshes.
- `environment.ts` builds the sky dome, cloud layers, sun/moon, ringed planet, orbital structures and weather systems (clear, storm, ion, eclipse), and drives lightning strikes.
- `hud.ts` draws the entire HUD on a 2D canvas: pitch ladder, boresight, gun solution, target brackets, collision-avoiding label placement (`placeLabel`), off-screen target arrows, radar (aligned with the status block), objective list, kill feed, damage direction, boss bar and callouts.

### Audio (`audio/audio.ts`)

All sound is synthesised with Web Audio: persistent turbine oscillators, afterburner and wind noise loops, lock and ion-charge tones, one-shot sweeps and noise bursts for weapons, explosions and radio chatter, plus an ambient pad retuned per weather. Every audio call is optional and guarded - the simulation never depends on sound, and contexts closed during abort/restart cannot surface unhandled rejections.

## UI shell

- **State.** A single Zustand store (`src/state/store.ts`) routes between `title | campaign | hangar | brief | game | debrief`, holds the hydrated profile, pending loadout, debrief payload and menu overlay. `AppShell` mounts `GameView` only while `screen === "game"` and keys it by `gameNonce` so retries get a fresh runtime.
- **Profile (`game/state/profile.ts`).** `PROFILE_VERSION = 3`, stored under `ionstorm.profile`. `migrateProfile` accepts v0–v3 and future payloads, sanitises every field, re-derives unlocks from completed missions and never throws. `recordMissionResult`, `setSettings`, `setLoadout`, `rankFor` and `isMissionUnlocked` are pure and unit-tested.
- **Screens.** Title, Campaign (operation cards with lock states), Hangar (racks and upgrades), Brief (intel, objectives, threat picture, difficulty), Debrief (score breakdown, unlocks, rank) and GameView (canvases, mission tag, toasts, key hints, pause/settings overlays, rotate guard).
- **Touch controls.** `TouchControls` renders a stick zone, throttle lever and seven buttons. Pointer capture keeps each drag isolated; badges poll `Game.touchSnapshot()` every 110 ms for missile/flare counts, ion charge, cooldown rings, overheat and afterburner lockout. Handedness mirrors stick + throttle to the right and the action pad to the left.
- **Settings.** Shared `SettingsPanel` edits difficulty, sensitivity, deadzone, button scale, handedness, assist, invert pitch, render quality, camera shake, haptics, sound and music, writing through to storage on every change.

## PWA and offline

- `public/sw.js` installs by caching `/`, claims clients, and routes: network-first for navigations with cached `/` fallback, cache-first for `/_next/static/`, icons, `og.png` and `sw.js`, stale-while-revalidate for other same-origin GETs. Old `ionstorm-*` caches are pruned on activate.
- `src/app/manifest.ts` exposes the install manifest (`display: standalone`, `orientation: any`), and `next.config.ts` serves `/sw.js` with `Cache-Control: max-age=0, must-revalidate` and `Service-Worker-Allowed: /`.
- Icons and `og.png` are generated locally; nothing is fetched at runtime from third parties.

## Testing strategy

- **Unit (Vitest, 54 tests).** Flight model behaviour, combat/damage/tracking, AI transitions, director/wave triggers, profile migration/sanitisation/scoring and deterministic simulation scenarios.
- **End-to-end (Playwright, 4 projects).** Real production build in headless Chromium with SwiftShader WebGL. Tests exercise the full title → campaign → brief → sortie path, canvas sizes, pause/settings/restart/abort, touch controls (pointer events on stick, throttle and buttons), handedness mirroring, button scale, compact landscape layout, portrait rotate lock and service-worker offline play.
- **Screenshots.** `scripts/capture-screenshots.mjs` drives the same production build to capture README images and the 1200×630 social card.
