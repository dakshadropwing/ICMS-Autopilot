import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: "standalone",
  trailingSlash: true,
  typescript: { ignoreBuildErrors: true },
  experimental: {
    turbo: {
      resolveAlias: {
        // Turbopack picks up the package scope (@uniex) from this app's package.json
        // name and tries to resolve its own internal font module under @uniex instead
        // of @vercel. Map it back so Google Font loading works in dev.
        "@uniex/turbopack-next": "@vercel/turbopack-next",
      },
    },
  },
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
        ],
      },
    ];
  },
};

export default nextConfig;
