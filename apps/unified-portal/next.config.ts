import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  typescript: { ignoreBuildErrors: true },
  // Tell Next.js to trace workspace packages from the monorepo root so the
  // standalone output correctly bundles @uniex/* packages.
  outputFileTracingRoot: path.join(__dirname, "../../"),
  images: {
    unoptimized: true, // Needed for static export if you use next/image
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  allowedDevOrigins: ["localhost", "127.0.0.1", "100.123.246.46"],

  // Rewrites and headers are not supported with output: 'export'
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

  /*
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image).*)",
        headers: [
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
        ],
      },
    ];
  },
  */
};

export default nextConfig;
