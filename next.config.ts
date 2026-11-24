import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The home address sends people to the card file. Doing it here, before any
  // page renders, avoids the NEXT_REDIRECT error that a page-level redirect()
  // raises while rendering. permanent: false means a temporary (307) redirect.
  async redirects() {
    return [{ source: "/", destination: "/contacts", permanent: false }];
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
