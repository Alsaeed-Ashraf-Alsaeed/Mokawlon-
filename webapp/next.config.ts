import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Profile photos, site photos and idea images all live in the project's
    // Cloud Storage bucket. Both hosts are needed: the v0 REST endpoint is what
    // `getDownloadURL` returns, and the `.firebasestorage.app` host is what
    // newer buckets serve from.
    remotePatterns: [
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "*.firebasestorage.app" },
      { protocol: "https", hostname: "storage.googleapis.com" },
    ],
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // The site is same-origin throughout and embeds nothing, so the
          // strictest framing policy is also the free one. Blocks clickjacking.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // No page here needs a camera, a microphone or a location.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          // HSTS. Vercel serves HTTPS only, so this costs nothing and closes
          // the first-visit downgrade window.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
