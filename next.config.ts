import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  // PGlite y pg se cargan desde node_modules en runtime (no se empaquetan).
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  compress: true,
};

export default nextConfig;
