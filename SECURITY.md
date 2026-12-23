# Security policy

IONSTORM: SKYFRONT is a fully client-side game. It has no backend, no user accounts, no analytics and makes no runtime network requests beyond loading its own static assets. Progress and settings live only in the browser's `localStorage` under `ionstorm.profile`.

## Reporting a vulnerability

If you believe you have found a security issue (for example in the service worker, headers or dependency chain), please open a private GitHub security advisory on this repository rather than a public issue. Include reproduction steps and the affected browser or tooling version.

## Supply chain

- Dependencies are pinned to exact versions in `package.json` and `package-lock.json`.
- Dependabot watches npm packages and GitHub Actions weekly/monthly.
- CI runs typecheck, unit tests, a production build and the Playwright suite on every push and pull request.
- No secrets, tokens or environment credentials are required to build, test or run the game.
