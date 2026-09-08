import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server bundle, so the site can run in a container on any
  // host rather than only on Vercel.
  //
  // المادة الثامنة/١١ requires the platform's servers to be inside the Kingdom,
  // and the licence application asks for the hosting company's own document —
  // which, on Vercel, names a company serving from the United States. This
  // output mode is what makes moving possible: `.next/standalone` carries its
  // own minimal `node_modules` and a `server.js`, so the image needs Node and
  // nothing else.
  output: "standalone",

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
     * Content Security Policy.
     *
     * The rules bound the *length* of `imageUrl`, `imagesUrl`, `images[]` and
     * `publisherImageUrl` and check nothing else, so every one of them is an
     * attacker-controlled URL that ends up in an `<img src>`. `safeImageUrl`
     * checks each one at the point of use; this is the backstop that catches
     * anything added later that forgets to.
     *
     * `'unsafe-inline'` on style-src is unavoidable while React ships inline
     * styles. It is ALSO on script-src, below, because Next's bootstrap and
     * the JSON-LD blocks are inline and this file has no per-request nonce —
     * so, honestly: as a script-injection backstop this policy does nothing
     * today. What it still does is pin `img-src`, `connect-src`, `frame-src`
     * and `object-src`, which is where the attacker-controlled URLs go. A
     * nonce-based `script-src` needs `proxy.ts` to mint one per request and
     * every inline `<script>` to carry it; that is the next step, not this
     * comment's job to pretend is done.
     */
    const csp = [
      "default-src 'self'",
      // Next injects inline bootstrap scripts; 'unsafe-eval' is dev-only.
      // apis.google.com: the Firebase Auth SDK lazily pulls gapi for its
      // iframe fallback on every page that touches auth. Sign-in here is
      // custom-token so nothing *uses* it, but the blocked load logged a CSP
      // error on every audit run — allowed rather than silenced, since the
      // script is Google's own and the frame it feeds is already permitted.
      // api.mapbox.com on script-src is for exactly one file: the RTL text
      // plugin Mapbox GL pulls into its worker so Arabic labels shape correctly.
      // 'wasm-unsafe-eval': Mapbox GL v3 compiles a WebAssembly module for its
      // rendering core on every style, not only the 3D ones its docs mention;
      // without it the map constructs, logs a CSP violation, and never paints.
      // It permits wasm alone — plain eval stays blocked.
      `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://apis.google.com https://api.mapbox.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.firebasestorage.app",
      "font-src 'self' data:",
      // Firestore listeners, Cloud Functions, Firebase Auth, Storage uploads.
      // api.mapbox.com: tiles, styles, the Search Box API. events.mapbox.com:
      // the GL library's usage telemetry, which it POSTs on its own and which a
      // blocked call logs as an error on every map page. *.tiles.mapbox.com:
      // the Standard style's 3D landmark meshes, served as .glb from a/b
      // subdomains — blocked, the map still draws but logs a failed fetch per
      // tile on every pan.
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.cloudfunctions.net https://*.run.app https://securetoken.googleapis.com https://api.mapbox.com https://events.mapbox.com https://*.tiles.mapbox.com",
      // Mapbox GL runs its tile parsing in a Web Worker built from a blob URL.
      // Without `worker-src blob:` the map constructs, logs one CSP violation,
      // and paints nothing — the failure mode is a beige rectangle, not an
      // error the page can show. `child-src` is the fallback older engines
      // consult for the same thing.
      "worker-src 'self' blob:",
      "child-src 'self' blob:",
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
