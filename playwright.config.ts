import { defineConfig, devices } from "@playwright/test";

// E2E config. Needs a running app + a seeded test database. The webServer
// block boots `next dev` against whatever DATABASE_URL is in the environment,
// so point it at a disposable Postgres (see docs/08_Testing/01_Testing_Strategy.md),
// run migrations + `npm run prisma:seed`, then `npx playwright test`.
const CHROME = process.env.PW_CHROMIUM_PATH; // set when using a preinstalled browser

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  // dnd-kit pointer drags are timing-sensitive under full-suite load; one retry
  // absorbs that flake without hiding real failures (a genuine break fails twice).
  retries: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
    trace: "retain-on-failure",
    ...(CHROME ? { launchOptions: { executablePath: CHROME } } : {}),
  },
  projects: [
    // Signs in each demo user ONCE and saves the session (e2e/auth.setup.ts).
    // Without this the suite posts credentials in every test, trips the
    // 8-per-15-minutes brute-force limiter, and eleven tests fail with
    // `error=CredentialsSignin` — measured, not hypothetical.
    { name: "setup", testMatch: /.*\.setup\.ts$/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    // Safari's engine, for what a pointer actually hits. A link stretched over
    // a table row worked in Chromium and opened the wrong issue elsewhere
    // (05_UI/10_Interaction_Audit H-1). Read-only tests only: the rest share
    // demo users and saved state with the Chromium run.
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"], launchOptions: {} },
      dependencies: ["setup"],
      testMatch: /home\.spec\.ts$/,
      grep: /opens its own issue/,
    },
  ],
  webServer: {
    // Production build, not `next dev` — avoids on-demand route compilation,
    // which makes the first navigation flaky under a tight timeout. Webpack,
    // like `vercel-build`: plain `next build` is Turbopack in Next 16, so e2e
    // would test a different bundle from the one production ships.
    command: "next build --webpack && next start -p 3000",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 180000,
  },
});
