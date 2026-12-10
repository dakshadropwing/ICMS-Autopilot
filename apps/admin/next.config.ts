import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  typescript: { ignoreBuildErrors: false },
  // Tell Next.js to trace workspace packages from the monorepo root so the
  // standalone output correctly bundles @uniex/* packages.
  outputFileTracingRoot: path.join(__dirname, "../../"),
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ["localhost", "127.0.0.1", "100.123.246.46"],

  async rewrites() {
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    return [
      {
        source: "/uploads/:path*",
        destination: `${backendUrl}/uploads/:path*`,
      },
    ];
  },

  /**
   * HTML documents must revalidate; hashed assets must not.
   *
   * Next serves prerendered pages with `s-maxage=31536000`, so a shared cache
   * (Cloudflare sits in front of these) can keep serving a year-old document
   * that references /_next/static chunks a later deploy has already deleted.
   * The browser then 404s on those chunks and the app runs on whatever it
   * still has cached -- which is how a fixed login kept posting to the old
   * host after the fix was live.
   *
   * `no-cache` does not mean "do not store": the document is still cached and
   * revalidated with an ETag, so an unchanged page is a cheap 304. Everything
   * under /_next/static keeps its immutable year, which is safe because those
   * filenames are content-hashed.
   */
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image).*)",
        headers: [
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Camera: the hub inbound scanner and the rider's AWB scan. Geolocation: proof-of-delivery
          // and pickup location capture. Both are limited to this app's own origin (never embedded
          // third parties); the microphone is not used anywhere.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: blob: https:",
              `connect-src 'self' https: wss: https://cloudflareinsights.com${process.env.NODE_ENV !== "production" ? " http://localhost:* ws:" : ""}`,
              "frame-src 'self'",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
