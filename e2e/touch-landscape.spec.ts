import { test, expect, type Page } from "@playwright/test";
import { bootGame, fastGraphics, openTitle, readCanvases, rectOf } from "./helpers";

function project(): string {
  return test.info().project.name;
}

const isLandscapeTouch = () => project() === "mobile-landscape" || project() === "mobile-compact";

async function dispatchPointer(
  page: Page,
  selector: string,
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
  init: { x: number; y: number; pointerId?: number },
): Promise<void> {
  await page.evaluate(
    ({ selector, type, init }) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) throw new Error(`missing ${selector}`);
      const ev = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: init.pointerId ?? 11,
        pointerType: "touch",
        isPrimary: true,
        clientX: init.x,
        clientY: init.y,
        buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
      });
      el.dispatchEvent(ev);
    },
    { selector, type, init },
  );
}

test.describe("touch landscape", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !isMobile, "touch projects only");

  test.beforeEach(() => {
    test.skip(!isLandscapeTouch(), "landscape touch projects only");
  });

  test("title fits the landscape viewport with every CTA on screen", async ({ page }) => {
    await openTitle(page);
    const vw = page.viewportSize()!.width;
    const vh = page.viewportSize()!.height;

    await expect(page.locator(".title__h1")).toHaveText("IONSTORM");
    await expect(page.locator(".title__h1")).toBeVisible();
    await expect(page.locator(".title__tag")).toBeInViewport();
    await expect(page.locator(".title__ship svg")).toBeVisible();

    // No horizontal overflow from the compact two-column layout.
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(vw + 1);

    // Every action button is fully inside the viewport and comfortable to tap.
    for (const name of [/Launch campaign/i, "Hangar", "Settings"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box, `button ${name}`).not.toBeNull();
      expect(box!.x, `${name} left`).toBeGreaterThanOrEqual(0);
      expect(box!.y, `${name} top`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${name} right`).toBeLessThanOrEqual(vw + 1);
      expect(box!.y + box!.height, `${name} bottom`).toBeLessThanOrEqual(vh + 1);
      expect(box!.height, `${name} tap height`).toBeGreaterThanOrEqual(36);
    }

    // The ship lives in the right-hand column, the copy in the left.
    const ship = await rectOf(page, ".title__ship");
    const heading = await rectOf(page, ".title__h1");
    expect(ship.left).toBeGreaterThan(heading.left);
    expect(ship.height).toBeGreaterThan(vh * 0.5);
  });

  test("sortie renders touch controls and a full-bleed WebGL cockpit", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    const vw = page.viewportSize()!.width;
    const vh = page.viewportSize()!.height;

    await fastGraphics(page);
    await bootGame(page);

    // The scene renders at 1x in performance quality; the HUD stays at 2x DPR.
    await page.waitForFunction(
      ([w, h]) => {
        const c = document.querySelector<HTMLCanvasElement>("canvas.scene");
        const hud = document.querySelector<HTMLCanvasElement>("canvas.hud");
        return (
          !!c && !!hud && c.width === w && c.height === h && hud.width === w * 2 && hud.height === h * 2
        );
      },
      [vw, vh],
      { timeout: 30_000 },
    );
    const canvases = await readCanvases(page);
    expect(canvases.webgl2).toBe(true);
    expect(canvases.css).toEqual([vw, vh]);
    expect(canvases.hud).toEqual([vw * 2, vh * 2]);
    expect(canvases.scrollWidth).toBeLessThanOrEqual(vw);

    // Touch chrome replaces desktop key hints.
    const touch = page.locator(".touch");
    await expect(touch).toBeVisible();
    await expect(touch).toHaveAttribute("data-handed", "right");
    await expect(page.locator(".keyhints")).toHaveCount(0);

    // Stick, throttle and pad are all on screen and do not collide.
    const stick = await rectOf(page, ".touch__stick");
    const throttle = await rectOf(page, ".touch__throttle");
    const pad = await rectOf(page, ".touch__pad");
    for (const [name, r] of [
      ["stick", stick],
      ["throttle", throttle],
      ["pad", pad],
    ] as const) {
      expect(r.left, `${name} left`).toBeGreaterThanOrEqual(-1);
      expect(r.top, `${name} top`).toBeGreaterThanOrEqual(-1);
      expect(r.right, `${name} right`).toBeLessThanOrEqual(vw + 1);
      expect(r.bottom, `${name} bottom`).toBeLessThanOrEqual(vh + 1);
    }
    // Throttle and stick share the left zone; the throttle hugs the edge and
    // stays clear of the stick base, while the action pad sits on the right.
    expect(throttle.left).toBeLessThanOrEqual(stick.left + 6);
    expect(throttle.right).toBeLessThan(stick.left + stick.width * 0.5);
    expect(stick.right).toBeLessThan(pad.left);
    expect(pad.right).toBeGreaterThan(vw * 0.8);

    // Every action button clears the 44px comfortable-touch target.
    const buttons = page.locator(".tbtn");
    const count = await buttons.count();
    expect(count).toBe(7);
    for (let i = 0; i < count; i++) {
      const b = buttons.nth(i);
      const box = (await b.boundingBox())!;
      const label = (await b.getAttribute("aria-label")) ?? `#${i}`;
      expect(box.width, `${label} width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${label} height`).toBeGreaterThanOrEqual(44);
      expect(box.x, `${label} left`).toBeGreaterThanOrEqual(0);
      expect(box.y, `${label} top`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${label} right`).toBeLessThanOrEqual(vw + 1);
      expect(box.y + box.height, `${label} bottom`).toBeLessThanOrEqual(vh + 1);
    }

    // Expected weapons and systems are present with their labels.
    for (const label of [
      "Cycle target",
      "Missile — hold to lock",
      "Ion lance — hold to charge",
      "Deploy flares",
      "Afterburner",
      "Aegis shield burst",
      "Cannon — hold to fire",
    ]) {
      await expect(page.getByRole("button", { name: label })).toBeVisible();
    }
    expect(pageErrors).toEqual([]);
  });

  test("stick, throttle and hold buttons drive the flight runtime", async ({ page }) => {
    await fastGraphics(page);
    await bootGame(page);
    await expect(page.locator(".touch")).toBeVisible();

    // --- stick: drag up-right, knob translates, release recentres ---
    const stick = await rectOf(page, ".touch__stick");
    const cx = stick.left + stick.width * 0.5;
    const cy = stick.top + stick.height * 0.5; // near the 0.62 base once clamped inside
    const knobSelector = ".touch__stick-knob";
    await dispatchPointer(page, ".touch__stick", "pointerdown", { x: cx, y: cy });
    await dispatchPointer(page, ".touch__stick", "pointermove", { x: cx + 40, y: cy - 30, pointerId: 11 });
    const dragged = await page.locator(knobSelector).evaluate((el) => (el as HTMLElement).style.transform);
    expect(dragged).toMatch(/translate3d\(/);
    expect(dragged).not.toContain("translate3d(0px, 0px, 0px)");
    await dispatchPointer(page, ".touch__stick", "pointerup", { x: cx + 40, y: cy - 30, pointerId: 11 });
    const released = await page.locator(knobSelector).evaluate((el) => (el as HTMLElement).style.transform);
    expect(released).toMatch(/^translate3d\(0px, 0px, 0(px)?\)$/);

    // --- throttle: press low on the lever, fill drops to match ---
    const thr = await rectOf(page, ".touch__throttle");
    const initialFill = await page
      .locator(".touch__throttle-fill")
      .evaluate((el) => parseFloat((el as HTMLElement).style.height));
    await dispatchPointer(page, ".touch__throttle", "pointerdown", {
      x: thr.left + thr.width * 0.5,
      y: thr.top + thr.height * 0.8,
      pointerId: 21,
    });
    const lowFill = await page
      .locator(".touch__throttle-fill")
      .evaluate((el) => parseFloat((el as HTMLElement).style.height));
    expect(lowFill).toBeCloseTo(20, 0);
    expect(lowFill).toBeLessThan(initialFill);
    await dispatchPointer(page, ".touch__throttle", "pointermove", {
      x: thr.left + thr.width * 0.5,
      y: thr.top + thr.height * 0.1,
      pointerId: 21,
    });
    const highFill = await page
      .locator(".touch__throttle-fill")
      .evaluate((el) => parseFloat((el as HTMLElement).style.height));
    expect(highFill).toBeCloseTo(90, 0);
    await dispatchPointer(page, ".touch__throttle", "pointerup", {
      x: thr.left + thr.width * 0.5,
      y: thr.top + thr.height * 0.1,
      pointerId: 21,
    });

    // --- cannon: hold shows the pressed state and releases cleanly ---
    const cannon = page.getByRole("button", { name: "Cannon — hold to fire" });
    const cb = (await cannon.boundingBox())!;
    await dispatchPointer(page, ".tbtn--cannon", "pointerdown", {
      x: cb.x + cb.width / 2,
      y: cb.y + cb.height / 2,
      pointerId: 31,
    });
    await expect(cannon).toHaveAttribute("data-down", "true");
    await page.waitForTimeout(400);
    await dispatchPointer(page, ".tbtn--cannon", "pointerup", {
      x: cb.x + cb.width / 2,
      y: cb.y + cb.height / 2,
      pointerId: 31,
    });
    await expect(cannon).toHaveAttribute("data-down", "false");

    // --- flares: tap spends one from the badge and starts the cooldown ring ---
    const flares = page.getByRole("button", { name: "Deploy flares" });
    await expect(flares.locator(".tbtn__badge")).toHaveText(/\d+/);
    const before = Number(await flares.locator(".tbtn__badge").textContent());
    expect(before).toBeGreaterThan(0);
    const fb = (await flares.boundingBox())!;
    await dispatchPointer(page, ".tbtn--flare", "pointerdown", {
      x: fb.x + fb.width / 2,
      y: fb.y + fb.height / 2,
      pointerId: 41,
    });
    await dispatchPointer(page, ".tbtn--flare", "pointerup", {
      x: fb.x + fb.width / 2,
      y: fb.y + fb.height / 2,
      pointerId: 41,
    });
    await expect(flares.locator(".tbtn__badge")).toHaveText(String(before - 1));
  });
});
