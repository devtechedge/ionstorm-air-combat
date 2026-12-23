import { test, expect } from "@playwright/test";

test.describe("metadata routes", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !!isMobile, "desktop project only");

  test("robots.txt and sitemap.xml describe the production origin", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain("User-Agent: *");
    expect(robotsText).toContain("Allow: /");
    expect(robotsText).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain("<urlset");
    expect(xml).toMatch(/<loc>https?:\/\/.+\/<\/loc>/);
  });

  test("manifest, icons, social card and not-found page are served", async ({ request, page }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe("IONSTORM: SKYFRONT");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons as Array<{ src: string; sizes: string; type: string }>) {
      const res = await request.get(icon.src);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()["content-type"], icon.src).toContain("image/png");
    }

    const og = await request.get("/og.png");
    expect(og.status()).toBe(200);
    expect(og.headers()["content-type"]).toContain("image/png");
    expect((await og.body()).byteLength).toBeGreaterThan(10_000);

    // The custom 404 renders the branded fallback with a way home.
    const missing = await page.goto("/no-such-corridor", { waitUntil: "domcontentloaded" });
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Outside the corridor" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Return to base/i })).toHaveAttribute("href", "/");
  });

  test("service worker and security headers are configured", async ({ request }) => {
    const sw = await request.get("/sw.js");
    expect(sw.status()).toBe(200);
    const swHeaders = sw.headers();
    expect(swHeaders["cache-control"]).toContain("max-age=0");
    expect(swHeaders["cache-control"]).toContain("must-revalidate");
    expect(swHeaders["service-worker-allowed"]).toBe("/");

    const home = await request.get("/");
    expect(home.status()).toBe(200);
    const headers = home.headers();
    expect(headers["content-type"]).toContain("text/html");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-powered-by"]).toBeUndefined();

    const html = await home.text();
    expect(html).toMatch(/<link rel="canonical" href="https?:\/\/[^"]+\/?"/);
  });
});
