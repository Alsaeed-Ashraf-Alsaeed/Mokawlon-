// منصة مقاولون — A1-A4: sign-in over HTTP (plan §3, §5).
//
//   POST /api/v1/auth/otp/request   { phone, channel? }        → { expiresInSeconds }
//   POST /api/v1/auth/otp/verify    { phone, code }            → signed in, or { isNew, signupToken }
//   POST /api/v1/auth/firebase      { idToken }                → as otp/verify: SMS, verified by Firebase (0380)
//   POST /api/v1/auth/register      { signupToken, name, role, consents, adult } → signed in
//   POST /api/v1/auth/refresh       { refreshToken? }           → the next pair
//   POST /api/v1/auth/logout        { pushToken? }              → 204, this sign-in ended
//   POST /api/v1/auth/logout-all    {}                          → { revoked }, every sign-in ended
//   POST /api/v1/auth/elevate       { code }                    → { modUntil }, this sign-in a moderator
//
// ## A signed-in request carries its access token
//
// The app sends `Authorization: Bearer <token>`; a browser has only the `mk_at` cookie.
// The token is verified here (`tokens.ts` `makeVerifier`); its account and session become
// the transaction's identity, and the database decides what that identity may do. No
// token is 401 `unauthenticated`, an expired one `token_expired` (the app refreshes and
// retries once), anything else `token_invalid`. The app's header is read only from the
// app, and the cookie only from a browser, so neither path is a way around the other's
// cross-site check.
//
// Every rule is the database's and every step is core's (`core/src/auth.ts`). What lives
// here is HTTP: status codes, the one error envelope, and WHERE THE TOKENS GO.
//
// ## Tokens: in the body for the app, in cookies for a browser
//
// A request carrying `X-Mokawlon-Build` is the app, which keeps its tokens in secure
// storage: they come back in the body. Anything else is a browser: the tokens are HttpOnly
// cookies no script can read, `mk_at` for fifteen minutes on `/`, and `mk_rt` on
// `/api/v1/auth` only, so the refresh token is never sent to a page render. A signup
// ticket goes back in the body either way — it is not a credential for anything but A3.
//
// Beside them a browser gets `mk_in=1`, the one cookie a script CAN read: the website's
// header draws «حسابي» or «دخول» from it on pages that stay static, which neither HttpOnly
// cookie allows. It carries no authority and nothing about the account, only that this
// browser holds a sign-in; it lives as long as `mk_rt` and goes wherever `mk_rt` goes.
//
// ## A browser request from another site is refused
//
// A cookie is sent by the browser whoever asked. So on the cookie path a POST must say it
// came from this site: `Sec-Fetch-Site` of `same-origin` or `none`, or, from a browser
// that sends no such header, an `Origin` equal to the site's. Otherwise 403 `cross_site`
// (plan §3, CSRF). JSON bodies only: Fastify refuses any other content type with 415,
// which a cross-site HTML form cannot send without a preflight.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withActor, withSignIn, type Actor, type TxPool } from '../../core/src/actor.ts';
import {
  elevate, logout, logoutAll, refresh, register, requestCode, tokenHash, verifyCode, verifyFirebase, type Device, type Platform,
  type SignedIn,
} from '../../core/src/auth.ts';
import { amModerator } from '../../core/src/me.ts';
import { cookieValue } from '../../core/src/cookies.ts';
import type { AuthDeps } from './auth-config.ts';
import { matchStep, openSecret } from './totp.ts';

const REFRESH_COOKIE = 'mk_rt';
const ACCESS_COOKIE = 'mk_at';
/** Readable by the website's scripts, so not HttpOnly; set and cleared with `mk_rt`, never alone. */
const SIGNED_IN_COOKIE = 'mk_in';
const REFRESH_PATH = '/api/v1/auth';

