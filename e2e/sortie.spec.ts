import { test, expect } from "@playwright/test";
import { bootGame, fastGraphics, readCanvases, rectOf, storedProfile } from "./helpers";

interface StoredProfile {
  settings: { music: boolean };
}

test.describe("desktop sortie", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("sortie boots the WebGL cockpit and wires camera, pause, settings and abort", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await fastGraphics(page);
    await bootGame(page);

    // Both canvases are live, WebGL2 is active and the HUD matches the viewport.
    const canvases = await readCanvases(page);
    expect(canvases.webgl2).toBe(true);
    expect(canvases.css).toEqual([1440, 900]);
    expect(canvases.viewport).toEqual([1440, 900]);
    expect(canvases.scene).toEqual([1440, 900]);
    expect(canvases.hud).toEqual([1440, 900]);
    expect(canvases.scrollWidth).toBeLessThanOrEqual(1440);

    // Desktop gets key hints and no touch chrome.
    await expect(page.locator(".touch")).toHaveCount(0);
    const hints = page.locator(".keyhints");
    await expect(hints).toBeVisible();
    await expect(hints).toContainText("WASD / Arrows fly");
    await expect(hints).toContainText("P pause");
    const hintBox = await rectOf(page, ".keyhints");
    // Tucked under the mission tag on the right, well clear of the lower-right MFD.
    expect(hintBox.right).toBeLessThanOrEqual(1440);
    expect(hintBox.right).toBeGreaterThan(1150);
    expect(hintBox.top).toBeGreaterThan(90);
    expect(hintBox.bottom).toBeLessThan(430);

    // Mission tag and pause/camera chrome are on screen.
    await expect(page.locator(".game__mission")).toContainText("Redline");
    await expect(page.getByTestId("pause-btn")).toBeVisible();

    // Fly a short burst: fire the cannon while pulling up, then level out.
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyS");
    await page.waitForTimeout(1200);
    await page.keyboard.up("KeyS");
    await page.keyboard.up("Space");

    // Camera cycles Cockpit -> Chase -> Wing -> Tactical -> Cockpit.
    const camBtn = page.getByRole("button", { name: /Cycle camera/ });
    await expect(camBtn).toHaveAccessibleName(/currently Cockpit/);
    await camBtn.click();
    await expect(camBtn).toHaveAccessibleName(/currently Chase/);
    await camBtn.click();
    await expect(camBtn).toHaveAccessibleName(/currently Wing/);
    await camBtn.click();
    await expect(camBtn).toHaveAccessibleName(/currently Tactical/);
    await camBtn.click();
    await expect(camBtn).toHaveAccessibleName(/currently Cockpit/);

    // Pause hotkey opens the pause overlay.
    await page.keyboard.press("p");
    const pause = page.getByTestId("pause-overlay");
    await expect(pause).toBeVisible();
    await expect(pause.getByRole("heading", { name: /Redline/i })).toBeVisible();
    await expect(pause.getByTestId("resume-btn")).toBeFocused();

    // In-flight settings: toggling music updates the live profile immediately.
    await pause.getByRole("button", { name: /Settings/ }).click();
    await expect(pause.getByRole("heading", { name: "Settings" })).toBeVisible();
    const music = pause.getByRole("switch", { name: "Music" });
    const wasOn = (await music.getAttribute("aria-checked")) === "true";
    await music.click();
    await expect(music).toHaveAttribute("aria-checked", wasOn ? "false" : "true");
    const live = await storedProfile<StoredProfile>(page);
    expect(live.settings.music).toBe(!wasOn);

    // Back to pause, resume with the hotkey, then pause again and abort.
    await pause.getByRole("button", { name: /Back to pause/ }).click();
    await expect(pause.getByTestId("resume-btn")).toBeVisible();
    await page.keyboard.press("p");
    await expect(pause).toHaveCount(0);
    await page.keyboard.press("p");
    await expect(pause).toBeVisible();
    await pause.getByRole("button", { name: /Abort to campaign/ }).click();
    await expect(page.locator(".campaign")).toBeVisible();
    await expect(page.getByTestId("game")).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test("pause button restarts the sortie with a fresh runtime", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await fastGraphics(page);
    await bootGame(page);
    await page.getByTestId("pause-btn").click();
    const pause = page.getByTestId("pause-overlay");
    await expect(pause).toBeVisible();
    await pause.getByRole("button", { name: /Restart sortie/ }).click();

    // A restart remounts GameView: the pause overlay disappears and a new WebGL canvas mounts.
    await expect(pause).toHaveCount(0);
    await expect(page.locator(".loading")).toHaveCount(0, { timeout: 60_000 });
    const canvases = await readCanvases(page);
    expect(canvases.webgl2).toBe(true);
    expect(canvases.css).toEqual([1440, 900]);
    expect(pageErrors).toEqual([]);
  });
});
