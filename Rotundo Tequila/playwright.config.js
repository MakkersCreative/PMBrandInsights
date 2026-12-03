import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
// Fresh local-only credentials are inherited by the test workers and dev server.
for (const key of ["ADMIN_PASSWORD", "VIEWER_PASSWORD", "SESSION_SECRET"]) {
  process.env[key] ||= randomBytes(32).toString("hex");
}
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
    url: "http://localhost:8799/api/config",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      VIEWER_PASSWORD: process.env.VIEWER_PASSWORD,
      SESSION_SECRET:
        process.env.SESSION_SECRET,
    },
  },
});
