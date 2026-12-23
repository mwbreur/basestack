import type { NextConfig } from "next";

const config: NextConfig = {
  // Single source of truth: set BASE_PATH in .env.local (e.g. /unsloth/myapp)
  // and both the routing prefix and lib/absPath.ts redirects follow it.
  basePath: process.env.BASE_PATH || undefined,
  // Native modules must stay external to the server bundle
  serverExternalPackages: ["better-sqlite3", "sharp"],
  images: {
    // Photos are served through our own streaming route (disk-backed, cacheable)
    unoptimized: true,
  },
};

export default config;