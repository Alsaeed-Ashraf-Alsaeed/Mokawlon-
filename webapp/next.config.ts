import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the Admin SDK out of the bundler. It reaches for optional native and
  // dynamic requires that a bundler cannot resolve statically, and bundling it
  // is how `firebase-admin/auth` ended up loaded through a path that broke at
  // runtime rather than at build time.
  serverExternalPackages: ["firebase-admin"],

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
    /**
     * Content Security Policy.
     *
     * The rules bound the *length* of `imageUrl`, `imagesUrl`, `images[]` and
     * `publisherImageUrl` and check nothing else, so every one of them is an
     * attacker-controlled URL that ends up in an `<img src>`. `safeImageUrl`
     * checks each one at the point of use; this is the backstop that catches
     * anything added later that forgets to.
     *
     * `'unsafe-inline'` on style-src is unavoidable while React ships inline
     * styles. It is deliberately NOT granted to script-src.
     */
    const csp = [
      "default-src 'self'",
      // Next injects inline bootstrap scripts; 'unsafe-eval' is dev-only.
      // apis.google.com: the Firebase Auth SDK lazily pulls gapi for its
      // iframe fallback on every page that touches auth. Sign-in here is
      // custom-token so nothing *uses* it, but the blocked load logged a CSP
      // error on every audit run — allowed rather than silenced, since the
      // script is Google's own and the frame it feeds is already permitted.
      `script-src 'self' 'unsafe-inline' https://apis.google.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.firebasestorage.app",
      "font-src 'self' data:",
      // Firestore listeners, Cloud Functions, Firebase Auth, Storage uploads.
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.cloudfunctions.net https://*.run.app https://securetoken.googleapis.com",
      "frame-src 'self' https://*.firebaseapp.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; ");

    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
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
