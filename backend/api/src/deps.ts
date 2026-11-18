// منصة مقاولون — what the server is handed, built from the environment it is given.
//
// THIS FILE EXISTS BECAUSE `main.ts` WIRED THE SERVER WITH NO DATABASE. It built a
// pool, gave it to the health probe, and never gave it to `buildServer` — so every
// data route answered 503 while `/health` answered `{"status":"ok"}`, measured on
// the running process. Every test built its own server with its own connection,
// so 23 routes were green in the suite and none was served. The README beside
// this package had already named the shape: anything wired only in `main.ts` is
// unverified by construction. So the wiring is here, where a test can build
// exactly what the entrypoint builds.
//
// Its rules, each one a finding:
//
// 1. THE ROLE IS ASSERTED BEFORE ANYTHING LISTENS, and a wrong one is a refusal,
//    not a warning. RLS applies as the connecting role, and `mokawlon_owner` is
//    exempt — its URL is the first one `dev-up.sh` prints — so "wired to a
//    database" and "publishes every row RLS would hide" are one variable apart,
//    with `/health` green either way. (`mokawlon-e6`.)
// 2. A REFUSAL MAY NAME THE INFRASTRUCTURE, NEVER THE PASSWORD. Enforced in
//    `backend/core/src/connection.ts`, which scrubs the URL and its password from
//    every reason whatever shape the failure took, and which carries the audience
//    argument for keeping the host, port and name — and the one destination
//    that breaks it, a log drain. This process's stderr stays on its host.
//    (`mokawlon-e6`.)
// 3. THE HEALTH PROBE READS THE SAME HANDLE THE ROUTES READ. The old probe closed
//    over the pool; the routes read `deps.db`. A check wired to its own dependency
//    is an exact check of something else — it could not fail for the reason that
//    mattered, and would have stayed blind after this fix had it kept its own
//    path. (`mokawlon-e6`.)
// 4. THE SESSION MUST CARRY ITS LIMITS. The statement and idle-transaction
//    timeouts — and JIT off (batch J) — live on the role, have no fallback, and
//    are invisible to every suite when missing. Rules 1 and 4 are enforced by
//    `backend/core/src/connection.ts`, which the website shares. (`mokawlon-2f`.)
// 5. NOTHING RAW LEAVES THIS FUNCTION. Everything that runs before the return is
//    inside a converter — `openConnection`'s in core, then the one below — so any failure leaves as a `StartupRefused` —
//    whose message is safe to print — and the pool is ended. The first version
//    built the key set and the probe OUTSIDE it; neither can throw today, which
//    made the property true by circumstance. The plausible next change, checking
//    the PEM at startup instead of per request, would have thrown past the
//    converter and printed whole. (`mokawlon-e6`.)
import pg from 'pg';
import type { ServerDeps } from './server.ts';
import { databaseProbe, reportFailure, type HealthSink } from './health.ts';
import { describeRejection } from '../../core/src/errors.ts';
// The checks themselves live in core: the website's server code is their second
// caller, and two copies of a safety check drift.
import { StartupRefused, openConnection } from '../../core/src/connection.ts';
import { keysFromEnv } from './jwks.ts';
import { authFromEnv } from './auth-config.ts';
import { openRealtime, type Realtime } from './realtime.ts';
import { readKek } from './totp.ts';
import { providerFromEnv } from './nafath-provider.ts';
import { mfaProviderFromEnv } from './nafath-mfa-provider.ts';
import { regaProviderFromEnv } from './rega-provider.ts';
import { storeFromEnv } from './s3-store.ts';

export interface Built {
  deps: ServerDeps;
  /** Ends the pool the routes and the probe share. */
  close(): Promise<void>;
}

/**
 * 0403 (A5). Whether the owner's decision that a listed moderator needs no authenticator code is in force, as a line for
 * the operator's log. A STANDING condition, said at every start the way a mock is (the نفاذ notice below): it is a security
 * posture, and someone should be able to see it without opening the database. NOT in `/health`: that body is public, and
 * «whoever takes over a moderator's phone number holds the panel» is not a sentence for it.
 *
 * It reads the row the way `app_is_moderator()` does — an explicit JSON false opens the gate and nothing else does — so a
 * line that says the code is off is never said of a database that asks for it. Answers `null` when the code is required.
 * A read that fails is a line too and is never thrown: this is a report for a log, a database that cannot answer will say
 * so on its own probe, and a start must not be refused over a sentence.
 */
