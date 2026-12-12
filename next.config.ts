import type { NextConfig } from "next";

const backendOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  // PGlite y pg se cargan desde node_modules en runtime (no se empaquetan).
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  compress: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "geolocation=(), microphone=(), payment=()" },
        ],
      },
    ];
  },
  async rewrites() {
    // La UI llama al mismo origen de Vercel; Next.js retransmite las llamadas
    // al backend Render sin exponer una petición cross-origin al navegador.
    if (!backendOrigin) return [];
    return [
      {
        source: "/api-proxy/:path*",
        destination: `${backendOrigin}/:path*`,
      },
    ];
  },
};

export default nextConfig;
