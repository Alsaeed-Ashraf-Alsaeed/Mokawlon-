// منصة مقاولون — the Fastify instance, built from its dependencies.
//
// `buildServer` takes what it needs rather than reaching for it, so a test can
// hand it a probe list and a key set without a database, a network or an
// environment variable. `main.ts` is the only place that reads the world.
import { createHash } from 'node:crypto';
import { STATUS_CODES, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import Fastify, { type FastifyError, type FastifyInstance, type RouteOptions } from 'fastify';
import { healthReport, reportFailure, type HealthSink, type Probe } from './health.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { jwkSet, KeyInvalidError, type SigningKey } from './jwks.ts';
import {
  listContractors, CONTRACTOR_PAGE_SCHEMA, MAX_LIMIT, DEFAULT_LIMIT, SORTS,
  CONTRACTOR_QUERY_SCHEMA,
  type Queryer, type Sort,
} from '../../core/src/contractors.ts';
import {
  resolveContractor, contractorById, CONTRACTOR_DETAIL_SCHEMA,
} from '../../core/src/contractor-detail.ts';
import { LegacyAddressLimited } from '../../core/src/legacy-address.ts';
import {
  listRequests, REQUEST_PAGE_SCHEMA,
  MAX_LIMIT as REQ_MAX_LIMIT, DEFAULT_LIMIT as REQ_DEFAULT_LIMIT,
} from '../../core/src/requests.ts';
import {
  propertyBoardPage, PROPERTY_PAGE_SCHEMA, SORTS as PROP_SORTS,
  MAX_LIMIT as PROP_MAX_LIMIT, DEFAULT_LIMIT as PROP_DEFAULT_LIMIT,
  type Sort as PropSort, type SpecFilter,
} from '../../core/src/properties.ts';
// ONE CLASS, IMPORTED FROM THE MODULE THAT OWNS THE CURSOR. It used to come from
// `requests.ts`; a second paged route defining its own would have been a second
// class, and `instanceof` is nominal — this handler would have matched one of
// them and answered 500 to the other, on the only path a malformed cursor takes.
import {
  listListings, LISTING_PAGE_SCHEMA, SORTS as LIST_SORTS, RENT_PERIODS, type RentPeriod,
  MAX_LIMIT as LIST_MAX_LIMIT, DEFAULT_LIMIT as LIST_DEFAULT_LIMIT,
  listingStrip, LISTING_LIST_SCHEMA, STRIP_MAX as LIST_STRIP_MAX,
  type Sort as ListSort,
} from '../../core/src/listings.ts';
import {
  resolveProperty, resolveClosedProperty, propertyById, PROPERTY_DETAIL_SCHEMA, loadSpecCatalogue,
} from '../../core/src/property-detail.ts';
import { parseSpecFilter, BadSpecFilterError } from '../../core/src/property-spec-filter.ts';
import {
  propertyStrip, similarProperties, PROPERTY_LIST_SCHEMA, STRIP_MAX,
} from '../../core/src/property-related.ts';
import { propertyPlaces, PLACE_INDEX_SCHEMA } from '../../core/src/property-places.ts';
import { placeCatalogue, PLACE_CATALOGUE_SCHEMA, tradeCatalogue, TRADE_CATALOGUE_SCHEMA } from '../../core/src/places.ts';
import { LISTING_CONDITIONS } from '../../core/src/listings.ts';
import {
  contractorReviews, contractorPhotos, REVIEW_PAGE_SCHEMA, PHOTO_PAGE_SCHEMA,
  MAX_LIMIT as C_MAX_LIMIT,
} from '../../core/src/contractor-reviews.ts';
import {
  resolveRequest, requestById, REQUEST_DETAIL_SCHEMA, posterReviews, POSTER_REVIEW_PAGE_SCHEMA, POSTER_REVIEWS_MAX,
} from '../../core/src/request-detail.ts';
import {
  resolveListing, resolveClosedListing, listingById, LISTING_DETAIL_SCHEMA,
} from '../../core/src/listing-detail.ts';
import {
  propertyPins, parseBbox, PIN_LIMIT, PIN_COLLECTION_SCHEMA, type PinQuery,
} from '../../core/src/property-pins.ts';
import {
  listIdeas, ideaByAddress, IDEA_PAGE_SCHEMA, IDEA_ITEM_SCHEMA,
  MAX_LIMIT as IDEA_MAX_LIMIT,
} from '../../core/src/ideas.ts';
import { contractorGeo, GEO_INDEX_SCHEMA } from '../../core/src/contractor-geo.ts';
import { siteStats, SITE_STATS_SCHEMA } from '../../core/src/contractor-stats.ts';
import { appVersion, APP_VERSION_SCHEMA } from '../../core/src/app-version.ts';
import { isNafathRequired, nafathGate, NAFATH_GATE_SCHEMA } from '../../core/src/nafath.ts';
import { isSpecNotWhole, SPEC_NOT_WHOLE } from '../../core/src/spec-filter.ts';
import {
  adStrip, resolveAd, adById, AD_LIST_SCHEMA, AD_DETAIL_SCHEMA,
  STRIP_MAX as AD_STRIP_MAX,
} from '../../core/src/ads.ts';
import {
  resolveTarget, RESOLVE_SCHEMA, RESOLVE_BODY_SCHEMA, type TargetType,
} from '../../core/src/resolve.ts';
import { BadCursorError } from '../../core/src/cursor.ts';
import type { Actor, TxPool } from '../../core/src/actor.ts';
import type { AuthDeps } from './auth-config.ts';
import { guards, registerAuthRoutes } from './auth-routes.ts';
import { registerMeRoutes } from './me-routes.ts';
import { registerListingRoutes } from './listing-routes.ts';
import { registerPropertyRoutes } from './property-routes.ts';
import { registerAdRoutes } from './ad-routes.ts';
import { registerRequestRoutes } from './request-routes.ts';
import { registerQuoteReadRoutes } from './quote-read-routes.ts';
import { registerReviewRoutes } from './review-routes.ts';
import { registerChatRoutes } from './chat-routes.ts';
import { registerDealRoutes } from './deal-routes.ts';
import { registerMilestoneRoutes } from './milestone-routes.ts';
import { registerPropertyReviewRoutes } from './property-review-routes.ts';
import { registerRatingRoutes } from './rating-routes.ts';
import { registerProfileRoutes } from './profile-routes.ts';
import { registerProfileListRoutes } from './profile-list-routes.ts';
import { registerDealTaskRoutes } from './deal-task-routes.ts';
import { registerNotificationRoutes } from './notification-routes.ts';
import { registerStreamRoutes } from './stream-routes.ts';
import { registerComplaintRoutes } from './complaint-routes.ts';
import { registerComplaintAdminRoutes } from './complaint-admin-routes.ts';
import { registerVerificationRoutes } from './verification-routes.ts';
import { registerVerificationAdminRoutes } from './verification-admin-routes.ts';
import { registerReportRoutes } from './report-routes.ts';
import { registerSocialRoutes } from './social-routes.ts';
import { registerViewRoutes } from './views-routes.ts';
import { registerNafathRoutes } from './nafath-routes.ts';
import { registerNafathMfaRoutes } from './nafath-mfa-routes.ts';
import { registerRegaRoutes } from './rega-routes.ts';
import type { RegaProvider } from './rega-provider.ts';
import type { NafathMfaProvider } from './nafath-mfa-provider.ts';
import type { NafathProvider } from './nafath-provider.ts';
import type { Realtime } from './realtime.ts';
import type { ObjectStore } from './object-store.ts';
import { isSessionEnded, withActor } from '../../core/src/actor.ts';

export interface ServerDeps {
  probes: readonly Probe[];
  keys: readonly SigningKey[];
  /** Where probe failures are recorded. The response never carries them. */
  health?: HealthSink;
  /** The database. Absent in the unit suite, which drives the routes without one. */
  db?: Queryer;
  /** A pool that lends a connection for a transaction: the writes' (`actor.ts`). */
  tx?: TxPool;
  /** Sign-in's configuration; absent, the sign-in routes answer 503 (`auth-config.ts`). */
  auth?: AuthDeps;
  /**
   * Told of every route as it is registered, schema included — for a test that walks the WHOLE set
   * (`uuid-patterns.test.ts`). `main.ts` never sets it; absent, nothing is hooked.
   */
  onRoute?: (route: RouteOptions) => void;
  /** Where uploaded bytes go (U1, U2). Absent until a store box exists: those routes 503. */
  store?: ObjectStore;
  /** The LISTEN hub the streams fan out from (J7, K3). Absent: those routes 503. */
  realtime?: Realtime;
  /** The streams' keepalive period in ms — 25 s unless a test shortens it (`stream-routes.ts`). */
  streamPingMs?: number;
  /** `NID_ENC_KEY`: seals a complainant's national id (Q1) and a نفاذ identity (T2). Absent: a form carrying one is 503. */
  nidKey?: Buffer | null;
  /** The نفاذ provider (T1, T2); null when the environment names none. */
  nafath?: NafathProvider | null;
  /** نفاذ in the app: the number flow's provider (0483); null when NAFATH_MFA names none. */
  nafathMfa?: NafathMfaProvider | null;
  /** «تحقق الآن» on the publisher's licences (0484): REGA's provider; null when REGA_PROVIDER names none. */
  rega?: RegaProvider | null;
  /** `NAFATH_HMAC_KEY`: keys the identity's hash (T2). */
  nafathHmacKey?: Buffer | null;
  /**
   * Which proxy's `X-Forwarded-For` to believe for the caller's address — the per-IP
   * sign-in meters key on it. Behind Caddy on the same box that is the loopback; `false`
   * (the default) believes no header, so a direct caller cannot choose its own address.
   */
  trustProxy?: boolean | string | string[];
}

/**
 * The error envelope, once.
 *
 * Every non-2xx response in this file is `{error:{code}}` and it was written out
 * at each of them -- ten copies. An UNDECLARED status is serialised by no schema
 * at all, which on a route whose 200 carries a contact number is the difference
 * between a 404 body and a leak, so declaring them is not optional. That is
 * exactly why it should not cost five lines of boilerplate each time: the
 * cheapest thing to skip should not be the thing that fails open.
 */
const ERROR_ONLY = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

/**
 * The envelope of a route that declares its 400: `issues` IS PART OF THIS SHAPE. Every 400 on such a route is
 * serialised through it, the framework's validation failure included, and a schema that leaves `issues` out strips
 * them — or, as it once was, does not describe the failure at all and turns it into a 500. Three boards wrote it out;
 * C1 needed it when it came to declare its own 400 (NIT-2b); and every other 400 in this file was `ERROR_ONLY` until
 * ISSUES-19, so a validation failure there arrived as `{"error":{"code":"validation_failed"}}` and nothing else. Every
 * route the server registers that declares a 400 is held to carry `issues` in it (test/issues-declared.test.ts).
 */
const ERROR_WITH_ISSUES = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

/**
 * `listing_condition`, hand-copied because `backend/db/schema.ts` cannot be
 * imported from here — TS1294 under `erasableSyntaxOnly` for its runtime enums,
 * and TS2307 for its kysely and postgres-interval imports, both documented in
 * `contractors.ts`. So every enum-derived list in this package is a copy, and a
 * catalogue assertion is the only thing that can hold it to the database.
 *
 * This one fails in the OPPOSITE direction to a response list: a seventh label
 * added to the type would be REFUSED at the door with a 400 rather than dropped
 * from a body. Louder for the caller, equally silent for the suite.
 * (`mokawlon-2f` found it by widening the sweep rather than extending a list.)
 * Pinned in `contractor-reviews.db.test.ts`.
 */
export { LISTING_CONDITIONS } from '../../core/src/listings.ts';

/**
 * THE ROUTER LETS THROUGH EVERY PATH PARAMETER A ROUTE'S SCHEMA ACCEPTS, so each route's own schema is the bound
 * (ENVELOPE-414). find-my-way refuses a parameter longer than `maxParamLength`, 100 by default, before any schema is
 * read. So C8's legacy arm (`/ideas/:address`), whose addresses are Firebase Storage URLs and which declares 900 for
 * exactly that reason, answered 414 to every real one, and its tests passed on addresses of 48 and 72 characters.
 *
 * THE TWO COUNT IN DIFFERENT UNITS, so the bound is TWICE the widest declared, not equal to it (rev11's EN-a).
 * find-my-way measures the decoded parameter's `.length`, in UTF-16 code units; ajv's `maxLength` counts code points.
 * A code point is at most two units: at 900, the idea route's 451 to 900 characters outside the BMP were the router's
 * 414 although its schema accepts them. At twice the widest, every value a schema accepts reaches it, and a value the
 * router lets through over a schema's bound is that schema's 400.
 * Held against every route the server registers by test/envelope.test.ts: none may declare more than half this, one
 * declares exactly half, and the line is driven on both sides in each unit.
 */
export const WIDEST_PARAM = 900;
export const MAX_PARAM_LENGTH = 2 * WIDEST_PARAM;

/**
 * Whether a parsed part of a request (its parameters, query or body) carries U+0000 anywhere: a string, or an object's
 * key or value at any depth. Walked with a stack, not by recursion, so a body nested as deep as its size allows cannot
 * run the walk out of stack (B-NUL).
 *
 * It runs before validation, so it meets any anonymous body at its largest and in any shape, and a body with no NUL is
 * the one it walks to the end. So it allocates nothing per element: arrays by index, objects by their keys, a string
 * looked at where it is met, and only an object pushed. Through `Object.entries`, a pair per element and every value
 * pushed, it cost up to nine times the JSON.parse it follows, and the API up to four and a half times as long to
 * answer the same 400 on a 1 MiB body (rev11's BN-a, measured; this is the walk it prototyped and ran).
 */
export function hasNul(part: unknown): boolean {
  const stack: object[] = [];
  const look = (x: unknown): boolean => {
    if (typeof x === 'string') return x.includes('\u0000');
    if (x !== null && typeof x === 'object') stack.push(x);
    return false;
  };
  if (look(part)) return true;
  while (stack.length > 0) {
    const v = stack.pop() as object;
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) if (look(v[i])) return true;
      continue;
    }
    for (const k of Object.keys(v)) if (k.includes('\u0000') || look((v as Record<string, unknown>)[k])) return true;
  }
  return false;
}

