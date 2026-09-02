import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    // Disable server-side image optimization — the Pi can't fetch external URLs
    // from Unsplash/Pexels at build/request time (blocked by CDN IP filters).
    // Images load directly from their source URL in the browser instead.
    unoptimized: true,
  },
};

export default nextConfig;
