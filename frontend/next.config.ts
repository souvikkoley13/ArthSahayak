import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The landing page is a static, hand-optimised hero served straight from public/landing.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/landing/index.html" }] };
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
