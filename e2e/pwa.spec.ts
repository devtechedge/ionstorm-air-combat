import { test, expect } from "@playwright/test";
import { openTitle } from "./helpers";

test.describe("desktop PWA", () => {
  test.use({ serviceWorkers: "allow" });
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("service worker caches the app shell for offline play", async ({ page, context }) => {
    test.setTimeout(420_000);
    await openTitle(page);

    // Registration is best-effort and kicks in after the load event.
    await page.waitForFunction(
      async () => {
        if (!("serviceWorker" in navigator)) return false;
        const reg = await navigator.serviceWorker.getRegistration("/");
        return !!reg?.active;
      },
      undefined,
      { timeout: 45_000 },
    );
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
      timeout: 45_000,
    });

    // Second online visit is served through the worker, filling the asset cache.
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await expect(page.locator(".title")).toBeVisible({ timeout: 90_000 });

    const warmed = await page.evaluate(async () => {
      const keys = await caches.keys();
      const assets = keys.find((k) => k.endsWith("-assets"));
      return assets ? (await (await caches.open(assets)).keys()).length : 0;
    });
    expect(warmed).toBeGreaterThan(3);

    // Go offline: navigation falls back to the cached shell, hashed assets come from cache.
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await expect(page.locator(".title")).toBeVisible({ timeout: 90_000 });
    await expect(page.locator(".title__h1")).toHaveText("IONSTORM");
    await expect(page.getByRole("button", { name: /Launch campaign/i })).toBeVisible();
    await context.setOffline(false);
  });
});
