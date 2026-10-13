import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // THE REPOSITORY ROOT, not this folder. Public pages read Postgres through the
  // queries in `backend/core`, called in-process with no HTTP hop, and Turbopack
  // resolves nothing outside its root — measured: with the root here, a core import
  // resolves and is bundled into the server chunks. The tracing root follows it, so
  // the standalone bundle is laid out from the repository root too: its entry is
  // `.next/standalone/webapp/server.js`, which the Dockerfile starts.
  turbopack: { root: path.join(__dirname, "..") },
  outputFileTracingRoot: path.join(__dirname, ".."),

  // A self-contained server bundle, so the site can run in a container on any
  // host rather than only on Vercel.
  //
  // المادة الثامنة/١١ requires the platform's servers to be inside the Kingdom,
  // and the licence application asks for the hosting company's own document —
  // which, on Vercel, names a company serving from the United States. This
  // output mode is what makes moving possible: `.next/standalone` carries its
  // own minimal `node_modules` and a `server.js`, so the image needs Node and
  // nothing else.
  //
  // Off on Vercel, and only there: with `standalone` set, Vercel's own
  // `onBuildComplete` step dies on a missing `.next/next-server.js.nft.json`
  // after an otherwise clean build. Vercel builds its output from the default
  // layout and never needs this mode; the Docker image that ships to Riyadh is
  // built with `VERCEL` unset, so it still gets the standalone bundle.
  output: process.env.VERCEL ? undefined : "standalone",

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
    //
    // Each pattern names OUR bucket in its path. `storage.googleapis.com`
    // fronts every public GCS bucket on the internet, so a host-only pattern
    // made `/_next/image?url=…` an open image-optimisation proxy: anyone could
    // point it at any bucket's 50 MB object and bill this project's optimizer
    // quota for the resize. `safeImageUrl` guards what the pages render; this
    // guards the endpoint itself.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
        pathname: "/v0/b/mokawlon-2c4da.appspot.com/o/**",
      },
      {
        protocol: "https",
        hostname: "mokawlon-2c4da.firebasestorage.app",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
        pathname: "/mokawlon-2c4da.appspot.com/**",
      },
    ],
  },

  async headers() {
    /**
     * Everything except the Content-Security-Policy.
     *
     * The CSP moved to `src/proxy.ts` because it is no longer one policy: the
     * signed-in routes get a per-request nonce and drop `'unsafe-inline'`,
     * while the public, ISR-cached pages keep the inline-tolerant one — and a
     * per-request value cannot come from a static config. See the long note
     * there for why the site is not nonced end to end.
     *
     * These five are the same on every response, so they stay here, where they
     * cost nothing per request.
     */
    return [
      {
        source: "/:path*",
        headers: [
          // Nothing frames the site, so the strictest framing policy is also the
          // free one. Blocks clickjacking. (The site frames one page itself, the
          // Saudi Business Center's seal — frame-src's business, not this one's.)
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // No page needs a camera or a microphone. The device's location only for the site's own
          // pages, for «موقعي الحالي» on the map and the listing form, where the browser still asks
          // first; no frame gets it, the Saudi Business Center's seal included. It was
          // `geolocation=()`, which Chromium enforces and WebKit does not, so the button read the
          // location on an iPhone and did nothing on Android. The owner chose to make it work
          // everywhere and say so in the privacy policy (14 October 2026).
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()",
          },
          // HSTS. Caddy serves HTTPS only, so this costs nothing and closes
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
