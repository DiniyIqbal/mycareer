import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Careers pages live under /[lang]/careers. English keeps its original
  // /careers/… URLs (so existing links and emails work); Malay is /ms/careers/….
  async rewrites() {
    // The main address opens one organisation's careers site (candidates who
    // type the bare address should not land on the HR app). HR's page is
    // /for-employers; sign-in stays at /login.
    const home = /^[a-z0-9][a-z0-9-]{1,62}$/.test(process.env.DEFAULT_CAREERS_ORG ?? "") ? process.env.DEFAULT_CAREERS_ORG : null;
    return {
      beforeFiles: home
        ? [
            { source: "/", destination: `/en/careers/${home}` },
            { source: "/ms", destination: `/ms/careers/${home}` },
          ]
        : [{ source: "/", destination: "/for-employers" }],
      afterFiles: [{ source: "/careers/:path*", destination: "/en/careers/:path*" }],
      fallback: [],
    };
  },
  // Security headers (Next.js PWA guide). The service worker is never cached,
  // so a new deploy's worker is picked up straight away.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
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
