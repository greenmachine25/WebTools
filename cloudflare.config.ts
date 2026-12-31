import { defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "webtools",
    compatibilityDate: "2026-12-31",
    assets: {
      basePath: "/webtools",
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "single-page-application",
    },
    triggers: [
      triggers.fetch({ pattern: "tealsys.dev/webtools", zone: "tealsys.dev" }),
      triggers.fetch({ pattern: "tealsys.dev/webtools/*", zone: "tealsys.dev" }),
    ],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
