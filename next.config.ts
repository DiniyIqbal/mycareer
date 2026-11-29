import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Careers pages live under /[lang]/careers. English keeps its original
  // /careers/… URLs (so existing links and emails work); Malay is /ms/careers/….
  async rewrites() {
    return [{ source: "/careers/:path*", destination: "/en/careers/:path*" }];
  },
  async redirects() {
    return [{ source: "/en/careers/:path*", destination: "/careers/:path*", permanent: true }];
  },
  experimental: {
    serverActions: {
      // Resumes up to 10 MB (AP-03) plus multipart overhead.
      bodySizeLimit: "11mb",
    },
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
