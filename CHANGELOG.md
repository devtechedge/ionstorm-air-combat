# Changelog

All notable changes to IONSTORM: SKYFRONT are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-21

First public release: four-operation campaign, procedural cockpit, mobile touch flight deck and installable offline PWA.

### Added

- **Campaign** - four operations in the Veyra Expanse: *Redline*, *Cloudbreak*, *Ion Divide* and *Black Zenith*, with objective scripting (destroy, disable, reach, protect, survive, accuracy), optional bonuses, medal thresholds and three difficulty presets.
- **Flight model** - fixed 120 Hz deterministic flight model with density-dependent lift, fly-by-wire 1 g trim, banked-lift turning, AoA stall break, G cap, VNE drag ramp and optional auto-level/turn assist.
- **Combat** - pooled cannon projectiles with heat and overheat, lock-on missiles across three racks (Standard, Swarm Rack, Hammer Pair), Ion Lance with 2.6× shield damage, spoofing flares, Aegis shield burst and afterburner lockout.
- **Enemies and boss** - six archetypes (Wisp Scout, Rake Interceptor, Lance Battery, Bulwark Fighter, Phantom Cipher, Aegis Guardian) driven by a patrol/approach/attack/evade/regroup/retreat state machine, plus the multi-phase SOVEREIGN dreadnought with destructible pods and radial fire.
- **Procedural 3D** - VX-9 Wraith and enemy meshes, megastructures, sky shader, cloud ocean, ringed planet, storm cells and lightning; first-person cockpit with self-lit dash and live radar, systems and weapons MFD textures.
- **HUD** - pitch ladder, boresight, gun solution, target brackets with collision-avoiding labels, off-screen arrows, radar, objective tracker, kill feed, damage indicators and boss health.
- **Procedural audio** - Web Audio engine, afterburner, wind, weapons, lock tone, ion whine, explosions, radio chatter and an adaptive ambient score per weather system.
- **Input** - keyboard, mouse, gamepad and touch through one unified input frame, including a virtual stick, throttle lever, hold buttons and target cycling.
- **Mobile flight deck** - landscape touch layout for 844×390 and 667×375 viewports, handedness mirroring, adjustable deadzone, sensitivity and button scale, HUD badges polled from the live runtime, compact landscape title and a portrait rotate guard.
- **Progression** - versioned profile (v3) with safe v1–v3 migration, unlocks for racks and airframe upgrades (Twin Feed, Long Burn, Aegis Weave, Seeker Array), XP ranks, credits and debrief breakdown.
- **Screens** - title, campaign, hangar, briefing, live sortie with pause/settings overlays, and debrief.
- **PWA** - hand-written service worker (network-first shell, cache-first hashed assets, stale-while-revalidate rest), install manifest, procedurally encoded PNG icons and social card.
- **Quality** - 54 Vitest unit tests, Playwright end-to-end suite across desktop, mobile landscape, compact landscape and portrait projects, screenshot capture script, GitHub Actions CI and Dependabot.

### Changed

- Standalone Next.js output is now opt-in with `BUILD_STANDALONE=1`, so `next start` and Vercel builds work without configuration.
- The desktop key hints moved under the mission tag so they no longer cover the weapons MFD.
- Radar and status blocks now share the same bottom offset, keeping the range label inside the HUD on short viewports.

### Fixed

- Player and allied aircraft are treated as one friendly coalition for targeting and damage.
- The on-screen throttle lever reports its axis through the same input frame as keyboard and gamepad.
- Closing a sortie (abort or restart) no longer surfaces unhandled `AudioContext` promise rejections.
- Mobile landscape title, mission tag and portrait gameplay no longer clip or overflow.
