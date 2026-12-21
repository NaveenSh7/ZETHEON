import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      new URL("https://inaturalist-open-data.s3.amazonaws.com/photos/**"),
      new URL("https://static.inaturalist.org/photos/**"),
    ],
  },
  experimental: {
    serverActions: {
      // Photos are capped at 20 MB in src/lib/identify.ts; this leaves room for the rest of the form.
      bodySizeLimit: "21mb",
    },
    // The dev server's saved cache (.next/dev/cache) kept serving old Tailwind CSS after
    // restarts, so new classes never showed up. Starting fresh each time avoids that.
    turbopackFileSystemCacheForDev: false,
  },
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
