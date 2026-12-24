import type { NextConfig } from "next";

const config: NextConfig = {
  // Single source of truth: set BASE_PATH in .env.local (e.g. /unsloth/myapp)
  // and both the routing prefix and lib/absPath.ts redirects follow it.
  basePath: process.env.BASE_PATH || undefined,
  experimental: {
    serverActions: {
      // Framework-level request-body cap for Server Actions. Next's default is
      // 1mb, which rejects any realistic photo upload before app code runs.
      // Set just above the app-level aggregate cap in submitInkoop (48 MB) plus
      // multipart overhead; keep in sync with the reverse-proxy limit documented
      // in DEPLOY.md (client_max_body_size 55m). See issue #11.
      bodySizeLimit: "50mb",
    },
    // Proxy (formerly middleware) truncates request bodies at 10mb by default,
    // which breaks larger photo uploads with "Unexpected end of form" before
    // the action runs. Renamed in Next 16: middlewareClientMaxBodySize →
    // experimental.proxyClientMaxBodySize (the old key prints a deprecation warning).
    proxyClientMaxBodySize: "50mb",
  },
  // Native modules must stay external to the server bundle
  serverExternalPackages: ["better-sqlite3", "sharp"],
  images: {
    // Photos are served through our own streaming route (disk-backed, cacheable)
    unoptimized: true,
  },
};

export default config;