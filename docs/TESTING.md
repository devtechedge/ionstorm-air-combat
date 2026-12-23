# Testing

IONSTORM: SKYFRONT is verified at three layers: a Node unit suite for the deterministic core, a Playwright suite against the production build for the shell and cockpit, and a screenshot pass for visual review.

## Commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` across `src/`, `e2e/` and `playwright.config.ts` |
| `npm test` | Vitest: 6 files, 54 tests, no browser needed |
| `npm run build` | Production Next.js build (also typechecks the app) |
| `npm run e2e` | Playwright: 4 projects, 18 specs (22 executed, the rest skip per project) |
| `npm run e2e -- --project=desktop` | One project at a time |
| `npm run e2e -- -g "rotate prompt"` | One test by title |
| `E2E_BASE_URL=https://ionstorm-air-combat.vercel.app npm run e2e` | Run against a live deployment instead of starting a local server |
| `npm run shots` | Re-capture README screenshots and `public/og.png` from a running server |
| `npm run verify` | Typecheck, unit tests and production build in one go |

## Unit suite (Vitest)

The unit tests import the simulation modules directly; none of them need a DOM or WebGL.

| File | Focus |
| --- | --- |
| `flightModel.test.ts` | Trim toward 1 g, banked-lift turning, stall, VNE, G cap, control authority |
| `combat.test.ts` | Damage funnel, shield multipliers, Aegis absorption, swept hits, lock tracking, flares |
| `enemyAI.test.ts` | Enemy state transitions and archetype behaviour |
| `director.test.ts` | Wave triggers, objective updates and mission completion |
| `profile.test.ts` | v1–v3 migration, field sanitisation, unlocks, scoring and ranks |
| `simulation.test.ts` | Deterministic fixed-step scenarios and event emission |

## End-to-end suite (Playwright)

`playwright.config.ts` boots `next start` on port 3100 (or reuses an existing server outside CI) and runs headless Chromium with ANGLE's SwiftShader backend so WebGL2 works on machines without a GPU.

| Project | Viewport | Specs that run |
| --- | --- | --- |
| `desktop` | 1440×900, DPR 1 | `shell`, `sortie`, `pwa`, `seo` (11 tests) |
| `mobile-landscape` | 844×390, DPR 2, touch | `touch-landscape`, `touch-hud` (4 tests) |
| `mobile-compact` | 667×375, DPR 2, touch | `touch-landscape`, `touch-hud` (5 tests) |
| `mobile-portrait` | 390×844, DPR 2, touch | `touch-portrait` (2 tests) |

What the specs cover:

- **`shell.spec.ts`** — title copy and primary actions, settings overlay, campaign gating and briefing difficulty, settings persistence across reload and two-step reset, hangar lock states and rack persistence.
- **`sortie.spec.ts`** — WebGL2 cockpit boot, canvas backing stores, key hints placement, camera cycling, pause hotkey, in-flight settings, abort, and restart with a fresh runtime. Page errors must stay empty, including after `AudioContext` shutdown.
- **`pwa.spec.ts`** — service worker registration, asset cache warming on a second visit, and an offline reload served from cache.
- **`seo.spec.ts`** — `robots.txt`, `sitemap.xml`, the install manifest and its PNG icons, the social card, the branded 404 page, and the service worker and security response headers.
- **`touch-landscape.spec.ts`** — compact landscape title, full-bleed canvases at 1× scene / 2× HUD, stick/throttle/pad geometry, 44 px touch targets, pointer-driven stick and throttle, hold buttons and flare counter.
- **`touch-hud.spec.ts`** — pause overlay, left-handed mirroring, button scale persistence, abort, and compact 667×375 campaign and brief overflow checks.
- **`touch-portrait.spec.ts`** — portrait title fit, rotate guard replacing pause, orientation unlock to landscape, and re-lock when rotated back.

### Software WebGL is slow

Headless Chromium renders WebGL2 on the CPU. A single frame can take seconds, and mounting the WebGL runtime can block the main thread long enough that a normal Playwright click times out. Two conventions keep the suite stable:

- Flight tests seed a `performance`-quality profile through `fastGraphics(page)` in `e2e/helpers.ts`.
- Launch buttons are clicked via `element.click()` inside `page.evaluate`, then the test waits for the `.loading` overlay to detach.

Timeouts are generous (240 s per test, 45 s per action, 60 s for the title shell to boot). The whole suite takes several minutes on a CPU-only machine and under a minute on a GPU-backed runner.

### Service worker in tests

Shell and sortie specs run with `serviceWorkers: "block"` so navigation timing stays predictable. Only `pwa.spec.ts` opts back in with `serviceWorkers: "allow"`.

## Screenshots

`scripts/capture-screenshots.mjs` drives a running production server and writes:

- `docs/screenshots/title.png`, `campaign.png`, `hangar.png`, `brief.png`, `gameplay.png`, `pause.png` at 1440×900
- `docs/screenshots/mobile-title.png`, `mobile-gameplay.png` at 844×390 @2x
- `docs/screenshots/mobile-compact.png` at 667×375 @2x
- `docs/screenshots/mobile-portrait.png` at 390×844 @2x
- `public/og.png` at 1200×630

```bash
npm run build
npm run start -- -p 3100
npm run shots
```

Set `SHOT_BASE` to point the script at another origin.

## Manual smoke checklist

Before a release, also check by hand:

1. Install the PWA from the browser prompt, launch it standalone and play offline.
2. Fly with a gamepad (sticks, triggers, face buttons) and with mouse wheel throttle.
3. Rotate a real phone between portrait and landscape mid-sortie.
4. Toggle each render quality preset and confirm the scene backing store changes.
5. Complete Redline, check the debrief, then confirm Cloudbreak unlocks with the Swarm Rack and Twin Feed.