export async function moderatorCodeNotice(
  db: { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> },
): Promise<string | null> {
  try {
    const { rows } = await db.query(
      "SELECT coalesce((SELECT value -> 'required' = 'false'::jsonb FROM app_config WHERE key = 'moderator_second_factor'), false) AS open");
    const open = rows[0]?.open;
    if (open === false) return null;
    if (open === true) {
      return 'moderators open the admin pages WITHOUT an authenticator code: app_config moderator_second_factor says required=false '
        + "(the owner's decision, 11 Nov 2026); whoever takes over a listed moderator's phone number holds the moderation panel";
    }
    return 'the moderators\' second-factor setting (app_config moderator_second_factor) gave no answer: the code is treated as required';
  } catch (err) {
    // The error's CODE (a SQLSTATE such as 42501, or ECONNREFUSED) and never its message: a message is text a driver wrote, and
    // this line is written for a log by a function that was never handed the connection string to scrub it with.
    const code = (err as { code?: unknown } | null)?.code;
    const said = typeof code === 'string' && /^[A-Za-z0-9_]{1,24}$/.test(code) ? code : 'no error code';
    return `the moderators' second-factor setting (app_config moderator_second_factor) could not be read (${said}): the code is treated as required`;
  }
}

/**
 * Everything `buildServer` needs, from an environment.
 *
 * Takes `env` rather than reading `process.env`, so `main.ts` stays the only file
 * that reads the world and a test builds exactly what the entrypoint builds.
 */
