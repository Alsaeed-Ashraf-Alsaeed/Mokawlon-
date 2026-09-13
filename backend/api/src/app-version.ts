// منصة مقاولون — S1: the build gate's own configuration.
//
// `GET /api/v1/config/app-version`. Every launch of the mobile app reads this to
// learn whether the build on the phone is still one the backend serves. It is
// the lever the whole cutover turns on (§13b, step ii), and the one endpoint an
// out-of-date client MUST still be able to reach — a build gate that refuses
// unsupported builds must exempt the route that tells them they are unsupported,
// or the wall has no door.
//
// ## THE SHAPE IS THE CLIENT'S, NOT THE TABLE'S, and that is deliberate
//
// `app_version` is three rows keyed by platform. This serves four flat keys —
// `minBuildAndroid`, `minBuildIos`, `updateUrlAndroid`, `updateUrlIos` — because
// those are exactly what `AppVersionGate.decide()` reads, and the migration plan
// keeps `decide()` unchanged so the existing Dart tests keep passing. Only
// `check()` moves, from a Firestore read to an HTTP GET. A tidier per-platform
// array would mean rewriting the one function whose failure mode is locking
// every user out of the app.
//
// THE `web` ROW IS NOT SERVED. It exists in the table and has no consumer — the
// website is re-fetched on every load, so it has nothing to gate. Publishing it
// would be a field nobody decided to publish, which is how a client comes to
// depend on one. It goes in when something reads it.
//
// THE LEGACY `updateUrl` KEY IS NOT SERVED EITHER, and its absence is a fix.
// The Dart gate reads `updateUrlIos` and falls back to `updateUrl`, which holds a
// Google Play address. `SECURITY.md:85-89`: raise `minBuildIos` before setting
// `updateUrlIos` "and every iPhone user is walled out of the app with a button
// that sends them to a store they cannot install from." Serving no fallback at
// all means an iOS user can never be sent to Google Play. The fallback existed
// for config documents written before the split; nothing this endpoint returns
// is one.
//
// ## THE WALL-WITH-NO-DOOR IS ALREADY IMPOSSIBLE, AND I BUILT A GUARD FOR IT ANYWAY
//
// The residual half of that hazard is a platform with `min_build > 0` and a blank
// `update_url`: `decide()` walls on the build number alone and never consults the
// URL, so the user cannot go forward and cannot go back. The first version of
// this module detected that state and served `min_build: 0`, with a `withheld`
// field naming the platform.
//
// THE DATABASE ALREADY REFUSES IT. `0170_config.sql` carries
//
//     CHECK ((min_build = 0) OR (update_url <> ''))
//
// and `update_url` is NOT NULL besides, so the row cannot exist. The guard was
// unreachable code, and — the part worth recording — its tests PASSED, because a
// fake can hand back a row shape Postgres would refuse. A guard against an
// impossible state, verified only through a harness that permits the impossible,
// is the exact thing this codebase keeps catching elsewhere. It is removed rather
// than kept as defence in depth: a second copy of a rule in a weaker layer goes
// stale when the real one changes, and it would report a state nobody can produce.
//
// What replaces it is a pin. `app-version.db.test.ts` asserts the constraint is
// present and reads exactly that expression, so the protection cannot be dropped
// from the schema without a red — which is where a rule about what may be STORED
// belongs. The db suite is also where the impossibility itself is demonstrated,
// by trying the write and reading the SQLSTATE.
//
// WHAT NO CONSTRAINT COVERS, so it is written here rather than assumed away: a
// URL that is set and points at the WRONG STORE. `CHECK (update_url ~ '^https://')`
// says it is a URL, not that it is an App Store URL, and SECURITY.md's own
// scenario — an iPhone user sent to Google Play — arrives that way too. Dropping
// the legacy `updateUrl` fallback above removes the mechanism by which that used
// to happen SILENTLY; a wrong URL typed deliberately into the iOS row is a
// mistake only a human review of the release checklist catches.
import { type Queryer } from './properties.ts';

export interface AppVersionConfig {
  minBuildAndroid: number;
  minBuildIos: number;
  updateUrlAndroid: string;
  updateUrlIos: string;
}

const int = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
};

/**
 * S1. What the launch check reads.
 *
 * A platform missing from the table is `0` and an empty URL, which is the same
 * answer as "no gate" — correct, because a gate nobody configured is not a gate.
 */
export async function appVersion(db: Queryer): Promise<AppVersionConfig> {
  const { rows } = await db.query(
    `SELECT platform::text AS platform, min_build, coalesce(update_url, '') AS update_url
       FROM app_version WHERE platform IN ('ios', 'android')`);

  // `coalesce` and `?? ''` where the column is NOT NULL: the row may be ABSENT,
  // which is a different thing and is the normal state of a platform nobody has
  // configured. A missing row must read as "no gate", never as `undefined`
  // reaching the response and disappearing out of a required field.
  const one = (platform: string) => {
    const r = rows.find((x) => x.platform === platform);
    return { build: int(r?.min_build), url: String(r?.update_url ?? '').trim() };
  };

  const android = one('android');
  const ios = one('ios');
  return {
    minBuildAndroid: android.build,
    minBuildIos: ios.build,
    updateUrlAndroid: android.url,
    updateUrlIos: ios.url,
  };
}

export const APP_VERSION_SCHEMA = {
  type: 'object',
  properties: {
    minBuildAndroid: { type: 'integer' },
    minBuildIos: { type: 'integer' },
    updateUrlAndroid: { type: 'string' },
    updateUrlIos: { type: 'string' },
  },
  required: ['minBuildAndroid', 'minBuildIos', 'updateUrlAndroid', 'updateUrlIos'],
} as const;
