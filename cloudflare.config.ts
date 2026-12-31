import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "webtools",
    compatibilityDate: "2026-12-31",
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "single-page-application",
    },
    domains: ["webtools.tealsys.dev"],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
