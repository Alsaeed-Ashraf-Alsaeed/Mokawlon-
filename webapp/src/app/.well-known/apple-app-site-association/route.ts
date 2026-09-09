// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * Apple's universal-links association file.
 *
 * A route rather than a file in `public/`, and that is not a preference:
 * Apple's CDN fetches this path and **requires** `application/json`, while the
 * filename has no extension — so a static file would be served as
 * `application/octet-stream` and the association would silently never verify.
 * Serving it from here is the only way to be sure of the header.
 *
 * `paths` has no catch-all `*` on purpose. The app claims the five kinds of
 * page that are worth sharing and nothing else, so `/terms`, `/privacy`, the
 * complaints pages and every signed-in route keep opening in the browser where
 * they belong — and a link the app has no screen for can never open the app to
 * a screen it does not have.
 *
 * The Team ID and bundle id come from `Runner.xcodeproj/project.pbxproj`.
 */
export const dynamic = "force-static";

const ASSOCIATION = {
  applinks: {
    apps: [],
    details: [
      {
        appID: "93R4RNFHX5.com.mokawlon78.mokawlon",
        // EXACTLY the three the app can open, and no more. A claimed path
        // the app has no screen for is worse than no deep link at all: the
        // link stops opening the browser, opens the app instead, and lands
        // nowhere. `/requests/*` and `/ideas/*` are deliberately absent —
        // resolving those needs a lookup the Flutter side does not have, so
        // they keep opening in Safari exactly as they do today.
        paths: [
          "/properties/*",
          "/marketplace/*",
          "/contractor/*",
        ],
      },
    ],
  },
};

export function GET(): Response {
  return new Response(JSON.stringify(ASSOCIATION), {
    headers: {
      "content-type": "application/json",
      // Apple re-fetches this rarely; a day is long enough to be cheap and
      // short enough that a correction is not stuck for a week.
      "cache-control": "public, max-age=86400",
    },
  });
}
