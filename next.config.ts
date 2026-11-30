import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// Public pages are pre-built for speed, so they can't carry a per-request nonce. This policy still blocks
// scripts, frames, plugins and form posts from other sites. Admin pages get a stricter nonce policy in src/proxy.ts.
const dev = process.env.NODE_ENV === "development";
const publicCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "bcryptjs", "nodemailer"],
  images: {
    // Images are resized ahead of time (scripts/optimize-images.mjs and src/lib/upload.ts), not per request:
    // resizing on demand overloaded the small server and made photos fail to load.
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    imageSizes: [128, 256, 384],
    deviceSizes: [640, 960, 1280, 1920],
  },
  experimental: { serverActions: { bodySizeLimit: "60mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/((?!admin).*)", headers: [{ key: "Content-Security-Policy", value: publicCsp }] },
      // Let browsers keep photos and the logo instead of downloading them on every visit.
      { source: "/assets/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }] },
    ];
  },
};

export default withNextIntl(config);
