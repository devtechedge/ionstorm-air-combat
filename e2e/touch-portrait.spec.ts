import { test, expect } from "@playwright/test";
import { fastGraphics, openBrief, openTitle, readCanvases } from "./helpers";

function project(): string {
  return test.info().project.name;
}

test.describe("touch portrait", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !isMobile, "touch projects only");

  test.beforeEach(() => {
    test.skip(project() !== "mobile-portrait", "portrait project only");
  });

  test("title stays inside the portrait viewport and the CTA is reachable", async ({ page }) => {
    const vw = page.viewportSize()!.width;
    await openTitle(page);
    await expect(page.locator(".title__h1")).toHaveText("IONSTORM");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw + 1);
    const cta = page.getByRole("button", { name: /Launch campaign/i });
    await cta.scrollIntoViewIfNeeded();
    await expect(cta).toBeInViewport();
    const box = (await cta.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
  });

  test("portrait sortie locks behind a rotate prompt and unlocks in landscape", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await fastGraphics(page);
    await openTitle(page);
    await openBrief(page);
    // Launching boots the WebGL runtime and blocks the main thread under
    // software rendering, so dispatch the click directly through the DOM.
    const launch = page.getByRole("button", { name: /Launch sortie/i });
    await launch.scrollIntoViewIfNeeded();
    await launch.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(page.getByTestId("game")).toBeVisible();
    await expect(page.locator(".loading")).toHaveCount(0, { timeout: 90_000 });

    // Held upright: rotate prompt replaces pause, the sortie stays frozen.
    const rotate = page.getByTestId("rotate-hint");
    await expect(rotate).toBeVisible();
    await expect(rotate.getByRole("heading", { name: /Rotate to landscape/i })).toBeVisible();
    await expect(page.getByTestId("pause-overlay")).toHaveCount(0);
    // The HUD pause hotkey is ignored while locked in portrait.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "p", code: "KeyP", bubbles: true }));
    });
    // Let the render loop sample the key press before the orientation changes,
    // so the edge is rejected by the portrait lock rather than replayed later.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await expect(page.getByTestId("pause-overlay")).toHaveCount(0);

    // Turn the phone sideways: prompt clears and touch flight controls appear.
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(rotate).toHaveCount(0);
    await expect(page.locator(".touch")).toBeVisible();
    await expect(page.locator(".touch__pad")).toBeVisible();
    await page.waitForFunction(
      () => {
        const c = document.querySelector<HTMLCanvasElement>("canvas.scene");
        const hud = document.querySelector<HTMLCanvasElement>("canvas.hud");
        return (
          !!c && !!hud && c.width === 844 && c.height === 390 && hud.width === 1688 && hud.height === 780
        );
      },
      undefined,
      { timeout: 30_000 },
    );
    const landscape = await readCanvases(page);
    expect(landscape.css).toEqual([844, 390]);
    expect(landscape.scrollWidth).toBeLessThanOrEqual(844);

    // The sortie is playable now: pause opens normally and resumes.
    await page.getByTestId("pause-btn").tap();
    await expect(page.getByTestId("pause-overlay")).toBeVisible();
    await page.getByTestId("resume-btn").tap();
    await expect(page.getByTestId("pause-overlay")).toHaveCount(0);

    // Turn it upright again: the lock returns.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rotate).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
