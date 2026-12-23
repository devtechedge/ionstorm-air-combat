import { test, expect } from "@playwright/test";
import { bootGame, fastGraphics, openTitle, rectOf } from "./helpers";

function project(): string {
  return test.info().project.name;
}

const isLandscapeTouch = () => project() === "mobile-landscape" || project() === "mobile-compact";
const isCompact = () => project() === "mobile-compact";

test.describe("touch landscape", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !isMobile, "touch projects only");

  test.beforeEach(() => {
    test.skip(!isLandscapeTouch(), "landscape touch projects only");
  });

  test("pause, handedness mirror and button scale work from the touch HUD", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    const vw = page.viewportSize()!.width;

    await fastGraphics(page);
    await bootGame(page);
    const touch = page.locator(".touch");
    await expect(touch).toBeVisible();

    // Right-handed default: stick left, pad right.
    const rightStick = await rectOf(page, ".touch__stick");
    const rightPad = await rectOf(page, ".touch__pad");
    expect(rightStick.left).toBeLessThan(rightPad.left);

    // Pause with the HUD button.
    await page.getByTestId("pause-btn").tap();
    const pause = page.getByTestId("pause-overlay");
    await expect(pause).toBeVisible();

    // Open in-flight settings and switch to left-handed with a larger button cluster.
    await pause.getByRole("button", { name: /Settings/ }).tap();
    await pause.getByRole("group", { name: "Handedness" }).getByRole("button", { name: "Left" }).tap();
    await expect(pause.getByRole("group", { name: "Handedness" }).getByRole("button", { name: "Left" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await pause.locator("#set-scale").fill("1.15");
    await expect(pause.locator("#set-scale")).toHaveValue("1.15");

    await pause.getByRole("button", { name: /Back to pause/ }).tap();
    await pause.getByTestId("resume-btn").tap();
    await expect(pause).toHaveCount(0);

    // The live HUD mirrors immediately and picks up the new scale.
    await expect(touch).toHaveAttribute("data-handed", "left");
    await expect(touch).toHaveAttribute("style", /--btn-scale:\s*1\.15/);
    const leftStick = await rectOf(page, ".touch__stick");
    const leftPad = await rectOf(page, ".touch__pad");
    expect(leftStick.left).toBeGreaterThan(leftPad.left);
    expect(leftStick.left).toBeGreaterThan(vw * 0.5);
    expect(leftStick.right).toBeLessThanOrEqual(vw + 1);
    // Scaled pad stays on-screen (transform-origin flips to bottom-left when mirrored).
    expect(leftPad.left).toBeGreaterThanOrEqual(-1);
    expect(leftPad.bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    for (let i = 0; i < 7; i++) {
      const box = (await page.locator(".tbtn").nth(i).boundingBox())!;
      expect(box.x, `btn ${i} left`).toBeGreaterThanOrEqual(-1);
      expect(box.y + box.height, `btn ${i} bottom`).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    }

    // Settings persisted on device.
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("ionstorm.profile") || "{}"));
    expect(stored.settings.handedness).toBe("left");
    expect(stored.settings.buttonScale).toBeCloseTo(1.15, 2);

    // Abort from the pause menu lands back on the campaign screen.
    await page.getByTestId("pause-btn").tap();
    await pause.getByRole("button", { name: /Abort to campaign/ }).tap();
    await expect(page.locator(".campaign")).toBeVisible();
    await expect(page.getByTestId("game")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("compact landscape campaign and brief stay inside the viewport", async ({ page }) => {
    test.skip(!isCompact(), "compact project only");
    const vw = page.viewportSize()!.width;
    const vh = page.viewportSize()!.height;

    await fastGraphics(page);
    await openTitle(page);
    await page.getByRole("button", { name: /Launch campaign/i }).tap();
    await expect(page.locator(".campaign")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw + 1);
    // Page scrolls vertically if needed, never sideways.
    const firstOp = page.locator(".op").first();
    await firstOp.scrollIntoViewIfNeeded();
    await firstOp.tap();
    await expect(page.locator(".brief")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw + 1);

    // Scroll to the launch button and start the sortie.
    const launch = page.getByRole("button", { name: /Launch sortie/i });
    await launch.scrollIntoViewIfNeeded();
    const box = (await launch.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(vh + 1);
    await launch.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(page.getByTestId("game")).toBeVisible();
    await expect(page.locator(".loading")).toHaveCount(0, { timeout: 90_000 });
    await expect(page.locator(".touch")).toBeVisible();
  });
});
