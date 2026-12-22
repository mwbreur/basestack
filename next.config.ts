import type { NextConfig } from "next";

const config: NextConfig = {
  // Native modules must stay external to the server bundle
  serverExternalPackages: ["better-sqlite3", "sharp"],
  images: {
    // Photos are served through our own streaming route (disk-backed, cacheable)
    unoptimized: true,
  },
};

export default config;