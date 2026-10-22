import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import path from "node:path";

/**
 * Where `next dev` sends the browser's `/api/v1/*`, so the site and the API share one origin
 * on a developer's machine: the API sends no CORS on purpose (`backend/api/src/auth-routes.ts`),
 * and its cookies and its cross-site check both assume the page and the API are one site.
 *
 * FOR `next dev` ONLY. Anything else that names one is refused: Next's proxy forwards no
 * X-Forwarded-For, so every visitor would reach the API as this server's one address, and the
 * API's limits per address (codes, complaints, reports) would be one shared limit for everyone.
 * In production the reverse proxy in front of both routes `/api/v1` to the API (Caddy), not
 * this server. Refused too: anything but a bare http(s) origin, so a path or a typo cannot
 * quietly send the browser's requests somewhere else.
 *
 * Decided by Next's PHASE, the name of the command that loaded this config, not by NODE_ENV,
 * which `next build` takes as it is given: `NODE_ENV=development next build` used to pass, and
 * wrote the rewrite into the build's routes manifest (the W-1 round-2 review, Y6).
 */
export function apiRewrites(env: Record<string, string | undefined>, phase: string) {
  const origin = env.MOKAWLON_API_ORIGIN;
  if (!origin) return [];
  if (phase !== PHASE_DEVELOPMENT_SERVER) {
    throw new Error(
      "MOKAWLON_API_ORIGIN is for `next dev` only: a production build must not proxy the API " +
        "(every visitor would reach it as one address). Route /api/v1 to the API in the reverse proxy.",
    );
  }
  let url: URL | null = null;
  try {
    url = new URL(origin);
  } catch {
    url = null;
  }
  if (!url || !/^https?:$/.test(url.protocol) || url.origin !== origin.replace(/\/$/, "")) {
    throw new Error("MOKAWLON_API_ORIGIN must be a bare http(s) origin, such as http://localhost:3117 (the value is not printed)");
  }
  return [{ source: "/api/v1/:path*", destination: `${url.origin}/api/v1/:path*` }];
}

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

  // WHO SIGNS VISITORS IN, as this build saw it, inlined into the server and the browser bundles
  // alike: Next replaces `process.env.MOKAWLON_BUILT_FOR_SIGN_IN` with this value at build time.
  // The browser reads it (`src/lib/auth/builtSignIn.ts`); the server refuses to start in another
  // mode (`refuseSignInBuildMismatch`). Empty when the build had none: Firebase, the default.
  env: { MOKAWLON_BUILT_FOR_SIGN_IN: process.env.MOKAWLON_SIGN_IN ?? "" },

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
      // The new backend's store (W-2c): ours alone, and only what it serves unsigned. A photo uploaded through
      // the API is there; `/private/` is signed per request and is no page's to optimise.
      {
        protocol: "https",
        hostname: "files.mokawlon.com",
        port: "",
        // A file under /public/, at any depth: picomatch's "/public/**" would also match "/public" itself.
        pathname: "/public/**/*",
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

/**
 * What Next loads, for the phase it is in. The rewrites are decided here, as the config loads,
 * so an origin named outside `next dev` stops the command before anything is built or served.
 * `/api/v1/*` goes to the API under `next dev` when MOKAWLON_API_ORIGIN names it, before the
 * filesystem, so no page can shadow it.
 */
export default function config(phase: string): NextConfig {
  const beforeFiles = apiRewrites(process.env, phase);
  return {
    ...nextConfig,
    async rewrites() {
      return { beforeFiles, afterFiles: [], fallback: [] };
    },
  };
}
