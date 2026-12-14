import type { NextConfig } from "next";

const backendOrigin = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

const isDev = process.env.NODE_ENV !== "production";

/**
 * Qué puede cargar la página. Si alguien lograra meter un script, no podría
 * traer código de otro sitio ni mandar la sesión a un servidor ajeno.
 * Next necesita scripts en línea; las fotos de productos pueden venir de https.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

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
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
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
