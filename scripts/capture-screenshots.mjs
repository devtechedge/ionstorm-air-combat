/**
 * Captures the README / docs screenshots and the 1200x630 social card.
 *
 * Usage: start a production build (`next build && next start -p 3100`) and run
 *   node scripts/capture-screenshots.mjs
 * Override the origin with SHOT_BASE if the server runs elsewhere.
 *
 * Headless Chromium renders WebGL2 through SwiftShader, so a single frame can
 * take several seconds to capture on a CPU-only machine; timeouts are generous.
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.SHOT_BASE ?? "http://127.0.0.1:3100";
const OUT = "docs/screenshots";
const SWIFTSHADER_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE);
      if (res.status < 500) return;
    } catch {
      /* keep waiting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No server at ${BASE}`);
}

async function shot(page, name, subdir = OUT) {
  const file = path.join(subdir, name);
  const t = Date.now();
  await page.screenshot({ path: file, timeout: 180_000 });
  console.log(`  captured ${file} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
}

async function openTitle(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".title");
}

async function launchSortie(page) {
  // Dispatch through the DOM: mounting the WebGL runtime blocks the main
  // thread under SwiftShader and a normal click would wait on the first frame.
  await page.getByRole("button", { name: /Launch sortie/i }).evaluate((el) => el.click());
  await page.waitForSelector(".game");
  await page
    .waitForSelector(".loading", { state: "detached", timeout: 90_000 })
    .catch(() => {});
}

async function bootGame(page) {
  await openTitle(page);
  await page.getByRole("button", { name: "Launch campaign" }).click();
  await page.waitForSelector(".campaign");
  await page.locator(".op").first().click();
  await page.waitForSelector(".brief");
  await launchSortie(page);
}

async function touchHold(page, selector, pointerId, on) {
  await page.evaluate(
    ({ selector, pointerId, on }) => {
      const el = document.querySelector(selector);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const type = on ? "pointerdown" : "pointerup";
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId,
          pointerType: "touch",
          isPrimary: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
          buttons: on ? 1 : 0,
        }),
      );
    },
    { selector, pointerId, on },
  );
}

await mkdir(OUT, { recursive: true });
await mkdir("public", { recursive: true });
await waitForServer();

const browser = await chromium.launch({ args: SWIFTSHADER_ARGS });

/* ----------------------------- desktop ----------------------------- */
{
  console.log("desktop 1440x900");
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));

  await openTitle(page);
  await page.waitForTimeout(500);
  await shot(page, "title.png");

  await page.getByRole("button", { name: "Launch campaign" }).click();
  await page.waitForSelector(".campaign");
  await page.waitForTimeout(400);
  await shot(page, "campaign.png");

  await page.getByRole("button", { name: "Hangar", exact: true }).click();
  await page.waitForSelector(".loadout__item");
  await page.waitForTimeout(400);
  await shot(page, "hangar.png");
  await page.getByRole("button", { name: /Campaign/ }).first().click();
  await page.waitForSelector(".campaign");

  await page.locator(".op").first().click();
  await page.waitForSelector(".brief");
  await page.waitForTimeout(400);
  await shot(page, "brief.png");

  await launchSortie(page);
  await page.waitForTimeout(1500);

  // Pull the nose up briefly, then open up with the cannon.
  await page.keyboard.down("KeyS");
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyS");
  await page.waitForTimeout(500);
  await page.keyboard.down("Space");
  await page.waitForTimeout(600);
  await shot(page, "gameplay.png");
  await page.keyboard.up("Space");

  await page.keyboard.press("p");
  await page.waitForSelector('[data-testid="pause-overlay"]');
  await page.waitForTimeout(500);
  await shot(page, "pause.png");
  await page.keyboard.press("p");

  await ctx.close();
}

/* --------------------------- social card --------------------------- */
{
  console.log("og card 1200x630");
  const ctx = await browser.newContext({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);
  await openTitle(page);
  await page.addStyleTag({
    content: `
      .title__inner { padding-top: 16px; padding-bottom: 10px; gap: 24px; max-width: 1160px; }
      .title__mark { margin-bottom: 14px; }
      .title__h1 { font-size: 104px; }
      .title__tag { margin-top: 14px; font-size: 15px; }
      .title__actions { margin-top: 20px; }
      .title__meta { margin-top: 20px; padding-top: 14px; gap: 22px; }
      .title__foot { display: none; }
      .title__ship { min-height: 0; height: 540px; }
      .title__ship svg { max-height: none; }
    `,
  });
  await page.waitForTimeout(500);
  await shot(page, "og.png", "public");
  await ctx.close();
}

/* ------------------------- mobile landscape ------------------------ */
{
  console.log("mobile landscape 844x390 @2x");
  const ctx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));

  await openTitle(page);
  await page.waitForTimeout(400);
  await shot(page, "mobile-title.png");

  await bootGame(page);
  await page.waitForTimeout(1500);
  await touchHold(page, ".tbtn--cannon", 71, true);
  await page.waitForTimeout(500);
  await shot(page, "mobile-gameplay.png");
  await touchHold(page, ".tbtn--cannon", 71, false);
  await ctx.close();
}

/* ------------------------- mobile portrait ------------------------- */
{
  console.log("mobile portrait 390x844 @2x");
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);
  await bootGame(page);
  await page.waitForSelector('[data-testid="rotate-hint"]');
  await page.waitForTimeout(400);
  await shot(page, "mobile-portrait.png");
  await ctx.close();
}

/* -------------------------- mobile compact ------------------------- */
{
  console.log("mobile compact 667x375 @2x");
  const ctx = await browser.newContext({
    viewport: { width: 667, height: 375 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90_000);
  await openTitle(page);
  await page.waitForTimeout(400);
  await shot(page, "mobile-compact.png");
  await ctx.close();
}

await browser.close();
console.log("done");
