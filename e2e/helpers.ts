import { expect, type Page } from "@playwright/test";

export const PROFILE_KEY = "ionstorm.profile";

export async function openTitle(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // The app shell is loaded dynamically; after a WebGL-heavy test the main
  // thread can still be busy under SwiftShader, so allow more than the default.
  await expect(page.locator(".title")).toBeVisible({ timeout: 60_000 });
}

export async function openCampaign(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Launch campaign/i }).click();
  await expect(page.locator(".campaign")).toBeVisible();
}

export async function openBrief(page: Page, opIndex = 0): Promise<void> {
  await openCampaign(page);
  await page.locator(".op").nth(opIndex).click();
  await expect(page.locator(".brief")).toBeVisible();
}

export async function launchSortie(page: Page): Promise<void> {
  // Launching mounts the WebGL runtime synchronously, which can block the
  // main thread for several seconds under software rendering. Dispatch the
  // click through the DOM so the action does not wait on that first frame.
  const button = page.getByRole("button", { name: /Launch sortie/i });
  await button.scrollIntoViewIfNeeded();
  await button.evaluate((el) => (el as HTMLButtonElement).click());
  await expect(page.getByTestId("game")).toBeVisible();
  // The boot overlay is removed once the WebGL runtime has started.
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 90_000 });
}

export async function bootGame(page: Page, opIndex = 0): Promise<void> {
  await openTitle(page);
  await openBrief(page, opIndex);
  await launchSortie(page);
}

export interface CanvasSummary {
  scene: [number, number];
  hud: [number, number];
  css: [number, number];
  dpr: number;
  webgl2: boolean;
  viewport: [number, number];
  scrollWidth: number;
}

/** Backing-store sizes and context state of the two cockpit canvases. */
export async function readCanvases(page: Page): Promise<CanvasSummary> {
  return page.evaluate(() => {
    const scene = document.querySelector<HTMLCanvasElement>("canvas.scene")!;
    const hud = document.querySelector<HTMLCanvasElement>("canvas.hud")!;
    const srect = scene.getBoundingClientRect();
    let webgl2 = false;
    try {
      webgl2 = !!scene.getContext("webgl2");
    } catch {
      webgl2 = false;
    }
    return {
      scene: [scene.width, scene.height],
      hud: [hud.width, hud.height],
      css: [Math.round(srect.width), Math.round(srect.height)],
      dpr: window.devicePixelRatio || 1,
      webgl2,
      viewport: [window.innerWidth, window.innerHeight],
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** Bounding box of the first element matching a selector, in viewport space. */
export async function rectOf(page: Page, selector: string): Promise<Rect> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);
  return {
    left: box.x,
    top: box.y,
    right: box.x + box.width,
    bottom: box.y + box.height,
    width: box.width,
    height: box.height,
  };
}

export async function storedProfile<T = Record<string, unknown>>(page: Page): Promise<T> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, PROFILE_KEY) as Promise<T>;
}

/**
 * Seeds a fresh profile with the "performance" render quality before the app
 * boots. Headless Chromium renders WebGL2 on SwiftShader, so skipping MSAA and
 * drawing the scene at 1x keeps the e2e suite usable on CPU-only machines.
 */
export async function fastGraphics(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      const key = "ionstorm.profile";
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, JSON.stringify({ version: 3, settings: { quality: "performance" } }));
    } catch {
      /* storage unavailable: the app still runs at its default quality */
    }
  });
}