export async function depsFromEnv(
  env: Record<string, string | undefined>, health?: HealthSink,
  /** Where the development code sender writes (`otp-sender.ts`); never used in production. */
  devSink: (line: string) => void = () => {},
): Promise<Built> {
  // The URL, the pool, the role and the limits. `openConnection` refuses rather
  // than throws raw, and ends the pool on any failure — written once in core,
  // because the website's startup prints what it throws too.
  const { db, tx, close } = await openConnection(
    env.DATABASE_URL, (url) => new pg.Pool({ connectionString: url }),
    // A connection lost while idle goes to the same sink as a failed probe: the
    // operator's log, with the reason already scrubbed by core.
    (failure) => reportFailure(health, 'db', `an idle connection was lost: ${failure.reason}`));

  // What only the API needs is built inside a converter as well, so a failure
  // here still leaves as a refusal, names its step, and ends the pool.
  let step = 'the signing keys could not be read';
  try {
    const keys = keysFromEnv(env);
    // Sign-in: absent or malformed, it is UNAVAILABLE rather than the process refused —
    // the public reads and /health keep serving, and the reason is reported once. It reads
    // a PRIVATE key, so `authFromEnv` is total and its reasons name variables only: it
    // never throws into the printer below (the note at the end of this function).
    const signIn = await authFromEnv(env, devSink);
    if (!signIn.ok) reportFailure(health, 'auth', `sign-in is unavailable: ${signIn.reason}`);
    // THE LISTENER: one direct `pg.Client` for `LISTEN realtime` (J7, K3), never a pool slot.
    // pgbouncer's transaction mode cannot carry LISTEN, so `DATABASE_DIRECT_URL` names the
    // server itself when there is a pooler in front; without one the two URLs are one. A
    // listener that cannot open is a REFUSAL like the pool's: a server that starts is one
    // that is hearing. Its failures after start go to the same sink as an idle loss, already
    // scrubbed: `openRealtime` reports a code, never the URL.
    step = 'the realtime listener could not be opened';
    const realtime: Realtime = await openRealtime(env.DATABASE_DIRECT_URL || (env.DATABASE_URL as string),
      (reason) => reportFailure(health, 'realtime', reason));
    // The national-id key (Q1): absent is allowed and reported once — the form's optional
    // field answers 503 — present and malformed is refused, like TOTP_KEK.
    step = 'NID_ENC_KEY is set but is not 32 bytes of base64';
    const nidKey = env.NID_ENC_KEY === undefined || env.NID_ENC_KEY === '' ? null : readKek(env.NID_ENC_KEY);
    if (env.NID_ENC_KEY && nidKey === null) throw new Error('malformed');
    if (nidKey === null) reportFailure(health, 'complaints', 'NID_ENC_KEY is not set: a complaint carrying a national id is refused as unavailable');
    // نفاذ (T1, T2): the provider the environment names — none is allowed and reported once —
    // and the key that hashes an identity; present and malformed is refused like TOTP_KEK.
    step = 'NAFATH_HMAC_KEY is set but is not 32 bytes of base64';
    const nafathHmacKey = env.NAFATH_HMAC_KEY === undefined || env.NAFATH_HMAC_KEY === '' ? null : readKek(env.NAFATH_HMAC_KEY);
    if (env.NAFATH_HMAC_KEY && nafathHmacKey === null) throw new Error('malformed');
    const nafath = providerFromEnv(env);
    if (!nafath.provider) reportFailure(health, 'nafath', nafath.reason ?? 'نفاذ is unavailable');
    else if (nafathHmacKey === null || nidKey === null) reportFailure(health, 'nafath', 'NAFATH_HMAC_KEY and NID_ENC_KEY are both needed for نفاذ: T1 answers 503');
    // A mock is reported as a STANDING condition, not only when refused (50 fix, c8): the
    // log hears it at boot, and /health names the live provider on every read.
    if (nafath.notice) reportFailure(health, 'nafath', nafath.notice);
    const nafathProbe = nafath.provider ? [{ name: 'nafath', run: async () => nafath.provider!.name }] : [];
    // نفاذ in the app (0483): the number flow's provider, said the same way — none is allowed and reported once,
    // a mock is a standing condition — and it needs the same two keys.
    const nafathMfa = mfaProviderFromEnv(env);
    if (!nafathMfa.provider) reportFailure(health, 'nafath_mfa', nafathMfa.reason ?? 'نفاذ in the app is unavailable');
    else if (nafathHmacKey === null || nidKey === null) reportFailure(health, 'nafath_mfa', 'NAFATH_HMAC_KEY and NID_ENC_KEY are both needed for نفاذ in the app: its routes answer 503');
    if (nafathMfa.notice) reportFailure(health, 'nafath_mfa', nafathMfa.notice);
    // REGA (0484): none is allowed and reported once — the checks answer 503 and no property advert can be sent — and
    // a mock is a standing condition, as Nafath's.
    const rega = regaProviderFromEnv(env);
    if (!rega.provider) reportFailure(health, 'rega', rega.reason ?? 'REGA is unavailable');
    if (rega.notice) reportFailure(health, 'rega', rega.notice);
    // The object store (59c): none configured is allowed and reported once — U1/U2 answer 503
    // not_configured — and a half-configured one is REFUSED, its reason naming variables only.
    step = 'the object store is misconfigured';
    const stored = storeFromEnv(env);
    if (!stored.store) reportFailure(health, 'store', stored.reason ?? 'no object store is configured');
    // The owner's decision about the moderators' authenticator code (0403): said at every start while it is in force, and when it
    // could not be read; silent when the code is required. Total, so it cannot refuse a start.
    const moderatorNotice = await moderatorCodeNotice(db);
    if (moderatorNotice !== null) reportFailure(health, 'moderators', moderatorNotice);
    step = 'the health probe could not be built';
    return {
      deps: {
        db, tx, probes: [databaseProbe((sql) => db.query(sql)), ...nafathProbe], keys, health, realtime, nidKey, nafath: nafath.provider, nafathMfa: nafathMfa.provider, nafathHmacKey, rega: rega.provider,
        ...(signIn.ok ? { auth: signIn.auth } : {}),
        ...(stored.store ? { store: stored.store } : {}),
        trustProxy: env.TRUST_PROXY ? env.TRUST_PROXY.split(',').map((x) => x.trim()) : false,
      },
      close: async () => { await realtime.close(); await close(); },
    };
  } catch (err) {
    await close().catch(() => {});
    // THROUGH THE WHOLE DESCRIBER, not the scrubbed boundary — and a `config`
    // refusal is one a strict printer prints in full, on the taxonomy's word that it
    // names a variable and nothing more. That holds only because of what these steps
    // read: `keysFromEnv` cannot throw, and the key is a PUBLIC key. The day this
    // step reads a private key, or fetches a key set from a URL, its failure can
    // carry what `config` promises not to — route it through the boundary then.
    // (`mokawlon-2f`.) The object store's step DOES read a secret, and keeps the
    // promise by construction rather than by luck: `storeFromEnv` throws only
    // sentences it wrote, naming variables, and refuses a malformed endpoint before
    // any client exists — `s3-store.test.ts` pins that no value comes back (59c).
    throw new StartupRefused(`${step}: ${describeRejection(err)}`, 'config');
  }
}
