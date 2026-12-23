## Summary

<!-- What changed and why? Link related issues. -->

## Type

- [ ] Bug fix
- [ ] Feature
- [ ] Performance or rendering
- [ ] Tests
- [ ] Documentation or tooling

## Verification

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run e2e` (or the relevant `--project=...`)
- [ ] Checked on a touch viewport (844×390, 667×375, 390×844) if UI or controls changed

## Screenshots

<!-- Before/after images or a short recording for HUD, cockpit or touch layout changes. -->

## Checklist

- [ ] Simulation modules still have no DOM, renderer or audio imports
- [ ] No binary assets, web fonts or third-party runtime requests were added
- [ ] Profile shape changes bump `PROFILE_VERSION` with a migration path
- [ ] New behaviour has unit or end-to-end coverage
