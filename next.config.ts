import type { NextConfig } from "next";
import pkg from "./package.json";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy: the browser may only load code from this site and
 * talk to this site + Supabase (accounts). Gemini is only ever called from the
 * server. 'unsafe-inline' scripts are needed by Next's inline bootstrap without
 * nonces; 'unsafe-eval' only in development (React dev tools / fast refresh).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // images.unsplash.com: PowerPoint export downloads slide photos to embed them.
  // blob: 3D model files carry their textures inside; the loader reads them as blob: URLs.
  "connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co https://*.supabase.in https://images.unsplash.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"])
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }])
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Shown in the Home footer; bump package.json "version" with each release (2.0.0 = v2 "Motion").
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  // The end-to-end tests build into their own folder so they never clash with `npm run dev` / `npm run build`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  }
};

export default nextConfig;
