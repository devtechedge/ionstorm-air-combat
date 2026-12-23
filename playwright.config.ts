import { defineConfig } from "@playwright/test";

/**
 * End-to-end configuration for IONSTORM: SKYFRONT.
 *
 * The suite runs against a production build (`next build` first, then
 * `next start` via `webServer`). Headless Chromium is pointed at ANGLE's
 * SwiftShader backend so WebGL2 works on CI machines without a GPU.
 *
 * Projects cover the three layouts the cockpit is tuned for:
 *   - desktop          1440x900 mouse + keyboard
 *   - mobile-landscape 844x390 touch (iPhone 12/13/14 class)
 *   - mobile-compact   667x375 touch (iPhone SE class, compact breakpoint)
 *   - mobile-portrait  390x844 touch (rotate-to-landscape lock)
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
// Point the suite at an already-running deployment (for example the Vercel
// production alias) with E2E_BASE_URL; otherwise Playwright starts next start.
const EXTERNAL_BASE_URL = process.env.E2E_BASE_URL;
const BASE_URL = EXTERNAL_BASE_URL ?? `http://127.0.0.1:${PORT}`;

const SWIFTSHADER_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Software WebGL + a 120 Hz fixed-step sim is slow on CI runners.
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    actionTimeout: 45_000,
    navigationTimeout: 90_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { args: SWIFTSHADER_ARGS },
  },
  projects: [
    {
      name: "desktop",
      use: {
        browserName: "chromium",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "mobile-landscape",
      use: {
        browserName: "chromium",
        viewport: { width: 844, height: 390 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      },
    },
    {
      name: "mobile-compact",
      use: {
        browserName: "chromium",
        viewport: { width: 667, height: 375 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      },
    },
    {
      name: "mobile-portrait",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: EXTERNAL_BASE_URL
    ? undefined
    : {
        command: `npm run start -- -p ${PORT}`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
