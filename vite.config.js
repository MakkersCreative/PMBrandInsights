import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        guest: resolve("index.html"),
        survey: resolve("survey/index.html"),
        repDashboard: resolve("rep/dashboard/index.html"),
        repSales: resolve("rep/sales/index.html"),
        adminSales: resolve("admin/sales/index.html"),
        rep: resolve("rep/index.html"),
        sales: resolve("sales/index.html"),
        admin: resolve("admin/index.html"),
        team: resolve("admin/reps/index.html"),
        card: resolve("admin/card/index.html"),
      },
    },
  },
});
