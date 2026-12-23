# IONSTORM: SKYFRONT

**Own the storm. Break the formation.**

A mobile-first, first-person 3D fighter-jet combat game that runs entirely in the browser. Strap into the **VX-9 Wraith** and hold the Veyra Expanse against swarm flights, shielded gunships, cloaking interceptors and the **SOVEREIGN** dreadnought across four hand-built operations.

Every mesh, texture, sound and icon is generated at runtime or build time by code in this repository — no external models, sprite sheets, audio files, fonts or CDN calls.

[![Live](https://img.shields.io/badge/live-ionstorm--air--combat.vercel.app-56e7ff)](https://ionstorm-air-combat.vercel.app)
[![Next.js 15](https://img.shields.io/badge/Next.js-15.5-000)](https://nextjs.org)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-049ef4)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)](https://www.typescriptlang.org)
[![PWA](https://img.shields.io/badge/PWA-offline--ready-5ef2a0)](public/sw.js)

![IONSTORM: SKYFRONT gameplay](docs/screenshots/gameplay.png)

## Play

- **Live:** <https://ionstorm-air-combat.vercel.app>
- **Desktop:** mouse and keyboard, or a gamepad.
- **Mobile:** landscape touch layout with a virtual stick, throttle lever and seven action buttons. Portrait locks the sortie behind a rotate prompt.
- **Installable:** add to home screen for a standalone, offline-capable PWA.

| Title | Campaign | Briefing |
| --- | --- | --- |
| ![Title screen](docs/screenshots/title.png) | ![Campaign](docs/screenshots/campaign.png) | ![Briefing](docs/screenshots/brief.png) |

| Hangar | Pause | Mobile landscape |
| --- | --- | --- |
| ![Hangar](docs/screenshots/hangar.png) | ![Pause](docs/screenshots/pause.png) | ![Mobile gameplay](docs/screenshots/mobile-gameplay.png) |

<p align="center">
  <img src="docs/screenshots/mobile-title.png" alt="Mobile title" width="49%" />
  <img src="docs/screenshots/mobile-portrait.png" alt="Portrait rotate prompt" width="22%" />
</p>

## What is in the cockpit

- **Procedural 3D cockpit and world** — self-lit multi-function displays (radar, systems, weapons), canopy frame, a volumetric-feeling cloud deck, storm lightning, ringed gas giant, orbital installations and weather-reactive skies driven by Three.js and custom canvas textures.
- **Deterministic flight model** — fixed 120 Hz step, lift from dynamic pressure, banked-lift turning, fly-by-wire trim toward 1 g, G limits, VNE drag ramp, stall and post-stall nose drop. Positive pitch is nose-up, positive bank rolls right, positive yaw points left.
- **Combat systems** — pooled cannon rounds with swept hit tests and heat/overheat, lock-on missiles with four racks, an Ion Lance that strips shields at 2.6× damage, countermeasure flares that spoof missiles, a 2.2 s Aegis shield burst that absorbs 82% of incoming fire, and afterburner heat lockout.
- **Six enemy archetypes and a boss** — Wisp Scout, Rake Interceptor, Lance Battery, Bulwark Fighter, Phantom Cipher (cloaks), Aegis Guardian and the multi-phase SOVEREIGN dreadnought with destructible pods, telegraphs and radial fire.
- **Four complete operations** — *Redline* (training sortie), *Cloudbreak* (defend the Aerie transit platform), *Ion Divide* (disable storm harvesters and shield Kestrel 2) and *Black Zenith* (eclipse-front assault on SOVEREIGN).
- **Progression that matters** — three difficulties with real stat multipliers, medals, XP ranks, credits, a four-step unlock table, three missile racks and four airframe upgrades. Profile schema is versioned and migrates older saves safely.
- **Four camera modes** — cockpit, chase, wing and tactical.
- **Procedural audio** — Web Audio synthesis for turbine hum, afterburner, wind, cannon, lock tone, ion whine, explosions, radio blips and an adaptive score.
- **Mobile-native controls** — handedness mirroring, adjustable deadzone, stick sensitivity and button scale; HUD badges poll the live runtime for missile counts, flare counts, ion charge and cooldowns.
- **HUD** — canvas overlay with pitch ladder, boresight, gun solution, target brackets with collision-avoiding labels, off-screen arrows, radar, objective tracker, kill feed, damage direction and boss health.

## Controls

### Desktop

| Action | Keys |
| --- | --- |
| Pitch / roll | `W` `S` `A` `D` or arrow keys (`S` / `↓` pulls the nose up) |
| Yaw | `Q` / `E` |
| Throttle trim | `Z` (down) / `X` (up), or mouse wheel |
| Afterburner | `Shift` |
| Cannon | `Space` |
| Missile (hold to lock, release to fire) | `F` or hold right mouse button |
| Ion Lance (hold to charge, release to fire) | `R` |
| Flares | `V` or `B` |
| Aegis shield burst | `G` |
| Cycle target | `Tab` |
| Cycle camera | `C` |
| Pause | `P` or `Esc` |

Gamepads are supported through the Gamepad API (sticks, triggers and face buttons).

### Touch (landscape)

- **Left thumb zone** — flight stick, with the throttle lever just above it.
- **Right cluster** — `TGT`, `MSL` (hold to lock), `ION` (hold to charge), `FLR`, `AB`, `AEGIS`, `CANNON` (hold to fire).
- **Left-handed layout** mirrors stick and throttle to the right and the action cluster to the left; button scale, deadzone and sensitivity live in Settings.

## Campaign and unlocks

| Operation | Theatre | Weather | First clear unlocks |
| --- | --- | --- | --- |
| 01 Redline | Veyra Expanse / western cloud shelf | Clear | Swarm Rack + Twin Feed |
| 02 Cloudbreak | Aerie Transit Platform / storm cell BR-07 | Cumulonimbus | Hammer Pair + Long Burn |
| 03 Ion Divide | Veyra Front / Storm Harvest Rig THETA | Ion storm | Aegis Weave |
| 04 Black Zenith | Eclipse front / SOVEREIGN dreadnought | Eclipse | Seeker Array |

Missions unlock in order. Difficulty can be changed from the briefing or in flight: **Cadet** (0.8× score), **Pilot** (1.0×) and **Ace** (1.4×).

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15.5 (App Router, static export-compatible client game) |
| UI | React 19.3, hand-written CSS design system, Zustand 5.1 |
| 3D | Three.js 0.187 directly (no R3F), custom render/HUD pipeline |
| Language | TypeScript 5.9 (strict) |
| Unit tests | Vitest 3.2 (6 files, 54 tests) |
| End-to-end | Playwright 1.66 across desktop, mobile landscape, compact landscape and portrait projects |
| Offline | Hand-written service worker + web app manifest + generated PNG icons |

## Getting started

Requires Node.js 22+.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Local development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build (`next start -p 3100` to pick a port) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit suite |
| `npm run e2e` | Playwright suite (run `npm run build` first) |
| `npm run e2e:install` | Install the Playwright Chromium shell |
| `npm run shots` | Capture `docs/screenshots/*` and `public/og.png` from a running production server |
| `npm run verify` | Typecheck, unit tests and production build |

### End-to-end tests

The Playwright config starts `next start` on port 3100 (or reuses a running server) and points headless Chromium at ANGLE's SwiftShader backend so WebGL2 works without a GPU.

```bash
npm run build
npx playwright install chromium
npm run e2e
```

Projects: `desktop` (1440×900), `mobile-landscape` (844×390 @2x touch), `mobile-compact` (667×375 @2x touch) and `mobile-portrait` (390×844 @2x touch). Specs cover title/settings/campaign gating, profile persistence and reset, hangar unlocks, the live WebGL sortie (camera cycling, pause hotkey, in-flight settings, restart and abort), the PWA offline shell, touch controls, stick/throttle/button input, handedness mirroring, button scaling and the portrait rotate lock.

> Software WebGL is slow on CPU-only machines, so the suite seeds a `performance`-quality profile for flight tests and uses generous timeouts.

## Project layout

```text
src/
  app/                 App Router layout, page, manifest, global CSS
  components/          Title, Campaign, Hangar, Brief, Debrief, GameView, TouchControls, Settings
  state/store.ts       Zustand app store: screens, profile, loadout, debrief
  game/
    core/              Shared math and types
    flight/            Fixed-step flight model
    combat/            Weapons, projectiles, missiles, lock tracking, damage
    ai/                Enemy finite-state machine and tactics
    mission/           Mission definitions and wave director
    sim/               Deterministic Simulation (emits SimEvent[])
    state/             Versioned profile, unlocks and settings
    render/            Models, materials, MFD textures, effects, canvas HUD
    world/             Procedural environment, sky, clouds, structures
    audio/             Web Audio synthesis
    input/             Keyboard, mouse, gamepad and virtual touch bus
    game.ts            Runtime binding Simulation to Three.js, HUD, audio and input
e2e/                   Playwright specs and helpers
scripts/               Icon generator and screenshot capture
public/                Service worker, generated icons, social card
docs/                  Screenshots and notes
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the simulation/render split, flight conventions and combat formulas, [CHANGELOG.md](CHANGELOG.md) for the build history, [docs/TESTING.md](docs/TESTING.md) for the test layout and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting notes. Contributions are welcome; read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## Design principles

1. **Simulation never imports rendering.** `Simulation` is pure TypeScript and deterministic; it emits typed events that `Game` translates into meshes, particles, HUD callouts and sound.
2. **No runtime asset requests.** Geometry is built from primitives, textures are painted onto canvases, audio is synthesised, icons are encoded by a dependency-free PNG writer.
3. **Mobile is not a port.** Touch input feeds the same flight model through a dedicated virtual bus, with layouts tuned for 844×390, 667×375 and portrait lock.
4. **Progress is never lost.** Stored profiles are sanitised field by field, unlocks are re-derived from completed missions, and unknown future fields are tolerated.

## Deployment

The project deploys to Vercel with zero configuration. `next.config.ts` only enables standalone output when `BUILD_STANDALONE=1`, so both `next start` and Vercel builds work. Response headers, caching rules, service worker releases and the post-deploy checklist are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```bash
vercel --prod
```

## License

[MIT](LICENSE) © devtechedge
