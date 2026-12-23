# Contributing to IONSTORM: SKYFRONT

Thanks for taking a look at the cockpit. This is a small, self-contained browser game, so contributions stay focused on three things: a deterministic simulation, a procedural render stack and a mobile-first UI.

## Getting set up

```bash
nvm use            # Node 22 (.nvmrc)
npm install
npm run dev        # http://localhost:3000
```

Before opening a pull request, run:

```bash
npm run verify     # typecheck + Vitest + production build
npm run e2e        # Playwright suite against the production build
```

See [docs/TESTING.md](docs/TESTING.md) for the test layout and headless WebGL notes.

## Ground rules

1. **Simulation never imports rendering.** `src/game/sim`, `src/game/flight`, `src/game/combat`, `src/game/ai`, `src/game/mission` and `src/game/state` must not touch the DOM, Three.js renderers or Web Audio. They emit `SimEvent`s and let `src/game/game.ts` translate them.
2. **No runtime assets.** Every mesh, texture, sound and icon is generated in code. Do not add binary art, audio files, web fonts or CDN requests.
3. **Mobile is not a port.** Touch controls share the same `FlightInput` as keyboard, mouse and gamepad. Check your change at 844×390, 667×375 and 390×844, including handedness mirroring.
4. **Fixed step stays fixed.** Gameplay runs at 120 Hz. Do not make physics or AI depend on frame time.
5. **Profiles never break.** Bump `PROFILE_VERSION` and add a migration path in `src/game/state/profile.ts` when the stored shape changes.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(scope):`, `fix(scope):`, `test(scope):`, `docs:`, `chore:`.
- Keep each commit to one concern, and say what changed and why.
- Describe how you verified the change (commands and, for UI changes, viewports tested).
- Include a screenshot or short recording for HUD, cockpit or touch layout changes.

## Reporting bugs

Open an issue with the browser and device, steps to reproduce and any console errors. For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

By contributing you agree that your changes are released under the [MIT License](LICENSE).
