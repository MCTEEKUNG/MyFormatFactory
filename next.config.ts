import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",      // Static HTML export for Electron
  trailingSlash: true,   // /page/ → page/index.html
  images: {
    unoptimized: true,   // Required for static export
  },
  // Headers only apply in `next dev` / `next start` (ignored for static export).
  // Electron's protocol handler sets these headers in production.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