const ERROR = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        attemptsRemaining: { type: 'integer' },
        retryAfterSeconds: { type: 'integer' },
        reason: { type: 'string' },
        // Which field a refusal names (`invalid` with `field`): A3's name. Undeclared, fast-json-stringify drops it,
        // the way it dropped `issues` below.
        field: { type: 'string' },
        // `issues` WAS MISSING HERE, AND EVERY 400 IN THE SERVICE WAS SILENTLY LOSING IT.
        //
        // `setErrorHandler` builds `issues` from ajv's report — «/tradeIds must NOT have more
        // than 3 items» — with a comment explaining that it names what to fix and deliberately
        // withholds the value that failed. That reply is then serialised through THIS schema,
        // and `fast-json-stringify` drops any property the schema does not declare. So the
        // work was done, the body was built, and the field-naming half never left the process:
        // callers got `{"error":{"code":"validation_failed"}}` and nothing else.
        //
        // Found by a test asserting the 400 named the field, written while closing a finding
        // whose recommended fix RESTED on the 400 naming the field. The premise was false for
        // both of us until this line existed. Same family as `a-schema-that-strips-cannot-
        // refuse`, on the response side rather than the request side: a schema that strips
        // cannot report either.
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

/** The signed-in answer. The body carries tokens only for the app; the browser's are cookies. */
const SIGNED_IN = {
  type: 'object',
  properties: {
    isNew: { type: 'boolean' },
    accountId: { type: 'string' },
    accessToken: { type: 'string' },
    accessExpiresIn: { type: 'integer' },
    refreshToken: { type: 'string' },
    refreshValidUntil: { type: 'string' },
  },
  required: ['accountId'],
} as const;

export const errorResponses = { 400: ERROR, 401: ERROR, 403: ERROR, 409: ERROR, 412: ERROR, 429: ERROR, 502: ERROR, 503: ERROR };

export interface AuthRouteDeps {
  auth?: AuthDeps;
  tx?: TxPool;
  /** Why sign-in is unavailable, for the log: set when `auth` is absent. */
  unavailableReason?: string;
  /**
   * The server's failure sink (`health.ts` reportFailure): what an operator must hear and
   * a caller must not — a key that opens no secret, clocks that disagree. Never a value.
   */
  report?: (name: string, message: string) => void;
}

/**
 * The app, by its build header. SAFE ONLY WHILE THIS SERVICE SENDS NO CORS HEADERS: a
 * cross-site page cannot set this header, or `Authorization`, without a preflight that
 * nothing here answers — so the app's path skips the cross-site check and reads a Bearer
 * token no browser holds ambiently. Adding CORS reopens both (mokawlon-47, batch 12).
 */
const isApp = (req: FastifyRequest): boolean => typeof req.headers['x-mokawlon-build'] === 'string';

function deviceOf(req: FastifyRequest): Device {
  const build = Number(req.headers['x-mokawlon-build']);
  const platform = String(req.headers['x-mokawlon-platform'] ?? '');
  const ua = req.headers['user-agent'];
  return {
    ip: req.ip,
    platform: (isApp(req) ? (['ios', 'android'].includes(platform) ? platform : null) : 'web') as Platform | null,
    appBuild: Number.isInteger(build) && build > 0 && build < 1_000_000 ? build : null,
    userAgent: typeof ua === 'string' ? ua.slice(0, 300) : null,
  };
}

/** The access token a request presents: the app's Bearer header, or a browser's cookie. */
export function accessToken(req: FastifyRequest): string | null {
  if (isApp(req)) {
    const h = req.headers.authorization;
    const m = typeof h === 'string' ? /^Bearer ([A-Za-z0-9_\-.]{1,4096})$/.exec(h) : null;
    return m ? m[1] : null;
  }
  return cookieValue(req.headers.cookie, ACCESS_COOKIE);
}

/**
 * A browser this API marked signed in, arriving without its access token: `mk_in` lives as long as `mk_rt`, and
 * `mk_at` fifteen minutes, after which the browser drops it (its Max-Age). Asked only when no token arrived. The mark
 * grants nothing: anybody may send it, and all it can earn is a refusal (`signedInOrGuest`). The app sends no cookies.
 */
function lapsedSignIn(req: FastifyRequest): boolean {
  return !isApp(req) && cookieValue(req.headers.cookie, SIGNED_IN_COOKIE) === '1';
}

