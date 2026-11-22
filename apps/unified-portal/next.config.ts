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
    // Local /images assets are optimised by the Next.js image optimiser (sharp).
    // Remote URLs must be allow-listed in remotePatterns, or passed with
    // unoptimized on the individual <Image> (see blog cover images).
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  allowedDevOrigins: ["localhost", "127.0.0.1", "100.123.246.46"],
  async redirects() {
    return [
      // The wallet lives under the signed-in dashboard; /wallet is kept as a
      // short link (old bookmarks, emails) to it.
      { source: "/wallet", destination: "/dashboard/wallet", permanent: false },
    ];
  },

  /*
  async rewrites() {
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    return [
      {
        source: "/uploads/:path*",
        destination: `${backendUrl}/uploads/:path*`,
      },
      {
        source: "/dashboard/shipments/:id/aero-bill",
        destination: "/shipments/:id/aero-bill",
      },
    ];
  },
  */

  async headers() {
    const apiOrigins = [
      process.env.NEXT_PUBLIC_API_URL,
      process.env.NEXT_PUBLIC_MAIN_URL,
      process.env.NEXT_PUBLIC_ADMIN_URL,
      process.env.NEXT_PUBLIC_SUPERADMIN_URL,
    ].filter((v): v is string => Boolean(v));
    const isDev = process.env.NODE_ENV !== "production";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com https://maps.googleapis.com https://static.cloudflareinsights.com`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      `connect-src 'self' ${apiOrigins.join(" ")} https://maps.googleapis.com https://*.googleapis.com https://api.zippopotam.us https://api.postalpincode.in https://nominatim.openstreetmap.org https://checkout.razorpay.com https://cloudflareinsights.com${isDev ? " ws: http://localhost:*" : ""}`,
      "frame-src https://checkout.razorpay.com https://drive.google.com https://www.google.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
