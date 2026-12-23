import { test, expect } from "@playwright/test";
import { openCampaign, openTitle, storedProfile } from "./helpers";

interface StoredProfile {
  version: number;
  xp: number;
  settings: { difficulty: string; invertPitch: boolean; quality: string; music: boolean };
  loadout: { missiles: string; upgrade: string };
  unlocks: string[];
}

test.describe("desktop shell", () => {
  // Skip the service worker here so navigation timing stays predictable on
  // slow CI machines; e2e/pwa.spec.ts opts back in to test offline play.
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("title screen presents the pitch, pilot record and settings overlay", async ({ page }) => {
    await openTitle(page);

    await expect(page.locator(".title__h1")).toHaveText("IONSTORM");
    await expect(page.locator(".title__h2")).toHaveText("SKYFRONT");
    await expect(page.locator(".title__tag")).toContainText("Own the storm. Break the formation.");
    await expect(page.locator(".title__ship svg")).toBeVisible();
    await expect(page.locator(".title__stat")).toHaveCount(4);
    await expect(page.locator(".title__foot")).toContainText("Procedural WebGL2");

    // Every primary action fits inside a 1440x900 viewport.
    for (const name of [/Launch campaign/i, "Hangar", "Settings"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box, `button ${name}`).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(900);
    }

    // Settings overlay opens from the title and closes with Escape.
    await page.getByRole("button", { name: "Settings" }).click();
    const overlay = page.getByTestId("settings-overlay");
    await expect(overlay).toBeVisible();
    await expect(overlay.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(overlay.getByRole("switch", { name: "Sound effects" })).toBeVisible();
    await expect(overlay.getByRole("group", { name: "Difficulty" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
  });

  test("campaign gates later operations and the brief exposes mission intel", async ({ page }) => {
    await openTitle(page);
    await openCampaign(page);

    const ops = page.locator(".op");
    await expect(ops).toHaveCount(4);
    await expect(ops.nth(0)).toBeEnabled();
    for (let i = 1; i < 4; i++) {
      await expect(ops.nth(i)).toBeDisabled();
      await expect(ops.nth(i)).toContainText("LOCKED");
    }

    await ops.nth(0).click();
    await expect(page.locator(".brief")).toBeVisible();
    await expect(page.locator(".brief__title")).toContainText("Redline");
    await expect(page.locator(".diff button")).toHaveCount(3);

    // Ace difficulty is selected in the brief and persisted straight away.
    await page.locator(".diff").getByRole("button", { name: "Ace" }).click();
    await expect(page.locator(".diff").getByRole("button", { name: "Ace" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const profile = await storedProfile<StoredProfile>(page);
    expect(profile.settings.difficulty).toBe("ace");

    // Back returns to the campaign list with the selection intact.
    await page.getByRole("button", { name: /Campaign/ }).first().click();
    await expect(page.locator(".campaign")).toBeVisible();
  });

  test("settings persist across reloads and reset requires confirmation", async ({ page }) => {
    await openTitle(page);
    await page.getByRole("button", { name: "Settings" }).click();
    const overlay = page.getByTestId("settings-overlay");

    await overlay.getByRole("group", { name: "Difficulty" }).getByRole("button", { name: "Ace" }).click();
    await overlay.getByRole("switch", { name: "Invert pitch" }).click();
    await overlay.getByRole("group", { name: "Render quality" }).getByRole("button", { name: "Fast" }).click();
    await overlay.getByRole("switch", { name: "Music" }).click();
    await overlay.locator("#set-sens").fill("1.35");

    const saved = await storedProfile<StoredProfile>(page);
    expect(saved.settings.difficulty).toBe("ace");
    expect(saved.settings.invertPitch).toBe(true);
    expect(saved.settings.quality).toBe("performance");
    expect(saved.settings.music).toBe(false);

    // Reload: the profile is rehydrated from localStorage.
    await page.reload({ waitUntil: "domcontentloaded", timeout: 90_000 });
    await expect(page.locator(".title")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(
      overlay.getByRole("group", { name: "Difficulty" }).getByRole("button", { name: "Ace" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(overlay.getByRole("switch", { name: "Invert pitch" })).toHaveAttribute("aria-checked", "true");
    await expect(overlay.getByRole("switch", { name: "Music" })).toHaveAttribute("aria-checked", "false");
    await expect(overlay.locator("#set-sens")).toHaveValue("1.35");

    // Reset: first click arms, second click clears the stored profile.
    const reset = overlay.getByRole("button", { name: "Reset", exact: true });
    await reset.click();
    await expect(overlay.getByRole("button", { name: "Confirm reset" })).toBeVisible();
    await overlay.getByRole("button", { name: "Confirm reset" }).click();
    await expect(overlay).toHaveCount(0);
    await expect(page.locator(".title")).toBeVisible();
    const fresh = await storedProfile<StoredProfile>(page);
    expect(fresh.settings.difficulty).toBe("pilot");
    expect(fresh.settings.invertPitch).toBe(false);
    expect(fresh.settings.quality).toBe("balanced");
    expect(fresh.settings.music).toBe(true);
  });

  test("hangar gates locked loadouts on a fresh profile", async ({ page }) => {
    await openTitle(page);
    await page.getByRole("button", { name: "Hangar", exact: true }).click();

    const items = page.locator(".loadout__item");
    const swarm = items.filter({ hasText: "Swarm Rack" });
    const hammer = items.filter({ hasText: "Hammer Pair" });
    const twinFeed = items.filter({ hasText: "Twin Feed" });

    // Only the stock rack and stock airframe are available on a fresh profile.
    await expect(swarm).toBeDisabled();
    await expect(hammer).toBeDisabled();
    await expect(twinFeed).toBeDisabled();
    const stock = items.filter({ hasText: "Standard" });
    await expect(stock).toBeEnabled();
    await expect(stock).toHaveAttribute("data-active", "true");

    // Clicking a locked item must not change or write anything.
    await swarm.click({ force: true });
    const raw = await page.evaluate(() => localStorage.getItem("ionstorm.profile"));
    expect(raw).toBeNull();

    // Returning to the campaign is one click away.
    await page.getByRole("button", { name: /Campaign/ }).first().click();
    await expect(page.locator(".campaign")).toBeVisible();
  });

  test("hangar writes an unlocked rack selection to the stored profile", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "ionstorm.profile",
        JSON.stringify({ version: 3, unlocks: ["standard", "swarm"], settings: { quality: "performance" } }),
      );
    });
    await openTitle(page);
    await page.getByRole("button", { name: "Hangar", exact: true }).click();

    const items = page.locator(".loadout__item");
    const swarm = items.filter({ hasText: "Swarm Rack" });
    const stock = items.filter({ hasText: "Standard" });
    await expect(swarm).toBeEnabled();
    await expect(stock).toHaveAttribute("data-active", "true");

    await swarm.click();
    await expect(swarm).toHaveAttribute("data-active", "true");
    await expect(stock).toHaveAttribute("data-active", "false");
    const saved = await storedProfile<StoredProfile>(page);
    expect(saved.loadout.missiles).toBe("swarm");
    // Unknown/unearned items stay locked even with a seeded profile.
    await expect(items.filter({ hasText: "Twin Feed" })).toBeDisabled();
  });
});