/** A browser request that did not come from this site: refused on the cookie path. */
export function crossSite(req: FastifyRequest, siteOrigin: string): boolean {
  if (isApp(req)) return false;
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string') return !(site === 'same-origin' || site === 'none');
  return req.headers.origin !== siteOrigin;
}

function cookie(
  name: string, value: string, opts: { path: string; maxAge: number; secure: boolean; readable?: boolean },
): string {
  return [
    `${name}=${encodeURIComponent(value)}`, `Path=${opts.path}`, `Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`,
    ...(opts.readable ? [] : ['HttpOnly']), 'SameSite=Lax', ...(opts.secure ? ['Secure'] : []),
  ].join('; ');
}

/** `mk_in`, beside an `mk_rt` that lives `maxAge` seconds (0: both cleared). */
const signedInCookie = (maxAge: number, secure: boolean) =>
  cookie(SIGNED_IN_COOKIE, maxAge > 0 ? '1' : '', { path: '/', maxAge, secure, readable: true });

async function deliver(
  req: FastifyRequest, reply: FastifyReply, auth: AuthDeps, s: SignedIn, isNew?: boolean,
) {
  const access = await auth.signer.sign({ accountId: s.accountId, sessionId: s.sessionId });
  const base = { accountId: s.accountId, ...(isNew === undefined ? {} : { isNew }) };
  if (isApp(req)) {
    return reply.code(200).send({
      ...base, accessToken: access.token, accessExpiresIn: access.expiresInSeconds,
      refreshToken: s.refreshToken, refreshValidUntil: s.refreshValidUntil,
    });
  }
  const refreshSeconds = (Date.parse(s.refreshValidUntil) - Date.now()) / 1000;
  reply.header('set-cookie', [
    cookie(ACCESS_COOKIE, access.token, { path: '/', maxAge: access.expiresInSeconds, secure: auth.secureCookies }),
    cookie(REFRESH_COOKIE, s.refreshToken, { path: REFRESH_PATH, maxAge: refreshSeconds, secure: auth.secureCookies }),
    signedInCookie(refreshSeconds, auth.secureCookies),
  ]);
  return reply.code(200).send(base);
}

export const fail = (reply: FastifyReply, status: number, code: string, extra: Record<string, unknown> = {}) =>
  reply.code(status).send({ error: { code, ...extra } });

/** A database refusal, by the reason the definer gave — never its message. */
function refusal(err: unknown): { status: number; code: string; reason?: string; field?: string } | null {
  const e = err as { code?: unknown; message?: unknown } | null;
  const msg = typeof e?.message === 'string' ? e.message : '';
  // Core's, not the database's: register refuses a name before it reads the ticket (B2's rule).
  if (msg.startsWith('name_invalid')) return { status: 400, code: 'invalid', field: 'name' };
  if (msg.startsWith('adult_required')) return { status: 400, code: 'invalid', field: 'adult' };
  if (msg.startsWith('ticket_invalid')) return { status: 401, code: 'signup_token_invalid' };
  if (msg.startsWith('already_registered')) return { status: 409, code: 'conflict', reason: 'already_registered' };
  // Core's too: a consent to a version of the terms or the privacy policy that is no longer the published one;
  // and no version published at all, which is the platform's to fix and no screen's (the T-1 review's L1).
  if (msg.startsWith('legal_changed')) return { status: 409, code: 'conflict', reason: 'legal_changed' };
  if (msg.startsWith('legal_unpublished')) return { status: 503, code: 'not_configured' };
  if (/a (deleted|suspended) account does not sign in/.test(msg)) return { status: 403, code: 'account_unavailable' };
  // 0578: a number its account changed away from signs in to nothing, as a deleted account's number does not (the same answer).
  if (msg.startsWith('a number its account changed away from does not sign in')) return { status: 403, code: 'account_unavailable' };
  // A verification already spent on a sign-in. 0220 answers a second verify before this can
  // be reached; held here too, so the answer is the client's to act on and never a 500.
  if (msg.startsWith('proof_missing')) return { status: 400, code: 'no_pending_code' };
  return null;
}

