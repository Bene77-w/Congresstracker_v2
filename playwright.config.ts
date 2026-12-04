import { defineConfig, devices } from "@playwright/test";

const port = 4173;

// Playwright gegen das gebaute Dashboard (`pnpm e2e` baut vorher die SPA).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "node e2e/serve.ts",
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    env: { CT_PORT: String(port) },
  },
});
