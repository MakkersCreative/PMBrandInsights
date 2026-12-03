import { defineConfig } from "@playwright/test";
const stateDir = ".wrangler/smoke-" + Date.now();
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    baseURL: "http://localhost:8799",
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: `npm run db:migrate:local -- --persist-to ${stateDir} && npm run build && wrangler pages dev dist --port 8799 --persist-to ${stateDir}`,
    url: "http://localhost:8799/api/survey/session",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
      SURVEY_PASSWORD: process.env.SURVEY_PASSWORD || "",
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "local-smoke-test-password",
      VIEWER_PASSWORD: process.env.VIEWER_PASSWORD || "local-viewer-test-password",
      SESSION_SECRET:
        process.env.SESSION_SECRET ||
        "local-test-only-secret-at-least-32-characters",
    },
  },
});