/**
 * The two guards every route after sign-in runs first, for any module that registers
 * routes (auth here, `/me` in `me-routes.ts`): ONE copy, so a later route cannot be
 * given a weaker one.
 *   `ready`    — configured, and not a cross-site cookie request.
 *   `signedIn` — `ready`, then the access token, verified; the account and SESSION it
 *                names become the actor, whose sign-in `withActor` checks is live (0221).
 *   `viewer`   — `signedIn` made optional, for a public read whose answer depends on who
 *                asks: no credentials is a guest, not a 401.
 *   `signedInOrGuest` — the actor of every route that also takes guests, `viewer`'s with them.
 * Each answers null having already replied.
 */
export function guards(deps: AuthRouteDeps) {
  const ready = (req: FastifyRequest, reply: FastifyReply): { auth: AuthDeps; tx: TxPool } | null => {
    if (!deps.auth || !deps.tx) { fail(reply, 503, 'unavailable'); return null; }
    if (crossSite(req, deps.auth.siteOrigin)) { fail(reply, 403, 'cross_site'); return null; }
    return { auth: deps.auth, tx: deps.tx };
  };
  const signedIn = async (req: FastifyRequest, reply: FastifyReply) => {
    const r = ready(req, reply); if (!r) return null;
    const token = accessToken(req);
    if (token === null) { fail(reply, 401, 'unauthenticated'); return null; }
    const v = await r.auth.verifier.verify(token);
    if (!v.ok) { fail(reply, 401, v.code); return null; }
    return { ...r, actor: { role: 'user' as const, accountId: v.accountId, sessionId: v.sessionId }, expiresAt: v.expiresAt };
  };
  /**
   * THE FIRST ADMIN GUARD, and every `/admin` route will copy it — so it is written once
   * here rather than per route.
   *
   * Signed in is not enough and being IN `moderators` is not enough: the elevation is per
   * SESSION and lasts twelve hours (A7, batch 13), so a moderator whose phone was taken and
   * whose sign-in was re-made has a session that is not elevated. (0403: unless the owner has
   * switched the code off, app_config `moderator_second_factor`, when a live sign-in of a
   * listed moderator needs no elevation; nothing else about this guard changes.)
   * `app_is_moderator()` is
   * the one authority — it reads the live session, the live elevation and the live
   * moderators row in one place (0020) — and it is asked INSIDE the actor's own transaction,
   * because it answers about `app_session_id()` and there is no way to ask it about anybody
   * else. Nothing is cached: stepping a moderator down takes effect on the next request.
   *
   * 403 `forbidden`, never 404, and the reason is sharper than "an /admin is not a secret":
   * a 404 from an AUTHORISATION guard must be produced before the row is looked up, or it
   * becomes the oracle it was meant to avoid — and the decision door already answers 404 for
   * "no such row". Two meanings on one code is how a reader comes to confuse "not yours"
   * with "not there" (`mokawlon-a0`, batch 23).
   *
   * THE WINDOW, and the trap in closing it. This check is its own transaction and the
   * handler opens another, so an elevation revoked between them is honoured for that one
   * request. Measured: it cannot leak — calling the queue as a caller whose elevation had
   * just been revoked returns 0 rows, because `listings_board`'s moderator arm is evaluated
   * inside the READ's transaction, so the window costs a 200 with nothing in it.
   *
   * So DO NOT "fix" it by folding the guard and the handler into one transaction.
   * `app_is_moderator()` is STABLE, and within a single transaction its answer may be reused
   * from the snapshot — today that cannot bite, because the guard's call and the door's own
   * re-check are in different transactions. Put them in one and a cached `true` would share
   * a snapshot with a revoked elevation, which is the case nobody has built yet and the one
   * that batch would have to build.
   */
  const elevated = async (req: FastifyRequest, reply: FastifyReply) => {
    const r = await signedIn(req, reply); if (!r) return null;
    const ok = await withActor(r.tx, r.actor, (tx) => amModerator(tx));
    if (!ok) { fail(reply, 403, 'forbidden', { reason: 'not_elevated' }); return null; }
    return r;
  };

  /**
   * The actor of a route that also takes guests — a view (G11, H8, I7, D8), a report (O1), and
   * `viewer`'s reads (D1, D2): the account a token that verifies names, a guest when no token
   * arrives. ONE copy, as for the guards above, because the three routes that each wrote their
   * own all took a lapsed browser sign-in for a guest:
   *
   *   no token                       a guest
   *   no token, the API's own mark   401 `unauthenticated`, as a route that needs a sign-in
   *                                  answers it, so the website refreshes once and asks again
   *                                  (webapp `apiRequest`), as the app does on `token_expired`.
   *                                  Taken for a guest, a signed-in visitor's view counted nobody
   *                                  (the W-2x review's F1), and a report would be nobody's
   *   a token that does not verify   401 with the verifier's code
   *   a token that verifies          the account and session it names
   *
   * Returns null having already replied.
   */
  const signedInOrGuest = async (req: FastifyRequest, reply: FastifyReply, auth: AuthDeps):
    Promise<{ role: 'anon' } | { role: 'user'; accountId: string; sessionId: string } | null> => {
    const token = accessToken(req);
    if (token === null) {
      if (lapsedSignIn(req)) { fail(reply, 401, 'unauthenticated'); return null; }
      return { role: 'anon' };
    }
    const v = await auth.verifier.verify(token);
    if (!v.ok) { fail(reply, 401, v.code); return null; }
    return { role: 'user', accountId: v.accountId, sessionId: v.sessionId };
  };

  /**
   * A sign-in that is OPTIONAL: for a public read whose answer depends on who asks — D1, which
   * leaves out the accounts the caller blocked, and D2, which shows a party its project off the
   * board. The DATABASE decides what the caller may read, from the account the transaction names;
   * this only decides which account that is, and it never widens a guest.
   *
   *   no credentials                 a guest — the route reads on its pool, as nobody
   *   a browser's cookie, cross-site a guest too: the credentials are ignored, never honoured
   *                                  from another site — and the page still answers
   *   sign-in not configured         a guest: a token nobody can check reads as no token
   *   the mark without its token     401 `unauthenticated` (`signedInOrGuest`)
   *   credentials that do not verify 401 with the verifier's code, so the app refreshes and
   *                                  asks again rather than being shown less, silently
   *   credentials that verify        the actor, whose sign-in `withActor` then checks is live
   *                                  (0221): an ended one is 401 `session_revoked` from the
   *                                  server's error handler, as on every signed-in route
   *
   * Returns null having already replied.
   */
  const viewer = async (req: FastifyRequest, reply: FastifyReply):
    Promise<{ guest: true } | { guest: false; tx: TxPool; actor: Actor } | null> => {
    if (!deps.auth || !deps.tx) return { guest: true };
    if (crossSite(req, deps.auth.siteOrigin)) return { guest: true };
    const actor = await signedInOrGuest(req, reply, deps.auth); if (!actor) return null;
    return actor.role === 'anon' ? { guest: true } : { guest: false, tx: deps.tx, actor };
  };

  /** A browser's sign-in cookies, expired: sent by every route that ends a sign-in, whatever the outcome. */
  const clearCookies = (req: FastifyRequest, reply: FastifyReply, auth: AuthDeps) => {
    if (isApp(req)) return;
    reply.header('set-cookie', [
      cookie(ACCESS_COOKIE, '', { path: '/', maxAge: 0, secure: auth.secureCookies }),
      cookie(REFRESH_COOKIE, '', { path: REFRESH_PATH, maxAge: 0, secure: auth.secureCookies }),
      signedInCookie(0, auth.secureCookies),
    ]);
  };
  return { ready, signedIn, elevated, signedInOrGuest, viewer, clearCookies };
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { ready, signedIn, clearCookies } = guards(deps);
  const anon = { role: 'anon' as const };

  // A1
  app.post('/api/v1/auth/otp/request', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['phone'],
        properties: { phone: { type: 'string', maxLength: 32 }, channel: { type: 'string', enum: ['whatsapp', 'sms'] } },
      },
      response: { 200: { type: 'object', properties: { expiresInSeconds: { type: 'integer' } }, required: ['expiresInSeconds'] }, ...errorResponses },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const body = req.body as { phone: string; channel?: 'whatsapp' | 'sms' };
    // The SMS channel is dropped until a Saudi SMS vendor exists (plan §1).
    if (body.channel === 'sms') return fail(reply, 503, 'channel_unavailable', { reason: 'sms' });
    const out = await withActor(r.tx, anon, (tx) =>
      requestCode(tx, r.auth.cfg, { phone: body.phone, channel: 'whatsapp', ip: req.ip }));
    if (out.outcome === 'invalid_phone') return fail(reply, 400, 'invalid_phone');
    if (out.outcome === 'cooldown') {
      reply.header('retry-after', String(out.retryAfterSeconds));
      return fail(reply, 429, 'cooldown', { retryAfterSeconds: out.retryAfterSeconds });
    }
    if (out.outcome === 'daily_limit') return fail(reply, 429, 'daily_limit');
    if (out.outcome === 'ip_limit') return fail(reply, 429, 'rate_limited');
    if (out.code !== null) {
      try {
        await r.auth.sender.send(out.phone, out.code, 'whatsapp', 'sign_in');
      } catch {
        return fail(reply, 502, 'send_failed');
      }
    }
    return reply.code(200).send({ expiresInSeconds: r.auth.cfg.codeTtlSeconds });
  });

  // A2
  app.post('/api/v1/auth/otp/verify', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['phone', 'code'],
        properties: { phone: { type: 'string', maxLength: 32 }, code: { type: 'string', maxLength: 8 } },
      },
      response: {
        200: {
          type: 'object',
          properties: { ...SIGNED_IN.properties, signupToken: { type: 'string' }, signupValidUntil: { type: 'string' } },
          required: ['isNew'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const body = req.body as { phone: string; code: string };
    let out;
    try {
      out = await withSignIn(r.tx, (tx) =>
        verifyCode(tx, r.auth.cfg, { phone: body.phone, code: body.code, device: deviceOf(req) }));
    } catch (err) {
      const known = refusal(err);
      if (known) return fail(reply, known.status, known.code, known.reason ? { reason: known.reason } : {});
      throw err;
    }
    switch (out.outcome) {
      case 'signed_in': return deliver(req, reply, r.auth, out, false);
      case 'new_number':
        return reply.code(200).send({ isNew: true, signupToken: out.signupToken, signupValidUntil: out.signupValidUntil });
      case 'wrong_code': return fail(reply, 400, 'wrong_code', { attemptsRemaining: out.attemptsRemaining });
      case 'too_many_attempts': return fail(reply, 429, 'too_many_attempts');
      case 'ip_limit': return fail(reply, 429, 'rate_limited');
      default: return fail(reply, 400, out.outcome);
    }
  });

  // FIREBASE-SMS (owner, 7 Nov: "sms with firebase"). The client ran Firebase's phone sign-in (the app's
  // verifyPhoneNumber, the site's signInWithPhoneNumber) and sends the ID token Firebase issued; the token's
  // `phone_number` is the number, and nothing the client says beside it is read. Then A2's answers exactly.
  app.post('/api/v1/auth/firebase', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['idToken'],
        properties: { idToken: { type: 'string', minLength: 20, maxLength: 4096 } },
      },
      response: {
        200: {
          type: 'object',
          properties: { ...SIGNED_IN.properties, signupToken: { type: 'string' }, signupValidUntil: { type: 'string' } },
          required: ['isNew'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const firebase = r.auth.firebase;
    if (!firebase) return fail(reply, 503, 'channel_unavailable', { reason: 'sms' });
    const { idToken } = req.body as { idToken: string };
    const checked = await firebase.check(idToken);
    if (!checked.ok) {
      if (checked.code === 'keys_unavailable') {
        deps.report?.('auth', 'FIREBASE-SMS: Google\'s securetoken keys could not be fetched; SMS sign-in answers 503 until they can');
        return fail(reply, 503, 'unavailable');
      }
      return fail(reply, 400, checked.code);
    }
    let out;
    try {
      out = await withSignIn(r.tx, (tx) =>
        verifyFirebase(tx, { phone: checked.phone, idTokenHash: tokenHash(idToken), device: deviceOf(req) }));
    } catch (err) {
      const known = refusal(err);
      if (known) return fail(reply, known.status, known.code, known.reason ? { reason: known.reason } : {});
      throw err;
    }
    switch (out.outcome) {
      case 'signed_in': return deliver(req, reply, r.auth, out, false);
      case 'new_number':
        return reply.code(200).send({ isNew: true, signupToken: out.signupToken, signupValidUntil: out.signupValidUntil });
      case 'token_used': return fail(reply, 409, 'token_used');
      case 'daily_limit': return fail(reply, 429, 'daily_limit');
      case 'ip_limit': return fail(reply, 429, 'rate_limited');
      default: return fail(reply, 400, out.outcome);
    }
  });

  // A3
  app.post('/api/v1/auth/register', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['signupToken', 'name', 'role', 'consents', 'adult'],
        properties: {
          signupToken: { type: 'string', minLength: 20, maxLength: 200 },
          name: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' },
          role: { type: 'string', enum: ['customer', 'contractor'] },
          // The version of each text the person was shown and accepted. Whether it is the published one is
          // the database's to say (account_record_consent); the length is its column's.
          consents: {
            type: 'object', additionalProperties: false, required: ['terms', 'privacy'],
            properties: {
              terms: { type: 'string', minLength: 1, maxLength: 40 },
              privacy: { type: 'string', minLength: 1, maxLength: 40 },
            },
          },
          // 29-a (0580): «أقر بأن عمري 18 سنة أو أكثر» ticked. False is the person's to fix (400 invalid, field adult).
          adult: { type: 'boolean' },
        },
      },
      response: { 200: SIGNED_IN, ...errorResponses },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const body = req.body as {
      signupToken: string; name: string; role: 'customer' | 'contractor'; consents: { terms: string; privacy: string }; adult: boolean;
    };
    let s: SignedIn;
    try {
      s = await withSignIn(r.tx, (tx) => register(tx, {
        signupToken: body.signupToken, role: body.role, name: body.name.trim(), consents: body.consents, adult: body.adult, device: deviceOf(req),
      }));
    } catch (err) {
      const known = refusal(err);
      // Every sign-up is refused until a version is published, which an operator must hear and no caller can fix.
      if (known?.code === 'not_configured') deps.report?.('auth', "A3: app_config has no 'legal' row, so every sign-up is refused until the versions are published");
      if (known) return fail(reply, known.status, known.code, { ...(known.reason ? { reason: known.reason } : {}), ...(known.field ? { field: known.field } : {}) });
      throw err;
    }
    return deliver(req, reply, r.auth, s, true);
  });

  // A4
  app.post('/api/v1/auth/refresh', {
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        properties: { refreshToken: { type: 'string', maxLength: 200 } },
      },
      response: { 200: SIGNED_IN, ...errorResponses },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    // The app sends its token in the body; a browser has it only as the cookie.
    const presented = isApp(req)
      ? (req.body as { refreshToken?: string } | undefined)?.refreshToken
      : cookieValue(req.headers.cookie, REFRESH_COOKIE);
    const out = await withActor(r.tx, anon, (tx) => refresh(tx, { refreshToken: presented, device: deviceOf(req) }));
    if (out.outcome !== 'rotated') {
      if (!isApp(req)) {
        // A dead refresh cookie is cleared, so the browser stops presenting it, and the header's mark with it — and the
        // access token too (the W-2z review's F1): a session the database ended while the token still lives was
        // refused session_revoked on every request until it lapsed, and the site's door asks once more after this
        // refusal, which must then go as a guest, as the app's does once _sessionOver has emptied its store.
        reply.header('set-cookie', [
          cookie(ACCESS_COOKIE, '', { path: '/', maxAge: 0, secure: r.auth.secureCookies }),
          cookie(REFRESH_COOKIE, '', { path: REFRESH_PATH, maxAge: 0, secure: r.auth.secureCookies }),
          signedInCookie(0, r.auth.secureCookies),
        ]);
      }
      return fail(reply, 401, out.outcome === 'unknown' ? 'token_invalid' : 'session_revoked',
        out.outcome === 'unknown' ? {} : { reason: out.outcome });
    }
    return deliver(req, reply, r.auth, out);
  });

  // A5
  app.post('/api/v1/auth/logout', {
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        properties: { pushToken: { type: 'string', maxLength: 400 } },
      },
      response: { ...errorResponses },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const body = (req.body ?? {}) as { pushToken?: string };
    // The cookies go whatever the database answers: a browser asking to sign out is never
    // left holding a token it asked to be rid of. A sign-in already ended is refused by
    // `withActor` (0221) and answered 401 session_revoked by the server's error handler, with
    // the cookies cleared all the same: they were set on the reply before the refusal (the
    // site's logout() relies on it, and auth-routes.db.test.ts holds it, "cleared anyway").
    clearCookies(req, reply, r.auth);
    await withActor(r.tx, r.actor, (tx) => logout(tx, { pushToken: body.pushToken }));
    return reply.code(204).send();
  });

  // A6
  app.post('/api/v1/auth/logout-all', {
    schema: {
      body: { type: 'object', additionalProperties: false, properties: {} },
      response: {
        200: { type: 'object', properties: { revoked: { type: 'integer' } }, required: ['revoked'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    clearCookies(req, reply, r.auth);
    const out = await withActor(r.tx, r.actor, (tx) => logoutAll(tx));
    return reply.code(200).send({ revoked: out.ended });
  });

  // A7. The moderator's authenticator code elevates THIS sign-in for twelve hours; the
  // database decides everything but whether the code is right (0020), which is checked
  // here, against the secret only this process can open. Nothing goes in the token:
  // `app_is_moderator()` reads the elevation live on every request, so stepping down or a
  // revoked moderator takes effect at once, not when a token expires.
  app.post('/api/v1/auth/elevate', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['code'],
        properties: { code: { type: 'string', pattern: '^[0-9]{6}$' } },
      },
      response: {
        200: { type: 'object', properties: { modUntil: { type: 'string' } }, required: ['modUntil'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const key = r.auth.totpKey;
    if (key === null) return fail(reply, 503, 'not_configured');
    const { code } = req.body as { code: string };
    const accountId = r.actor.accountId;
    let format = -1;
    const out = await withActor(r.tx, r.actor, (tx) => elevate(tx, { code, ip: req.ip }, (sealed) => {
      const secret = openSecret(key, accountId, sealed);
      if (secret === null) { format = sealed.length ? sealed[0] : -1; return 'unopened'; }
      return matchStep(secret, code);
    }));
    switch (out.outcome) {
      case 'elevated': return reply.code(200).send({ modUntil: out.modUntil });
      case 'unavailable':
        // The format byte only: never the secret, the key, or which moderator.
        deps.report?.('auth', `A7: a moderator's sealed secret (format ${format}) did not open under TOTP_KEK — `
          + 'the key is not the one that sealed it; no attempt was counted');
        return fail(reply, 503, 'elevation_unavailable');
      case 'wrong_code':
        if (out.clockSkew) {
          deps.report?.('auth', "A7: a code matched this process's clock and the database refused its time step — the two clocks disagree");
        }
        return fail(reply, 403, 'wrong_code');
      case 'forbidden': return fail(reply, 403, 'forbidden');
      case 'not_enrolled': return fail(reply, 412, 'not_enrolled');
      case 'too_many_attempts': return fail(reply, 429, 'too_many_attempts');
      case 'already_elevated': return fail(reply, 409, 'conflict', { reason: 'already_elevated' });
    }
  });
}