/** The envelope's body for a refusal written outside Fastify, and its length in BYTES, which is what Content-Length counts. */
const REFUSED = '{"error":{"code":"bad_request"}}';
const REFUSED_BYTES = Buffer.byteLength(REFUSED);

/**
 * What the HTTP parser refuses on the socket, before there is a request: a header block over Node's limit, a request
 * that never finished arriving, one that does not parse. Fastify's own statuses (431, 408, 400), in the envelope, and
 * nothing of what was sent (ENVELOPE-414). Fastify's default wrote `{"error":"Request Header Fields Too Large",
 * "message":…}`, outside `{error:{code}}`. A reset connection has nobody left to answer, as in Fastify's own handler.
 */
export function answerClientError(err: NodeJS.ErrnoException, socket: Socket): void {
  if (err.code === 'ECONNRESET' || socket.destroyed) return;
  const status = err.code === 'ERR_HTTP_REQUEST_TIMEOUT' ? 408 : err.code === 'HPE_HEADER_OVERFLOW' ? 431 : 400;
  if (socket.writable) {
    socket.write(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nContent-Length: ${REFUSED_BYTES}\r\n`
      + `Content-Type: application/json; charset=utf-8\r\nConnection: close\r\n\r\n${REFUSED}`);
  }
  socket.destroy(err);
}

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({
    logger: false,
    // AN UNKNOWN FIELD IS A 400, NOT A SILENT STRIP. ajv's `removeAdditional`
    // defaults on under Fastify, so `additionalProperties: false` DELETES the
    // key and answers 200 — measured, and I first wrote the test to expect a
    // 400, saw the 200, and corrected the test. The configuration was the thing
    // that was wrong.
    //
    // Why it matters more than a tidy error: a dropped filter WIDENS. A typo'd
    // `?city=` returns every city and the page renders it as though that were
    // the answer, so the client receives strictly more than it asked for with
    // no signal. Anything that SCOPES has this shape — `?mine=1`,
    // `?status=approved`, a future `?account_id=` — and a permission filter is
    // only the extreme end of it.
    //
    // It applies to request BODIES too, which is the half that does not bite a
    // GET-only service today: a write that answers 200 having ignored a
    // misspelled field is indistinguishable from one that did what was asked.
    // Set here, once, before there are any writes to discover it on.
    //
    // It does NOT cost type coercion — `?limit=5` still arrives as the number 5
    // — which was the reason to hesitate. (`mokawlon-2f`, measured both
    // directions with controls.)
    ajv: { customOptions: { removeAdditional: false } },
    trustProxy: deps.trustProxy ?? false,
    routerOptions: { maxParamLength: MAX_PARAM_LENGTH },
    // WHAT THE FRAMEWORK REFUSES BEFORE A ROUTE IS FOUND ANSWERS IN THE ENVELOPE, AND NAMES NOTHING IT WAS SENT
    // (ENVELOPE-414). A parameter over the bound and a path that does not decode (`%zz`) were written by Fastify
    // itself, `{"error":"Bad Request","code":"FST_ERR_MAX_PARAM_LENGTH","message":"'<the path>' is exceeding…"}`:
    // outside `{error:{code}}`, and the path reflected back, which is the not-found handler's defect (56a) by
    // another door. They now go through the error handler's own body, which keeps a 4xx's status and loses its prose.
    //
    // TWO DOORS STAY OUTSIDE, each with nothing to reach it (rev11's EN-b, enumerated from Node's own server,
    // lib/_http_server.js's parserOnIncoming, and measured): a request that arrives while the server is closing is
    // answered 503 by Fastify's constant body (`return503OnClosing`, no hook in Fastify 5.12); and an HTTP/1.1
    // request with no Host is answered 400 with an empty body by Node itself (`requireHostHeader`, no listener).
    // Neither echoes anything. The app reads each as `bad_request` and the site as `internal`, by its fallback for a
    // body with no code. Node's third answer there, a 503 past `maxRequestsPerSocket`, cannot fire: that is 0.
    frameworkErrors: (err, _req, reply) => route(err, reply),
    clientErrorHandler: answerClientError,
  });
  // AN `Expect:` NODE CANNOT MEET (anything but 100-continue) is 417 in the envelope (rev11's EN-b). With no listener
  // Node answers it itself, with an empty body. 100-continue is not this door: Node answers it and the route runs.
  app.server.on('checkExpectation', (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(417, { 'content-type': 'application/json; charset=utf-8', 'content-length': REFUSED_BYTES, connection: 'close' });
    res.end(REFUSED);
  });
  // Before the first route, so the collector sees every one.
  if (deps.onRoute) app.addHook('onRoute', deps.onRoute);

  // A NUL IS REFUSED AT THE DOOR, IN ANY STRING A REQUEST CARRIES (B-NUL). Postgres text cannot hold U+0000, so a value
  // carrying one passed every schema that does not name it and failed at the bind: a 500 after the route had run, on
  // the eight public routes keyed by `slugOrId` (rev11, measured) and on any text field the same way (projectSummary
  // had its own pattern for it, F3). One hook, before validation and before any route's own hooks, reads the
  // parameters, the query and the body, keys and values at any depth, and answers 400 `validation_failed` naming the
  // part, never a key or the value: the query's and the body's keys are the caller's own. Headers are not read: Node's
  // parser refuses a NUL in one before a route is found, a 400 in the envelope (answerClientError). A path no route
  // matches keeps its one constant answer, 404, whatever it carries (56a).
  app.addHook('preValidation', async (req, reply) => {
    if (req.is404) return;
    const part = hasNul(req.params) ? 'params' : hasNul(req.query) ? 'querystring' : hasNul(req.body) ? 'body' : null;
    if (part !== null) return reply.code(400).send({ error: { code: 'validation_failed', issues: [`${part} must not contain U+0000`] } });
  });

  // Unauthenticated by design — a load balancer holds no token — so everything
  // it returns is public, and it returns no identifiers.
  app.get('/health', async (_req, reply) => {
    const report = await healthReport(deps.probes, deps.health ?? {});
    // `unconfigured` is 503 and not 200: a process that cannot say what it
    // checked has not passed a health check, it has failed to take one.
    const code = report.status === 'ok' ? 200 : 503;
    return reply.code(code).send(report);
  });

  app.get('/api/v1/.well-known/jwks.json', async (_req, reply) => {
    if (deps.keys.length === 0) {
      // No cache header. A cached empty key set outlives the deploy that fixes
      // the configuration, and every verifier holding it refuses every token.
      return reply.code(503).send({ error: { code: 'not_configured' } });
    }
    let set;
    try {
      set = await jwkSet(deps.keys);
    } catch (err) {
      // A key that will not parse is a misconfiguration, not a fault, and it
      // gets the same treatment as an absent one: refuse, say which kind, and
      // do NOT cache — a broken key set poisons every verifier that holds it
      // for as long as the header says.
      if (!(err instanceof KeyInvalidError)) throw err;
      reportFailure(deps.health, 'jwks', err.message);
      return reply.code(503).send({ error: { code: 'key_invalid' } });
    }
    return reply
      .header('cache-control', 'public, max-age=3600')
      .send(set);
  });

  // -------------------------------------------------------------- errors
  //
  // WITHOUT THIS, THE FRAMEWORK ANSWERS IN ITS OWN SHAPE, and the plan's error
  // model says `code` is the only thing a client may switch on. Fastify's own
  // validation failure sends `{statusCode, code: "FST_ERR_VALIDATION", error,
  // message}` — so a client switching on `code` receives a framework constant
  // where a domain code was promised, and a Dart `switch` written against the
  // documented set silently falls through to its default.
  //
  // AND A DECLARED 400 TURNS THAT INTO A 500. This is how it was found rather
  // than reasoned about. D1 declares a 400 response schema for its own
  // `bad_cursor` envelope; Fastify then serialises EVERY 400 on that route
  // through it, including its own validation error, whose shape has no `error`
  // object — so serialisation fails and the answer is
  // `FST_ERR_FAILED_ERROR_SERIALIZATION`, a 500, for a caller who mistyped a
  // query parameter. C1 escaped only because it declared no 400 at all, which
  // was luck rather than design: the first route to describe its own 400 breaks
  // every framework 400 beside it. (C1 declares one since NIT-2b, for
  // `bad_cursor`, as `ERROR_WITH_ISSUES`.)
  //
  // The 500 arm also stops the default handler putting `err.message` in the
  // body. That is the same disclosure the health endpoint was cleaned of, and
  // it would have arrived here by a different door.
  app.setErrorHandler((raw, _req, reply) => {
    // EVERY READ OF THE REJECTION IS INSIDE THIS TRY, and the recovery is a
    // constant — the same structure `describeRejection` carries, and for the
    // same reason. The first version cast and read straight away, and `throw
    // null` made `err.validation` throw INSIDE the error handler, so Fastify
    // fell back to its default and published the message this handler exists to
    // withhold. A handler that crashes hands the request to the thing it
    // replaced. Caught by the non-Error case in `errors.test.ts`, which is the
    // shape `/health` had already taught this codebase to test for.
    try {
      return route(raw, reply);
    } catch {
      // AND IT STILL REPORTS. The first version of this recovery returned the
      // 500 and nothing else, so a rejection that fought being read produced a
      // 500 whose reason went nowhere — the recovery path dropping a duty the
      // path it replaced was carrying, which is a shape this codebase has been
      // bitten by three times now. `describeRejection` is total by
      // construction and `reportFailure` cannot throw, so neither can re-enter
      // this catch.
      reportFailure(deps.health, 'request', describeRejection(raw));
      return reply.code(500).send({ error: { code: 'internal' } });
    }
  });

  // AN UNKNOWN ROUTE ANSWERS IN THE SAME ENVELOPE, AND NAMES NOTHING IT WAS SENT. Fastify's
  // default not-found body is `{message: "Route PUT:/api/v1/push-tokens/<the token> not found",
  // error, statusCode}`. So it reflected the request path back at the caller: a push token sent
  // in a path came straight back in the 404 (56a, graded by mokawlon-b3). And it was not
  // `{error:{code}}`, so the app, which switches on the code, read every unknown route as
  // `bad_request`. One constant answer, whatever was asked.
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: 'not_found' } }));

  /** The body of the handler above. Every read of `raw` happens in here. */
  function route(raw: unknown, reply: Parameters<Parameters<
    FastifyInstance['setErrorHandler']>[0]>[2]) {
    const err = (raw ?? {}) as FastifyError;
    if (Array.isArray(err.validation)) {
      // The ajv messages, and NOT the values that failed. "querystring/limit
      // must be <= 50" tells a developer what to fix; echoing what they sent
      // would put a caller's input back in a response, which is the habit that
      // turns an error body into a reflection surface.
      const issues = err.validation.map((v: { instancePath?: string; message?: string }) => {
        const where = typeof v.instancePath === 'string' && v.instancePath !== ''
          ? v.instancePath : (err.validationContext ?? 'request');
        return `${where} ${String(v.message ?? 'is not valid')}`.trim();
      });
      return reply.code(400).send({ error: { code: 'validation_failed', issues } });
    }
    // A signed-in request whose sign-in has ended (0221): refused by name, from every
    // route, so no route has to remember to catch it.
    if (isSessionEnded(raw)) return reply.code(401).send({ error: { code: 'session_revoked' } });
    // A publish or a contact by an account Nafath has not verified while the switch is on (0498): refused by name from
    // every route, whether core asked first (requireNafath) or a guard of the database raised it, so no route has to
    // remember to catch it. The answer POST /api/v1/properties has always given (property-routes).
    if (isNafathRequired(raw)) return reply.code(403).send({ error: { code: 'forbidden', reason: 'nafath_required' } });
    // A write that put a fraction in a whole-number question of the catalogue (a good, a project; a property once its door
    // passes the flag): refused by name from every route, before anything was written, so no route has to catch it. The
    // body is the code and the question's KEY, a declared catalogue key and never the value sent. 400 and a top-level code
    // like the schema's `validation_failed` and `bad_cursor`, and no `reason` (the app's cubits read `reason ?? code`).
    const wholeField = isSpecNotWhole(raw);
    if (wholeField !== null) return reply.code(400).send({ error: { code: SPEC_NOT_WHOLE, field: wholeField } });
    // A 4xx the framework raised for some other reason keeps its status and
    // loses its prose. Anything else is ours, and the caller learns nothing
    // about it beyond that it happened.
    const status = typeof err.statusCode === 'number'
      && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
    if (status !== 500) return reply.code(status).send({ error: { code: 'bad_request' } });
    // Recorded rather than published — same split as the health probe: the
    // reason goes to whoever is listening, the caller gets a code.
    reportFailure(deps.health, 'request', describeRejection(raw));
    return reply.code(500).send({ error: { code: 'internal' } });
  }

  // ---------------------------------------------------------------- A1-A4
  // Sign-in, in its own module: the first routes that write (11c).
  registerAuthRoutes(app, { auth: deps.auth, tx: deps.tx, report: (name, message) => reportFailure(deps.health, name, message) });
  // B1-B3: the signed-in account's own row (14), behind the same guard.
  registerMeRoutes(app, { auth: deps.auth, tx: deps.tx, store: deps.store });
  registerListingRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerPropertyRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerAdRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerRequestRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerQuoteReadRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerReviewRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerChatRoutes(app, { auth: deps.auth, tx: deps.tx, store: deps.store });
  registerDealRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerMilestoneRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerPropertyReviewRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerRatingRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerProfileRoutes(app, { auth: deps.auth, tx: deps.tx, db: deps.db ?? null });
  registerProfileListRoutes(app, { auth: deps.auth, tx: deps.tx, db: deps.db ?? null });
  registerDealTaskRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerNotificationRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerStreamRoutes(app, { auth: deps.auth, tx: deps.tx, realtime: deps.realtime, pingMs: deps.streamPingMs });
  registerComplaintRoutes(app, { auth: deps.auth, tx: deps.tx, nidKey: deps.nidKey, store: deps.store });
  registerComplaintAdminRoutes(app, { auth: deps.auth, tx: deps.tx, store: deps.store });
  registerVerificationRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerVerificationAdminRoutes(app, { auth: deps.auth, tx: deps.tx, store: deps.store });
  registerReportRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerSocialRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerViewRoutes(app, { auth: deps.auth, tx: deps.tx });
  registerNafathRoutes(app, { auth: deps.auth, tx: deps.tx, nafath: deps.nafath, nafathHmacKey: deps.nafathHmacKey, nidKey: deps.nidKey });
  registerNafathMfaRoutes(app, { auth: deps.auth, tx: deps.tx, nafathMfa: deps.nafathMfa, nafathHmacKey: deps.nafathHmacKey, nidKey: deps.nidKey,
    report: (name, message) => reportFailure(deps.health, `${name}_mfa`, message) });
  registerRegaRoutes(app, { auth: deps.auth, tx: deps.tx, rega: deps.rega, nafathHmacKey: deps.nafathHmacKey,
    report: (name, message) => reportFailure(deps.health, name, message) });

  // ---------------------------------------------------------------- C1
  //
  // The querystring is validated by schema rather than parsed by hand, so a
  // malformed `limit` is a 400 from the framework instead of a `NaN` reaching
  // SQL. `coerceTypes` is on by default, which is what turns `?city=3` into a
  // number — the reason the handler can treat these as typed at all.
  app.get('/api/v1/contractors', {
    schema: {
      // Declared in `contractors.ts` rather than here, because C6's disclosure
      // invariant reads it: the geo index may group only by dimensions this
      // route can filter, and that check must consult THIS declaration rather
      // than a list beside C6.
      querystring: CONTRACTOR_QUERY_SCHEMA,
      // The 503 is declared as well as the 200. Without it Fastify types
      // `reply.code()` to the only status the schema names, and — more to the
      // point — an undeclared status is serialised by no schema at all, which
      // is the one place this route could return an unfiltered object.
      response: {
        200: CONTRACTOR_PAGE_SCHEMA,
        // A cursor this route did not mint (NIT-2b), and the framework's own validation failure, whose `issues`
        // this shape carries (an `ERROR_ONLY` 400 would strip them).
        400: ERROR_WITH_ISSUES,
        // A token that does not verify: the app refreshes and asks again.
        401: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    // Refuses rather than pretending, like the other two: a directory served
    // from no database is an empty directory, which reads as "no contractors".
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks (W-8b), as D1 and G1 are: the directory leaves out the contractors the caller blocked, so the
    // answer is the caller's and is kept out of every shared cache.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const q = req.query as {
      trade?: number; city?: number; region?: number; verified?: boolean; minRating?: number; joinedAfter?: string;
      sort?: Sort; limit?: number; cursor?: string;
    };
    try {
      return await asCaller(who, deps.db, (db) => listContractors(db, q));
    } catch (err) {
      // A MANGLED CURSOR IS 400 AND NAMES ITSELF (NIT-2b), as on every other paged route: C1 answered page one, which
      // the app appends under the rows it already shows.
      if (err instanceof BadCursorError) return reply.code(400).send({ error: { code: 'bad_cursor' } });
      throw err;
    }
  });

  // A CONTRACTOR'S OLD ADDRESS, PAST THE CALLER'S METER (0582, legal issue 31e; the owner, 12 Dec 2026: «31-fix them
  // all»). C2, C3, C4 and H12 each reach a `/contractor/+9665…` address, which answers whether a number is a contractor's;
  // the database answers it 30 times an hour and 100 a day to one caller (`req.ip`, honouring TRUST_PROXY; an IPv6
  // caller by its /64), and past that core throws LegacyAddressLimited. Every route says the same 429, with the hour to
  // wait, and never whether the address it was refused would have answered.
  const LIMITED = Symbol('legacy address limited');
  const legacyMetered = async <T>(reply: { header(k: string, v: string): unknown; code(n: number): { send(b: unknown): unknown } },
                                  run: () => Promise<T>): Promise<T | typeof LIMITED> => {
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof LegacyAddressLimited)) throw err;
      reply.header('retry-after', '3600');
      reply.code(429).send({ error: { code: 'rate_limited' } });
      return LIMITED;
    }
  };

  // ---------------------------------------------------------------- C2
  //
  // THE ONLY ROUTE IN THE READ API WHERE A PHONE NUMBER IS A LEGITIMATE
  // PARAMETER. The site's old contractor pages were `/contractor/+9665…` and
  // `legacy_slugs` keeps those addresses so a year-old link still lands, which
  // means `:slugOrId` accepts one. What follows from that is argued at
  // `resolveContractor`; what belongs here is the answer shape.
  //
  // A LEGACY ADDRESS GETS A REDIRECT AND NO BODY. `mokawlon-e6`'s argument, and
  // it is the cheap half of a hazard whose expensive half cannot be measured
  // until cutover: whoever follows an old link needs to be told where it went,
  // and a full profile keyed by a phone number is more than that needs. The
  // canonical address serves the body. One extra round trip, on a path that is
  // rare by construction and shrinking by design.
  //
  // 404 IS THE SAME ANSWER FOR EVERY REASON — a customer, a suspended
  // contractor, a deleted account, a canary row, a typo. The plan's "customers
  // 404 unless self" is the first half only: `contractor_directory` INNER JOINs
  // `contractor_profiles`, so a customer is simply not in it, and "unless self"
  // needs an authenticated caller, which arrives with Phase D. Said here so
  // nobody reads today's uniform 404 as the finished rule.
  app.get('/api/v1/contractors/:slugOrId', {
    schema: {
      params: {
        type: 'object',
        // Bounded because this string reaches `slug_resolve` as a parameter and
        // no legitimate address is longer than the longest slug.
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: {
        200: CONTRACTOR_DETAIL_SCHEMA,
        // All of them declared, for the reason C1 records: an undeclared status
        // is serialised by no schema at all, and this is the route whose body
        // must never be serialised by no schema at all.
        301: ERROR_ONLY,
        404: ERROR_ONLY,
        // A contractor's old address, asked past the caller's meter (0582, legal issue 31e).
        429: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { slugOrId } = req.params as { slugOrId: string };

    const hit = await legacyMetered(reply, () => resolveContractor(deps.db!, slugOrId, req.ip));
    if (hit === LIMITED) return reply;
    if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });

    if (hit.matchedBy === 'legacy' && hit.slug !== null) {
      // 301, not 302: the address moved at cutover and will not move back.
      // `Location` carries the canonical API path, so a client that follows
      // redirects gets the body with no code of its own — and the body is never
      // the answer to a phone number.
      return reply
        .code(301)
        .header('location', `/api/v1/contractors/${encodeURIComponent(hit.slug)}`)
        .send({ error: { code: 'moved' } });
    }

    const body = await contractorById(deps.db, hit.id, hit.matchedBy);
    // Resolved a moment ago and gone now. Not reachable in a quiet database,
    // and not worth a different code from any other absence.
    if (body === null) return reply.code(404).send({ error: { code: 'not_found' } });
    return body;
  });

  // ---------------------------------------------------------------- D1, D2: who is asking
  //
  // Both answer AS WHOEVER ASKS: D1 leaves out the projects of accounts the caller has blocked. D2
  // used to show a party its project after the project left the board (H5-1b-2); since the closed
  // tab (0317) a closed, hired or finished project is everyone's page, so that reason is gone, but
  // D2 still reads as the caller, because the row policy keeps an arm for the customer's own
  // project — and since W-8g it says whether the caller blocked the project's customer, which only
  // the caller's own `blocks` rows answer. The description is not a reason: public since 0316. So a guest reads on the
  // pool, as nobody, and a signed-in caller reads inside `withActor`, as themselves; neither route
  // has a flag to pass, and the one that forgot `viewer` would answer everybody as a guest — less,
  // never more.
  //
  // AND NEITHER ANSWER MAY BE KEPT FOR SOMEBODY ELSE. The same URL returns a board without their
  // blocked accounts to one caller and with them to another, so a shared cache keyed on the URL
  // alone would serve one to the other: `private` keeps it out of any shared cache, `no-cache`
  // makes the caller's own cache ask again, and `Vary` names the two headers the answer turns on.
  const { viewer } = guards({ auth: deps.auth, tx: deps.tx });
  type Caller = { guest: true } | { guest: false; tx: TxPool; actor: Actor };
  const asCaller = <T>(who: Caller, db: Queryer, work: (q: Queryer) => Promise<T>): Promise<T> =>
    who.guest ? work(db) : withActor(who.tx, who.actor, work);
  const perCaller = (reply: { header(k: string, v: string): unknown }) => {
    reply.header('cache-control', 'private, no-cache');
    reply.header('vary', 'Authorization, Cookie');
  };

  // ---------------------------------------------------------------- D1
  //
  // TWO TABS, EACH A VIEW (0317; the owner, 29 September 2026). `status=open`, the default, is the
  // open board, `request_board`; `status=closed` is «المغلقة», every published project that is no
  // longer open — closed, under way or finished — from `request_shown`, each card saying which.
  // Pending and rejected requests cannot be reached from here at all: the exclusion is the views',
  // not a filter this handler remembers to apply. `status` names a TAB, not a state: a caller
  // asking for `inProgress` gets a 400 naming it rather than a silently ignored filter, which is
  // what `removeAdditional: false` on this server buys.
  //
  // A WIDER BOARD WAS A SCHEMA CHANGE, NOT A QUERYSTRING ONE, and it was made as one: the view, the
  // indexes, and `requests_published_when_shown`, which extends the `published_at` promise to
  // `closed` so the keyset cannot meet a NULL (0317).
  // C3 and C4. One contractor's reviews and one contractor's work, paged.
  //
  // Both resolve the address the way C2 does — a uuid, a canonical slug, or the
  // legacy `/contractor/+966…` phone path — and both answer a legacy address
  // with a 301 rather than a body, for the reason H3 spells out: the address may
  // BE a phone number and the reply must not repeat it.
  for (const [suffix, run, schema] of [
    ['reviews', contractorReviews, REVIEW_PAGE_SCHEMA],
    ['photos', contractorPhotos, PHOTO_PAGE_SCHEMA],
  ] as const) {
    app.get(`/api/v1/contractors/:slugOrId/${suffix}`, {
      schema: {
        params: {
          type: 'object',
          properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
          required: ['slugOrId'],
        },
        querystring: {
          type: 'object',
          properties: {
            limit: { type: 'integer', minimum: 1, maximum: C_MAX_LIMIT },
            cursor: { type: 'string', minLength: 1, maxLength: 400 },
          },
          additionalProperties: false,
        },
        response: { 200: schema, 301: ERROR_ONLY, 400: ERROR_WITH_ISSUES,
                    404: ERROR_ONLY, 429: ERROR_ONLY, 503: ERROR_ONLY },
      },
    }, async (req, reply) => {
      if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
      const { slugOrId } = req.params as { slugOrId: string };
      const q = req.query as { limit?: number; cursor?: string };

      const hit = await legacyMetered(reply, () => resolveContractor(deps.db!, slugOrId, req.ip));
      if (hit === LIMITED) return reply;
      if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });
      if (hit.matchedBy === 'legacy' && hit.slug !== null) {
        return reply
          .code(301)
          .header('location',
                  `/api/v1/contractors/${encodeURIComponent(hit.slug)}/${suffix}`)
          .send({ error: { code: 'moved' } });
      }

      try {
        return await run(deps.db, hit.id, q);
      } catch (err) {
        // A MANGLED CURSOR IS 400 AND NAMES ITSELF, never a silent first page —
        // answering page one would restart a caller's pagination and read to
        // them as the list having changed.
        if (err instanceof BadCursorError) {
          return reply.code(400).send({ error: { code: 'bad_cursor' } });
        }
        throw err;
      }
    });
  }

  // ---------------------------------------------------------------- H12
  //
  // A legacy notification target, turned into an address this API serves. The
  // inbox keeps three months, so a tap on an old notification has to land
  // somewhere and none of those ids means anything here.
  //
  // A POST, WHERE §5 SAYS `GET /resolve?type&id`. Three of the seven target
  // shapes contain a phone — `worker` is a bare one, `good` and `request` are
  // `{ownerPhone}/{date}` — and a querystring reaches an access log exactly as a
  // path does. H3 keeps its GET because a listing's legacy address is a public
  // URL that crawlers still hold; nothing points at this one, so the GET buys
  // nothing to trade. Q2 is the precedent: a lookup made a POST because its
  // input carries a phone. `resolve.ts` has the argument in full; it is the only
  // deliberate deviation from the plan in Phase B.
  app.post('/api/v1/resolve', {
    schema: {
      body: RESOLVE_BODY_SCHEMA,
      response: { 200: RESOLVE_SCHEMA, 400: ERROR_WITH_ISSUES, 404: ERROR_ONLY, 429: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { type, id } = req.body as { type: TargetType; id: string };

    // A `worker` target is a contractor's old address, a bare phone: metered like C2 (0582, legal issue 31e).
    const hit = await legacyMetered(reply, () => resolveTarget(deps.db!, type, id, req.ip));
    if (hit === LIMITED) return reply;
    // ONE ANSWER FOR EVERY MISS, and no `details`. Unknown address,
    // resolved-but-deleted and resolved-but-no-longer-public are one 404:
    // telling them apart would say which addresses once existed. And the reply
    // never repeats the id, because for three of the seven types that would put
    // a phone into whatever the client logs — the exposure moved, not closed.
    if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });
    return hit;
  });

  // ---------------------------------------------------------------- I1, I2
  //
  // The sponsored strip and one sponsored advert.
  //
  // I1 TAKES A CITY WHERE G2 AND H2 TAKE NOTHING. An advertiser buys a city, so
  // a Riyadh reader shown a Jeddah advertiser has been served neither, and
  // `sponsored_ads_strip_city` exists for it. See `ads.ts` for why the other two
  // strips are right to refuse a filter and this one is right to take one.
  app.get('/api/v1/ads/strip', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: AD_STRIP_MAX },
          city: { type: 'integer', minimum: 1 },
        },
      },
      response: { 200: AD_LIST_SCHEMA, 400: ERROR_WITH_ISSUES, 401: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks, like G2 (W-8f): the ads of a publisher the caller blocked are left out.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    return await asCaller(who, deps.db, (db) => adStrip(db, req.query as { limit?: number; city?: number }));
  });

  app.get('/api/v1/ads/:slugOrId', {
    schema: {
      params: {
        type: 'object',
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: { 200: AD_DETAIL_SCHEMA, 301: ERROR_ONLY, 404: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { slugOrId } = req.params as { slugOrId: string };

    const hit = await resolveAd(deps.db, slugOrId);
    if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });

    // 301 to the canonical slug and no body, as G5 and H3 do. The legacy address
    // an advert was minted under is not a phone here — `sponsoredAd` legacy keys
    // are Firestore ids — but the reply carrying no body keeps one rule for all
    // three detail routes rather than three rules a reader has to check.
    if (hit.matchedBy === 'legacy' && hit.slug !== null) {
      return reply
        .code(301)
        .header('location', `/api/v1/ads/${encodeURIComponent(hit.slug)}`)
        .send({ error: { code: 'moved' } });
    }

    const body = await adById(deps.db, hit.id);
    if (body === null) return reply.code(404).send({ error: { code: 'not_found' } });
    return body;
  });

  // ---------------------------------------------------------------- S1
  //
  // The build gate's own configuration, and the one route an unsupported build
  // must always reach. When the build gate lands (§3) this is on its exemption
  // list beside `/health`, JWKS, T2 and the complaints routes — a wall whose door
  // is behind the wall is not a door.
  //
  // 300 seconds, as the plan specifies: read on every launch, changed a handful
  // of times in the product's life, and the one edit that matters is made hours
  // before it needs to take effect (§13b step iii waits for the store pages).
  app.get('/api/v1/config/app-version', {
    schema: {
      querystring: { type: 'object', additionalProperties: false, properties: {} },
      response: { 200: APP_VERSION_SCHEMA, 400: ERROR_WITH_ISSUES, 503: ERROR_ONLY },
    },
  }, async (_req, reply) => {
    // 503 AND NOT A FABRICATED ZERO. Returning `minBuild: 0` here would be
    // indistinguishable from a real answer meaning "no gate", so a database
    // outage would silently disarm the gate for as long as it lasted. The client
    // fails open on any error of its own accord — `AppVersionGate.check`, under
    // "Failing open is the point" in `app_version_gate.dart` — so the open
    // outcome is reached either way, and this way it is reached by a client
    // deciding rather than by a server asserting something untrue.
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    reply.header('cache-control', 'public, max-age=300');
    return await appVersion(deps.db);
  });

  // ---------------------------------------------------------------- the نفاذ gate
  //
  // Whether publishing a property needs the badge, for the app's API build: it
  // words the composer, the verification screen, the profile tab's banner and
  // the prompt after sign-in by it, as it read Firebase's `/config/nafath`, which
  // `firestore.rules` lets every reader see. It only words screens —
  // `trg_property_nafath` decides, on the write. The site needs no route: where
  // its pages run on the new backend they call `nafathGate` in-process.
  //
  // Unsigned, as S1: it names nobody, and a switch that is the same for everyone
  // does not belong in B1's per-account answer. NOT for the build gate's
  // exemption list when that lands: a refused build has no composer to word.
  app.get('/api/v1/config/nafath', {
    schema: {
      querystring: { type: 'object', additionalProperties: false, properties: {} },
      response: { 200: NAFATH_GATE_SCHEMA, 400: ERROR_WITH_ISSUES, 503: ERROR_ONLY },
    },
  }, async (_req, reply) => {
    // 503 and not a fabricated `false`, as S1: the app reads the gate off on any
    // failure of its own accord (`NafathConfig.fetch`).
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    reply.header('cache-control', 'public, max-age=300');
    return await nafathGate(deps.db);
  });

  // ---------------------------------------------------------------- C5
  //
  // The homepage's trust strip. Static segment, so it cannot be read as a slug
  // for the same reason `geo` cannot.
  //
  // NO PARAMETERS AT ALL, AND THAT IS A DISCLOSURE BOUNDARY rather than an
  // API-surface preference (`mokawlon-e6`). A count leaks about individuals when
  // it can be SLICED: give a caller a predicate and a narrow cell reaching 1
  // identifies a person — the small-cell question C6 has to manage, where `?city`
  // can drive a city×trade pair to one. This endpoint forecloses it by
  // construction: `siteStats(db)` takes no argument, the querystring schema
  // declares no properties, and `removeAdditional: false` makes an unknown key a
  // 400 rather than a silent strip. There is no cell to collapse because the SQL
  // accepts no predicate.
  //
  // So the 400-on-a-parameter test is not tidiness either — it is what catches a
  // slice being added quietly. Anyone adding `?city` here is opening the
  // k-anonymity question, not extending a filter. Cache-Control is 300 seconds — the
  // figures move slowly, the query costs 30 ms of RLS evaluation at today's
  // directory size (see `contractor-stats.ts`), and a homepage is the most
  // crawled URL on the site. This is the caller-side cache G4 and C6 say belongs
  // to the caller; here the caller is every browser and the header IS the cache.
  app.get('/api/v1/contractors/stats', {
    schema: {
      querystring: { type: 'object', additionalProperties: false, properties: {} },
      response: { 200: SITE_STATS_SCHEMA, 400: ERROR_WITH_ISSUES, 503: ERROR_ONLY },
    },
  }, async (_req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    reply.header('cache-control', 'public, max-age=300');
    return await siteStats(deps.db);
  });

  // ---------------------------------------------------------------- C6
  //
  // The city and city×trade index behind the landing pages. Registered BEFORE
  // `/contractors/:slugOrId` in this file for readability only — find-my-way
  // matches a static segment ahead of a parametric one regardless of order, so
  // `geo` can never be read as a slug. `contractors.db.test.ts` holds that.
  //
  // No `MIN_FOR_PAGE` parameter: the floor is a product rule the caller applies,
  // for G4's reason — the sitemap wants the pairs above it and the directory
  // wants every pair that exists, and an endpoint that filtered could serve only
  // one of them.
  app.get('/api/v1/contractors/geo', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: { city: { type: 'integer', minimum: 1 } },
      },
      response: { 200: GEO_INDEX_SCHEMA, 400: ERROR_WITH_ISSUES, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { city } = req.query as { city?: number };
    return await contractorGeo(deps.db, city);
  });

  // ---------------------------------------------------------------- C7, C8
  //
  // The gallery of finished work, and one photograph of it.
  //
  // `trade` and `city` select the photograph's own where it names them, else its
  // contractor's (0203's override); the city is stored for its index (0335), and
  // `region` reads that city's region, stored beside it for its own index (0546). The
  // header of `ideas.ts` has the measurements, and why the photo row's columns
  // were once not read and are now.
  app.get('/api/v1/ideas', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          // The columns' own range (smallint): a number past it is the database's 22003, which would be a 500.
          trade: { type: 'integer', minimum: 1, maximum: 32767 },
          city: { type: 'integer', minimum: 1, maximum: 32767 },
          // A whole region, as C1's `region` (0546): a region's own entry is filtered as its region (0334).
          region: { type: 'integer', minimum: 1, maximum: 32767 },
          limit: { type: 'integer', minimum: 1, maximum: IDEA_MAX_LIMIT },
          cursor: { type: 'string', minLength: 1, maxLength: 400 },
        },
      },
      // 401: a token that does not verify; the app refreshes and asks again.
      response: { 200: IDEA_PAGE_SCHEMA, 400: ERROR_WITH_ISSUES, 401: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks (W-8c), as D1, G1 and C1 are: the gallery leaves out the contractors the caller blocked, so the
    // answer is the caller's and is kept out of every shared cache.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    try {
      return await asCaller(who, deps.db, (db) => listIdeas(db, req.query as Record<string, never>));
    } catch (err) {
      if (err instanceof BadCursorError) {
        return reply.code(400).send({ error: { code: 'bad_cursor' } });
      }
      throw err;
    }
  });

  // ADDRESS may be a percent-encoded image URL — the id the old site computed
  // from the photograph, since a photograph had no document to be identified by.
  // The router hands it over DECODED, which is one decode past the stored id;
  // `ideaByAddress` re-encodes rather than trusting either spelling. The bound
  // is 900 rather than 200 because a Firebase Storage URL escaped twice is long,
  // and a short bound would 400 exactly the addresses this arm exists for. The
  // router's own bound did just that, as a 414, until it was held above this one
  // (`MAX_PARAM_LENGTH`, twice the widest, ENVELOPE-414).
  app.get('/api/v1/ideas/:address', {
    schema: {
      params: {
        type: 'object',
        properties: { address: { type: 'string', minLength: 1, maxLength: 900 } },
        required: ['address'],
      },
      response: { 200: IDEA_ITEM_SCHEMA, 301: ERROR_ONLY, 404: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { address } = req.params as { address: string };

    const hit = await ideaByAddress(deps.db, address);
    if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });

    // 301 to the id, and no body — redirect hygiene, so a crawler or a cache
    // learns the canonical address instead of keeping the computed one alive.
    //
    // AN EARLIER VERSION JUSTIFIED THIS AS KEEPING THE FIREBASE STORAGE HOST OUT
    // OF CACHES, AND THAT WAS AIMED ONE LAYER AWAY FROM THE REAL PROBLEM
    // (`mokawlon-e6`). `contractor_portfolio.image_url` is stored verbatim by the
    // loader — no rewrite exists anywhere in the ETL — so every idea card C7
    // serves, and the 200 body of this very route's canonical arm, already carry
    // that hostname. Hiding it in the rare legacy 301 protects a string that is
    // on every other response. Unlike H3, where the address may BE a phone, there
    // is nothing here a reply must avoid repeating.
    //
    // Where the concern is real it is CUTOVER READINESS, not caching, and it is
    // bigger than this route: e6 measured 1,901 contractor and portfolio URLs,
    // all on `firebasestorage`, plus property images on Google hosts. The plan
    // (§7) calls for a pure `rewrite_urls()` and none exists — `files.mokawlon.com`
    // appears nowhere in the loader. The rows migrate perfectly and the object
    // reference points off-platform, so no row-count check can see it. Raised for
    // the phase, not fixed here.
    if (hit.matchedBy === 'legacy') {
      return reply
        .code(301)
        .header('location', `/api/v1/ideas/${hit.item.id}`)
        .send({ error: { code: 'moved' } });
    }
    return hit.item;
  });

  app.get('/api/v1/requests', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          trade: { type: 'integer', minimum: 1 },
          // «تناسب خدماتي» (H5-0b-1): any of these, or none — `?trades=3&trades=17`. Twenty at
          // most, the contractor's own ceiling (`contractor_trades.ordinal BETWEEN 1 AND 20`).
          trades: { type: 'array', minItems: 1, maxItems: 20, uniqueItems: true,
                    items: { type: 'integer', minimum: 1, maximum: 32767 } },
          city: { type: 'integer', minimum: 1 },
          region: { type: 'integer', minimum: 1 },
          postedAfter: { type: 'string', format: 'date-time' },
          // Which tab (0317). A cursor belongs to its tab: one minted on the other is a 400.
          status: { type: 'string', enum: ['open', 'closed'], default: 'open' },
          limit: { type: 'integer', minimum: 1, maximum: REQ_MAX_LIMIT,
                   default: REQ_DEFAULT_LIMIT },
          cursor: { type: 'string', maxLength: 200 },
        },
        // ONE OR THE OTHER: `trade` is exact and `trades` lets the uncategorised in, so the two
        // together ask two different questions — answered with a 400, not with a guess at which.
        not: { required: ['trade', 'trades'] },
      },
      response: {
        200: REQUEST_PAGE_SCHEMA,
        // `issues` IS PART OF THIS SHAPE, and leaving it out would recreate the
        // defect this route's 400 declaration caused in the first place: a
        // validation failure serialised through a schema that does not describe
        // it comes back as a 500.
        400: ERROR_WITH_ISSUES,
        // A token that does not verify: the app refreshes and asks again.
        401: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const q = req.query as {
      trade?: number; trades?: number[]; city?: number; region?: number;
      postedAfter?: string; status?: 'open' | 'closed'; limit?: number; cursor?: string;
    };
    try {
      return await asCaller(who, deps.db, (db) => listRequests(db, q));
    } catch (err) {
      // A cursor this route did not mint is the caller's error and gets a 400.
      // Answering the first page instead would silently restart their paging,
      // which reads to them as the board having changed under them.
      if (err instanceof BadCursorError) {
        return reply.code(400).send({ error: { code: err.code } });
      }
      throw err;
    }
  });

  // ---------------------------------------------------------------------
  // G1 — the property board
  // ---------------------------------------------------------------------
  // THE LEAD PRODUCT'S FIRST ENDPOINT. Three routes came before it and all three
  // were in the secondary half of the product; the argument for the ordering is
  // in `properties.ts`.
  //
  // `additionalProperties: false` REFUSES rather than strips here, because this
  // server sets `removeAdditional: false`. That matters most for a board: ajv's
  // default DELETES an unknown key and answers 200, so a typo'd filter does not
  // fail closed, it WIDENS — `?propertyTyp=villa` would return every property in
  // the Kingdom and the page would render it as the answer.
  //
  // `offerGroup` and `type` are strings straight from the catalogue and reach SQL
  // as bound parameters, never as concatenated text; `sort` is the one value that
  // chooses a column, and `propertyBoardPage` re-derives it from a constant in its
  // own file rather than trusting this schema, and `property_board_sql` (0493) once
  // more from its own four.
  //
  // THROUGH `property_board_page` (0493), a SECURITY DEFINER read, so the planner has
  // the table's statistics that row security withholds: a price bound against its own
  // order and a type's own questions cost the whole slice without them.
  app.get('/api/v1/properties', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          offerGroup: { type: 'string', maxLength: 40 },
          // ONE key, no comma; a whole PropertyGroup is `types`, repeated (53c, the shape H1's
          // `categories` took in 53b): ajv coerces a single `types=x` to ['x']; empty is refused.
          type: { type: 'string', maxLength: 60, pattern: '^[^,]+$' },
          types: { type: 'array', items: { type: 'string', maxLength: 60, pattern: '^[^,]+$' }, minItems: 1, maxItems: 15 },
          city: { type: 'integer', minimum: 1 },
          region: { type: 'integer', minimum: 1 },
          district: { type: 'integer', minimum: 1 },
          priceMin: { type: 'number', minimum: 0 },
          priceMax: { type: 'number', minimum: 0 },
          areaMin: { type: 'number', minimum: 0 },
          areaMax: { type: 'number', minimum: 0 },
          postedAfter: { type: 'string', format: 'date-time' },
          // From 1: a stated zero is stored as no count, so a threshold of 0 would
          // pass listings that state none — the website's picker offers 1 to 6.
          rooms: { type: 'integer', minimum: 1, maximum: 50 },
          baths: { type: 'integer', minimum: 1, maximum: 50 },
          floors: { type: 'integer', minimum: 1, maximum: 50 },
          // The ONE type's own questions (pfields batch 4): a JSON object, read against the catalogue in code
          // (`parseSpecFilter`); anything it cannot read exactly is 400 `bad_spec_filter`, never ignored.
          spec: { type: 'string', maxLength: 2000 },
          sort: { type: 'string', enum: [...PROP_SORTS] },
          limit: { type: 'integer', minimum: 1, maximum: PROP_MAX_LIMIT,
                   default: PROP_DEFAULT_LIMIT },
          cursor: { type: 'string', maxLength: 200 },
        },
      },
      response: {
        200: PROPERTY_PAGE_SCHEMA,
        // `issues` is part of this shape. Leaving it out recreates the defect a
        // 400 declaration caused on the contractors route: a validation failure
        // serialised through a schema that does not describe it becomes a 500.
        400: ERROR_WITH_ISSUES,
        // A token that does not verify: the app refreshes and asks again.
        401: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks (W-8a), as D1 is: the board leaves out the advertisers the caller blocked, so the answer is
    // the caller's and is kept out of every shared cache.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const { spec, ...q } = req.query as {
      offerGroup?: string; type?: string; types?: string[]; city?: number; region?: number;
      district?: number; priceMin?: number; priceMax?: number; areaMin?: number;
      areaMax?: number; postedAfter?: string; rooms?: number; baths?: number; floors?: number;
      spec?: string; sort?: PropSort; limit?: number; cursor?: string;
    };
    try {
      return await asCaller(who, deps.db, async (db) => propertyBoardPage(db, {
        ...q,
        specFilters: spec === undefined ? undefined : parseSpecFilter(await loadSpecCatalogue(db), { ...q, spec }),
      }));
    } catch (err) {
      if (err instanceof BadCursorError) {
        return reply.code(400).send({ error: { code: err.code } });
      }
      if (err instanceof BadSpecFilterError) {
        return reply.code(400).send({ error: { code: err.code, issues: [err.reason] } });
      }
      throw err;
    }
  });

  // ---------------------------------------------------------------------
  // H1 — the marketplace board
  // ---------------------------------------------------------------------
  // 623 production rows, the largest body of real content in the migration.
  //
  // `condition` and `sort` are enum-constrained; `offerGroup`, `category` and
  // `brand` are catalogue strings bound as parameters. `brand` is folded on both
  // sides with `ar_fold` inside the query and matched from its first letters (0478), so the schema's job here is only to
  // bound its length.
  app.get('/api/v1/listings', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: {
          offerGroup: { type: 'string', maxLength: 40 },
          // ONE key, no comma: `cement,steel` used to be accepted and compared as one literal
          // (an empty board, silently). Several keys are `categories` (53b fix, c8).
          category: { type: 'string', maxLength: 60, pattern: '^[^,]+$' },
          // A whole group at once — what the board's primary filter is. ajv coerces a single
          // `categories=x` to ['x']; an empty list is refused rather than read as "everything".
          categories: { type: 'array', items: { type: 'string', maxLength: 60, pattern: '^[^,]+$' }, minItems: 1, maxItems: 10 },
          city: { type: 'integer', minimum: 1 },
          region: { type: 'integer', minimum: 1 },
          district: { type: 'integer', minimum: 1 },
          condition: { type: 'string',
                       enum: [...LISTING_CONDITIONS] },
          brand: { type: 'string', maxLength: 60 },
          deliveryOnly: { type: 'boolean' },
          qtyMin: { type: 'number', minimum: 0 },
          priceMin: { type: 'number', minimum: 0 },
          priceMax: { type: 'number', minimum: 0 },
          postedAfter: { type: 'string', format: 'date-time' },
          // Goods B9: a hire's period (the rent tab), a sale's unit (the sale tab, one type). Each is refused off its tab below.
          period: { type: 'string', enum: [...RENT_PERIODS] },
          unit: { type: 'string', minLength: 1, maxLength: 40 },
          sort: { type: 'string', enum: [...LIST_SORTS] },
          limit: { type: 'integer', minimum: 1, maximum: LIST_MAX_LIMIT,
                   default: LIST_DEFAULT_LIMIT },
          cursor: { type: 'string', maxLength: 200 },
        },
      },
      response: {
        200: LISTING_PAGE_SCHEMA,
        400: ERROR_WITH_ISSUES,
        // A token that does not verify: the app refreshes and asks again.
        401: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks (W-8a), as G1 is: the board leaves out the sellers the caller blocked, so the answer is the
    // caller's and is kept out of every shared cache.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const q = req.query as {
      offerGroup?: string; category?: string; categories?: string[]; city?: number; region?: number;
      district?: number; condition?: string; brand?: string; deliveryOnly?: boolean;
      qtyMin?: number; priceMin?: number; priceMax?: number; postedAfter?: string;
      period?: RentPeriod; unit?: string;
      sort?: ListSort; limit?: number; cursor?: string;
    };
    // Goods B9: a filter off its tab is refused, never dropped. A period is a hire's; a unit is a sale's, and means something only within
    // ONE type (its units are the type's). Dropped, either would answer a board the asker did not ask for and read as filtered.
    if (q.period !== undefined && q.offerGroup !== 'rent') {
      return reply.code(400).send({ error: { code: 'period_off_tab', issues: ['period'] } });
    }
    if (q.unit !== undefined && (q.offerGroup !== 'sale' || q.category === undefined || q.categories !== undefined)) {
      return reply.code(400).send({ error: { code: 'unit_off_tab', issues: ['unit'] } });
    }
    try {
      return await asCaller(who, deps.db, (db) => listListings(db, q));
    } catch (err) {
      if (err instanceof BadCursorError) {
        return reply.code(400).send({ error: { code: err.code } });
      }
      throw err;
    }
  });

  // ---------------------------------------------------------------------
  // G5 — one property's page
  // ---------------------------------------------------------------------
  // The click-through from G1, and the endpoint the view/response split was
  // designed around: `contact_phone`, `national_address` and `location_url` are carried HERE and dropped on the
  // board. A buyer deciding needs the number to call and the licence to check; a card in a grid needs
  // neither. The licence NUMBERS are not on this page for anybody since 0484 and pwR5-PQ, but for two: the REGA ad
  // licence's, which every viewer reads, and the broker's FAL (a broker's or an agent's advert, not «مطلوب»; the owner,
  // 7 Dec 2026). The extra licence number is blanked and its mark sent (`extraLicensed`, as `falVerified` is the FAL's),
  // and each spec licence's number is taken out of `specs` and its question named in `specLicences`. The owner's own copy (`/me/properties/:id`) and the moderators' queue row keep every number.
  //
  // A LEGACY ADDRESS GETS A REDIRECT AND NO BODY, exactly as C2 does. Whoever
  // follows an old marketplace link needs to be told where it went, and the
  // canonical address serves the page. `/properties/{firestoreId}` is one of the
  // legacy forms the ETL records.
  //
  // 404 IS THE SAME ANSWER FOR EVERY REASON — rejected, expired, sold, deleted,
  // a lapsed advertising licence, a suspended owner, or a typo. `properties_live`
  // carries seven conditions and a caller cannot tell which one refused them,
  // which is the point.
  // H3. One listing's page — the click-through from H1, and the endpoint whose
  // ADDRESS can be a phone number. See `listing-detail.ts`: the legacy
  // `{phone}__{date}` form is resolved here and answered with a 301, and the
  // exposure that matters is the webapp's platform log rather than anything
  // this handler writes — the API logs no request paths at all.
  // ---------------------------------------------------------------- H2
  //
  // The market's strip, and the counterpart to G2. Registered before
  // `/listings/:slugOrId` for readability; find-my-way prefers the static
  // segment either way, and `listings.test.ts` holds that.
  app.get('/api/v1/listings/strip', {
    schema: {
      querystring: {
        type: 'object',
        additionalProperties: false,
        properties: { limit: { type: 'integer', minimum: 1, maximum: LIST_STRIP_MAX } },
      },
      response: { 200: LISTING_LIST_SCHEMA, 400: ERROR_WITH_ISSUES, 401: ERROR_ONLY, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks, like H1 and G2 (W-8a): the strip leaves out the sellers the caller blocked.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const { limit } = req.query as { limit?: number };
    return await asCaller(who, deps.db, (db) => listingStrip(db, limit));
  });

  app.get('/api/v1/listings/:slugOrId', {
    schema: {
      params: {
        type: 'object',
        // Bounded because this string reaches `slug_resolve` as a parameter, and
        // the legacy forms are long: `{phone}__{date}` runs to about 40 chars.
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: {
        200: LISTING_DETAIL_SCHEMA,
        301: ERROR_ONLY,
        // Goods P1b: the detail asks who is reading, so a token that does not verify is the 401 every viewer route gives.
        401: ERROR_ONLY,
        404: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { slugOrId } = req.params as { slugOrId: string };
    // GOODS P1b (the owner, 9 Dec 2026: «4-a»): a CLOSED good opens for its owner and its takers, as G5's closed property does since
    // 25 Nov, so the page is read as whoever asks (a guest on the pool, a signed-in caller as themselves) and answers per caller.
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;

    // The answer is worked out inside the caller's own transaction and SENT after it: nothing is replied to while it is open.
    const found = await asCaller(who, deps.db, async (db): Promise<
      { is: 'miss' } | { is: 'moved'; slug: string } | { is: 'page'; page: NonNullable<Awaited<ReturnType<typeof listingById>>> }> => {
      const hit = await resolveListing(db, slugOrId);
      if (hit === null) {
        // A guest has no closed good: the 404 is the live set's, and nothing more is asked.
        const closed = who.guest ? null : await resolveClosedListing(db, slugOrId);
        if (closed === null) return { is: 'miss' };
        const page = await listingById(db, closed.id, true);
        return page === null ? { is: 'miss' } : { is: 'page', page };
      }
      // 301 to the canonical slug, and no body. The address that arrived may contain the seller's phone; the reply must not repeat it.
      if (hit.matchedBy === 'legacy' && hit.slug !== null) return { is: 'moved', slug: hit.slug };
      const page = await listingById(db, hit.id);
      return page === null ? { is: 'miss' } : { is: 'page', page };
    });
    if (found.is === 'miss') return reply.code(404).send({ error: { code: 'not_found' } });
    if (found.is === 'moved') {
      return reply
        .code(301)
        .header('location', `/api/v1/listings/${encodeURIComponent(found.slug)}`)
        .send({ error: { code: 'moved' } });
    }
    return found.page;
  });

  // D2. One request's page — the click-through from either tab of D1: open, closed, under way or
  // finished (0317).
  app.get('/api/v1/requests/:slugOrId', {
    schema: {
      params: {
        type: 'object',
        // Bounded because this string reaches `slug_resolve` as a parameter.
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: {
        200: REQUEST_DETAIL_SCHEMA,
        301: ERROR_ONLY,
        401: ERROR_ONLY,
        404: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const { slugOrId } = req.params as { slugOrId: string };

    // The address resolved and the page read in ONE transaction for a signed-in caller, so the
    // page they are answered with is the one their address resolved to, read as them.
    const out = await asCaller(who, deps.db, async (db) => {
      // ANY PROJECT A VISITOR MAY OPEN (0317). A closed, hired or finished project was its parties'
      // alone (H5-1b-2), read through a second path here; the closed tab makes it everyone's, so
      // «عروضي» and a notice's tap reach it through the one read. Pending, rejected and deleted are
      // not shown — 404, the one answer for "nothing here".
      const hit = await resolveRequest(db, slugOrId);
      if (hit === null) return { kind: 'missing' as const };
      if (hit.matchedBy === 'legacy' && hit.slug !== null) return { kind: 'moved' as const, slug: hit.slug };
      const body = await requestById(db, hit.id);
      return body === null ? { kind: 'missing' as const } : { kind: 'page' as const, body };
    });
    if (out.kind === 'missing') return reply.code(404).send({ error: { code: 'not_found' } });
    if (out.kind === 'moved') {
      // 301, not 302: the address moved at cutover and will not move back.
      return reply
        .code(301)
        .header('location', `/api/v1/requests/${encodeURIComponent(out.slug)}`)
        .send({ error: { code: 'moved' } });
    }
    return out.body;
  });

  // G2's list (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the rest of a project customer's ratings
  // as a customer, behind D2's three — «عرض المزيد». The address resolves as D2's does, read as the caller in one
  // transaction, so a project D2 would not show lists nothing here either: 404, the one answer for "nothing here". A
  // project with nobody's ratings yet is an empty page. Never the reviewer; a cursor this route did not mint is a 400.
  app.get('/api/v1/requests/:slugOrId/poster-reviews', {
    schema: {
      params: {
        type: 'object',
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: POSTER_REVIEWS_MAX },
          cursor: { type: 'string', minLength: 1, maxLength: 400 },
        },
        additionalProperties: false,
      },
      response: {
        200: POSTER_REVIEW_PAGE_SCHEMA,
        301: ERROR_ONLY,
        400: ERROR_WITH_ISSUES,
        401: ERROR_ONLY,
        404: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const { slugOrId } = req.params as { slugOrId: string };
    const q = req.query as { limit?: number; cursor?: string };
    let out;
    try {
      out = await asCaller(who, deps.db, async (db) => {
        const hit = await resolveRequest(db, slugOrId);
        if (hit === null) return { kind: 'missing' as const };
        if (hit.matchedBy === 'legacy' && hit.slug !== null) return { kind: 'moved' as const, slug: hit.slug };
        const page = await posterReviews(db, hit.id, q);
        return page === null ? { kind: 'missing' as const } : { kind: 'page' as const, page };
      });
    } catch (err) {
      // A cursor this route did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return reply.code(400).send({ error: { code: 'bad_cursor' } });
      throw err;
    }
    if (out.kind === 'missing') return reply.code(404).send({ error: { code: 'not_found' } });
    if (out.kind === 'moved') {
      // The address that arrived may be a phone path; the reply names only the slug.
      return reply
        .code(301)
        .header('location', `/api/v1/requests/${encodeURIComponent(out.slug)}/poster-reviews`)
        .send({ error: { code: 'moved' } });
    }
    return out.page;
  });

  // G3. The map's viewport query.
  app.get('/api/v1/properties/pins', {
    schema: {
      querystring: {
        type: 'object',
        properties: {
          // A string, parsed in code: `west,south,east,north`.
          //
          // `maxLength` ONLY, AND NO `minLength`. The length cap is a real guard
          // — it bounds the string before `split(',')` runs on it — but a
          // minimum is a content check wearing a size check's clothes, and it
          // produced TWO error codes for one caller mistake: `bbox=1,2,3` was
          // short enough to be refused by ajv as `validation_failed` while
          // `bbox=nonsense` reached the parser and came back `invalid_bbox`. A
          // client switching on the code would have to know which kinds of
          // malformed are short. One owner for bbox validity, one code.
          bbox: { type: 'string', maxLength: 64 },
          offerGroup: { type: 'string', enum: ['sale', 'rent', 'wanted', 'other'] },
          limit: { type: 'integer', minimum: 1, maximum: PIN_LIMIT },
          // The property board's filters, as G1 takes them (owner, 17 Nov 2026: the map's «الفلاتر» does «the exact
          // same as the listings properties»). The same bounds as G1's schema, field for field; no sort and no cursor:
          // the pins come newest first under the cap, and the phone orders its own list of them.
          type: { type: 'string', maxLength: 60, pattern: '^[^,]+$' },
          types: { type: 'array', items: { type: 'string', maxLength: 60, pattern: '^[^,]+$' }, minItems: 1, maxItems: 15 },
          city: { type: 'integer', minimum: 1 },
          region: { type: 'integer', minimum: 1 },
          district: { type: 'integer', minimum: 1 },
          priceMin: { type: 'number', minimum: 0 },
          priceMax: { type: 'number', minimum: 0 },
          areaMin: { type: 'number', minimum: 0 },
          areaMax: { type: 'number', minimum: 0 },
          postedAfter: { type: 'string', format: 'date-time' },
          rooms: { type: 'integer', minimum: 1, maximum: 50 },
          baths: { type: 'integer', minimum: 1, maximum: 50 },
          floors: { type: 'integer', minimum: 1, maximum: 50 },
          // G1's `spec`, read by the same `parseSpecFilter` against the same catalogue (pfields batch 4).
          spec: { type: 'string', maxLength: 2000 },
        },
        additionalProperties: false,
      },
      response: {
        200: PIN_COLLECTION_SCHEMA,
        400: ERROR_WITH_ISSUES,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // Every key but `bbox` and `spec` is a board filter the schema above has already bounded, handed on as it came.
    const { bbox: rawBbox, spec, ...rest } = req.query as { bbox?: string; spec?: string }
      & Omit<PinQuery, 'bbox' | 'specFilters'>;

    // The type's own questions, refused by name like a bad bbox: a filter dropped would widen the map.
    let specFilters: SpecFilter[] | undefined;
    if (spec !== undefined) {
      try {
        specFilters = parseSpecFilter(await loadSpecCatalogue(deps.db), { ...rest, spec });
      } catch (err) {
        if (err instanceof BadSpecFilterError) {
          return reply.code(400).send({ error: { code: err.code, issues: [err.reason] } });
        }
        throw err;
      }
    }

    // A BAD BBOX IS 400, NOT AN IGNORED FILTER. Dropping it would answer a
    // question about one rectangle with pins from the whole Kingdom, and a map
    // draws whatever it is sent — the caller could not tell.
    let bbox;
    if (rawBbox !== undefined) {
      const parsed = parseBbox(rawBbox);
      if (parsed === null) {
        return reply.code(400).send({ error: { code: 'invalid_bbox' } });
      }
      bbox = parsed;
    }
    return propertyPins(deps.db, { ...rest, bbox, specFilters });
  });

  // G4. Static, so it sits with the other two above the parameter route.
  // The place catalogue (53a): regions, cities, districts — the ids every board filter takes
  // and every card carries, with their names. One fetch, cached an hour, so a client resolves
  // names locally instead of reading a name per row or carrying a copy of the seed that
  // drifts on the next reseed (the argument places.ts makes for the website, now for the app).
  app.get('/api/v1/places', {
    schema: { querystring: { type: 'object', properties: {}, additionalProperties: false }, response: { 200: PLACE_CATALOGUE_SCHEMA, 304: { type: 'null' }, 503: ERROR_ONLY } },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // An etag over the answer, so a client holding a copy for longer than the hour — a phone
    // holds it for an install — asks "still current?" and hears 304 instead of the whole
    // catalogue again (c8). Weak: the bytes are what fast-json-stringify makes of it.
    const catalogue = await placeCatalogue(deps.db);
    const etag = `W/"${createHash('sha1').update(JSON.stringify(catalogue)).digest('hex').slice(0, 20)}"`;
    reply.header('cache-control', 'public, max-age=3600').header('etag', etag);
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return catalogue;
  });

  // The trade catalogue (54a): the ids C1's `trade` takes and every card's `trades` carries,
  // with their Arabic labels — the argument places.ts makes, for the second catalogue. Same
  // treatment as /places: one fetch, an hour, an etag.
  app.get('/api/v1/trades', {
    schema: { querystring: { type: 'object', properties: {}, additionalProperties: false }, response: { 200: TRADE_CATALOGUE_SCHEMA, 304: { type: 'null' }, 503: ERROR_ONLY } },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const items = await tradeCatalogue(deps.db);
    const etag = `W/"${createHash('sha1').update(JSON.stringify(items)).digest('hex').slice(0, 20)}"`;
    reply.header('cache-control', 'public, max-age=3600').header('etag', etag);
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return { items };
  });

  app.get('/api/v1/properties/places', {
    schema: {
      querystring: {
        type: 'object',
        // `city` is a smallint FK. Bounded to the type's range so a caller
        // cannot hand Postgres a value that overflows the comparison.
        properties: { city: { type: 'integer', minimum: 1, maximum: 32767 } },
        additionalProperties: false,
      },
      response: { 200: PLACE_INDEX_SCHEMA, 503: ERROR_ONLY },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { city } = req.query as { city?: number };
    return propertyPlaces(deps.db, city);
  });

  // G2 AND G6, DECLARED BEFORE `:slugOrId` — and the order is for the READER.
  //
  // `/properties/strip` also matches `/properties/:slugOrId`, and Fastify's
  // router resolves that by segment specificity rather than by declaration
  // order, so a static segment wins wherever it is written. Writing them here
  // costs nothing and stops the next person moving the detail route above them
  // and wondering whether they have broken something. The property that a static
  // path beats the parameter is asserted in the route tests rather than trusted,
  // because "the router prefers static" is a claim about a dependency.
  app.get('/api/v1/properties/strip', {
    schema: {
      querystring: {
        type: 'object',
        properties: { limit: { type: 'integer', minimum: 1, maximum: STRIP_MAX } },
        additionalProperties: false,
      },
      response: {
        200: PROPERTY_LIST_SCHEMA,
        401: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    // As whoever asks, like G1 (W-8a).
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    const { limit } = req.query as { limit?: number };
    return { items: await asCaller(who, deps.db, (db) => propertyStrip(db, limit)) };
  });

  // G6. The subject is resolved the same way G5 resolves it, so a legacy address
  // or a slug reaches its rail — and an id that is not live yields an empty rail
  // rather than a 404, because the rail is a fragment of a page that has already
  // decided whether it exists.
  app.get('/api/v1/properties/:slugOrId/similar', {
    schema: {
      params: {
        type: 'object',
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: {
        200: PROPERTY_LIST_SCHEMA,
        404: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { slugOrId } = req.params as { slugOrId: string };
    const hit = await resolveProperty(deps.db, slugOrId);
    if (hit === null) return reply.code(404).send({ error: { code: 'not_found' } });
    return { items: await similarProperties(deps.db, hit.id) };
  });

  // ONE ADVERT'S PAGE, AS WHOEVER ASKS (the owner, 25 Nov 2026, pathwalk F34: «the owner and the buyer can still open the
  // advertise»). A live advert is everybody's, as it was. A CLOSED one is its owner's and its taker's alone: the viewer is read
  // (a guest on the pool, as nobody; a signed-in caller inside `withActor`, as themselves), and only after the live set found
  // nothing is the caller asked whether the closed advert is theirs ([CLOSED_PARTY_GATE], one rule for the resolver and the
  // read). Anyone else, and every guest, meets the 404 an advert that never existed answers. The answer turns on the caller, so
  // it is kept out of any shared cache (`perCaller`).
  app.get('/api/v1/properties/:slugOrId', {
    schema: {
      params: {
        type: 'object',
        // Bounded because this string reaches `slug_resolve` as a parameter.
        properties: { slugOrId: { type: 'string', minLength: 1, maxLength: 200 } },
        required: ['slugOrId'],
      },
      response: {
        200: PROPERTY_DETAIL_SCHEMA,
        // All declared: an undeclared status is serialised by no schema at all,
        // and this is a route whose body carries a contact number.
        301: ERROR_ONLY,
        401: ERROR_ONLY,
        404: ERROR_ONLY,
        503: ERROR_ONLY,
      },
    },
  }, async (req, reply) => {
    if (!deps.db) return reply.code(503).send({ error: { code: 'not_configured' } });
    const { slugOrId } = req.params as { slugOrId: string };
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;

    // The answer is worked out inside the caller's own transaction and SENT after it: nothing is replied to while it is open.
    const found = await asCaller(who, deps.db, async (db): Promise<
      { is: 'miss' } | { is: 'moved'; slug: string } | { is: 'page'; page: NonNullable<Awaited<ReturnType<typeof propertyById>>> }> => {
      const hit = await resolveProperty(db, slugOrId);
      if (hit === null) {
        // A guest has no closed advert: the 404 is the live set's, and nothing more is asked.
        const closed = who.guest ? null : await resolveClosedProperty(db, slugOrId);
        if (closed === null) return { is: 'miss' };
        const page = await propertyById(db, closed.id, true);
        return page === null ? { is: 'miss' } : { is: 'page', page };
      }
      // 301, not 302: the address moved at cutover and will not move back.
      if (hit.matchedBy === 'legacy' && hit.slug !== null) return { is: 'moved', slug: hit.slug };
      const page = await propertyById(db, hit.id);
      return page === null ? { is: 'miss' } : { is: 'page', page };
    });
    if (found.is === 'miss') return reply.code(404).send({ error: { code: 'not_found' } });
    if (found.is === 'moved') {
      return reply
        .code(301)
        .header('location', `/api/v1/properties/${encodeURIComponent(found.slug)}`)
        .send({ error: { code: 'moved' } });
    }
    return found.page;
  });

  return app;
}
