import { defineConfig, devices } from "@playwright/test";

// The tests run against a build served under the same subpath as GitHub Pages.
const basePath = process.env.BASE_PATH ?? "/geo-analyzer/";
// Set E2E_BASE_URL to test a deployed site instead of a local build.
const externalUrl = process.env.E2E_BASE_URL;
const localUrl = `http://localhost:4173${basePath}`;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  // One line per test as it finishes, in CI too (where the default is a dot per test), so a
  // log that is cut short still says which tests failed.
  reporter: "list",
  use: { baseURL: externalUrl ?? localUrl },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      // Linux WebKit in CI runs these pages many times slower than WebKit on a Mac (a
      // recalculation: 3.5 s there, 0.4 s here), so there it waits longer for each change.
      ...(process.env.CI ? { expect: { timeout: 15_000 } } : {}),
    },
  ],
  webServer: externalUrl
    ? undefined
    : {
        command: "npm run preview -- --port 4173 --strictPort",
        url: localUrl,
        env: { BASE_PATH: basePath },
        reuseExistingServer: !process.env.CI,
      },
});
