# Deployment

IONSTORM: SKYFRONT is a static-friendly Next.js App Router app with no backend, database or runtime secrets. It deploys to Vercel with zero configuration.

## Vercel

| Setting | Value |
| --- | --- |
| Framework preset | Next.js |
| Build command | `npm run build` |
| Install command | `npm install` |
| Node.js | 22.x |
| Output | Next.js default (standalone output only when `BUILD_STANDALONE=1`) |
| Environment | `NEXT_PUBLIC_SITE_URL` (optional, defaults to the production alias) |

```bash
vercel link --project ionstorm-air-combat
vercel --prod
```

`NEXT_PUBLIC_SITE_URL` feeds canonical metadata, Open Graph URLs, `robots.txt` and `sitemap.xml`. Set it when the site is served from a custom domain; otherwise the default `https://ionstorm-air-combat.vercel.app` is used.

## Headers and caching

`next.config.ts` sets:

- `/sw.js` - `Cache-Control: max-age=0, must-revalidate` and `Service-Worker-Allowed: /`, so a new worker takes over as soon as the page reloads.
- `/manifest.webmanifest` - `Cache-Control: public, max-age=3600`.
- Security headers on every route: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` (camera, microphone and geolocation disabled).

Hashed `/_next/static/*` files are immutable and cached for a year by Next.js. The service worker caches them cache-first and bumps its cache name when the shell changes.

## Service worker releases

When the cached shell changes materially, bump `VERSION` in `public/sw.js`. Old `ionstorm-*` caches are pruned in the `activate` handler, and clients are claimed immediately.

## Standalone builds

`next start` is the default server. To produce a self-contained server bundle instead:

```bash
BUILD_STANDALONE=1 npm run build
node .next/standalone/server.js
```

## Post-deploy verification

1. `GET /` returns 200 and the HTML contains the IONSTORM title and Open Graph tags.
2. `GET /robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/sw.js` and `/og.png` all return 200.
3. `/sw.js` responds with `Cache-Control: max-age=0, must-revalidate`.
4. `/manifest.webmanifest` lists the 192, 512 and maskable icons.
5. The title screen renders, a sortie boots the WebGL cockpit, and DevTools shows no requests to third-party origins.
6. A second load registers the service worker; going offline and reloading still shows the title screen.

`e2e/seo.spec.ts` and `e2e/pwa.spec.ts` automate the first four checks against any origin passed as `E2E_BASE_URL`.
