import { defineConfig } from "@playwright/test";
const port = Number(process.env.PLAYWRIGHT_PORT) || 8799;
const stateDir = ".wrangler/smoke-" + Date.now();
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: `npm run db:migrate:local -- --persist-to ${stateDir} && npm run build && wrangler pages dev dist --port ${port} --persist-to ${stateDir}`,
    url: `http://localhost:${port}/api/survey/session`,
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
