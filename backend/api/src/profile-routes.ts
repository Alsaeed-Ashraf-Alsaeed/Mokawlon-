// منصة مقاولون — S-C1 over HTTP: a person's public profile and the ratings they received, opened through a thing (owner, 10 Nov 2026,
// item 14; 12 Nov: «the same rating ... so other users can see it»). core/src/profiles.ts says what each door resolves and what is
// withheld.
//   GET /api/v1/profiles/by-property/:key   the publisher of a live property ad
//   GET /api/v1/profiles/by-listing/:key    the publisher of a live goods listing
//   GET /api/v1/profiles/by-request/:key    the customer of a project its public page shows
//   GET /api/v1/profiles/by-review/:key     the RATER of a live rating, of any kind (the avatar on a rating row)
//   GET /api/v1/profiles/by-thread/:key     the OTHER party of the caller's chat thread; signed in only; a blocked pair is not there
//   GET /api/v1/profiles/by-contractor/:key the contractor at that address (C2's slug)
//   GET /api/v1/profiles/by-account/:key    the person behind a moderator's queue row, by the id it gave them (0432); moderators only
//   GET /api/v1/profiles/by-rated/:key      the SUBJECT of a live rating, of any kind, that the caller wrote (0460); signed in only
// each → 200 PublicProfile, and each + /ratings?kind=&cursor= → /me/ratings' body exactly. Every miss is ONE 404 `not_found`, whatever
// the cause, and by-account for anyone but a moderator is such a miss, as by-rated is for anyone but the rating's rater. A guest
// reads every door but by-thread, by-account and by-rated (401).
// The answers of by-thread and by-account turn on who asks, so no answer here is kept for anybody else: `private, no-cache`, varying
// on the two headers that name the caller.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { BadCursorError } from '../../core/src/cursor.ts';
import { publicProfile, publicRatings, SIGNED_DOORS, type ProfileDoor } from '../../core/src/profiles.ts';
import { RATING_KINDS, type RatingKind } from '../../core/src/ratings.ts';
import type { Queryer } from '../../core/src/properties.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { RATING_ITEM_SCHEMA, RATING_SUMMARY_SCHEMA } from './rating-routes.ts';

// The profile on the wire. THE LIST OF REQUIRED FIELDS STAYS FIRST in this file (an app pin reads the first one as the field set).
export const PUBLIC_PROFILE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['name', 'imageUrl', 'kind', 'city', 'joinedAt', 'verified', 'nafathVerified', 'falVerified', 'contractorSlug', 'ratings'],
  properties: {
    name: { type: 'string' }, imageUrl: { type: ['string', 'null'] }, kind: { type: 'string', enum: ['customer', 'contractor'] },
    city: { type: ['string', 'null'] }, joinedAt: { type: 'string' }, verified: { type: 'boolean' }, nafathVerified: { type: 'boolean' }, falVerified: { type: 'boolean' },
    contractorSlug: { type: ['string', 'null'] }, ratings: RATING_SUMMARY_SCHEMA,
  },
} as const;

const RATINGS_PAGE = {
  type: 'object', additionalProperties: false,
  properties: { summary: RATING_SUMMARY_SCHEMA, items: { type: 'array', items: RATING_ITEM_SCHEMA }, nextCursor: { type: ['string', 'null'] } },
  required: ['summary', 'items', 'nextCursor'],
} as const;

// Every refusal is the API's plain error body; 404 is the one answer for every miss.
export const REFUSALS = { ...errorResponses, 404: errorResponses[400] };

/** Each door as the wire names it, and the database's name for it. The key is the thing's id, or C2's slug for by-contractor; a key
 * of the wrong shape names nothing (0427's profile_subject), so it is the same 404 as any miss. */
export const DOORS: Readonly<Record<string, ProfileDoor>> = {
  'by-property': 'property', 'by-listing': 'listing', 'by-request': 'request',
  'by-review': 'review', 'by-thread': 'thread', 'by-contractor': 'contractor', 'by-account': 'account', 'by-rated': 'rated',
};
export const PARAMS = {
  type: 'object', additionalProperties: false, required: ['door', 'key'],
  properties: { door: { type: 'string', enum: Object.keys(DOORS) }, key: { type: 'string', minLength: 1, maxLength: 200 } },
} as const;

export interface ProfileRouteDeps extends AuthRouteDeps {
  /** The pool a guest reads on, as nobody. */
  db: Queryer | null;
}

/** What every profile route shares: the caller (or a guest), the per-caller cache headers, and running the work as either. */
export function profileReader(deps: ProfileRouteDeps) {
  const { viewer } = guards({ auth: deps.auth, tx: deps.tx });
  const perCaller = (reply: FastifyReply) => {
    reply.header('cache-control', 'private, no-cache');
    reply.header('vary', 'Authorization, Cookie');
  };
  type Who = Awaited<ReturnType<typeof viewer>>;
  /** Runs `work` as the caller (signed in) or as nobody (a guest); a guest has no threads, and is no moderator. */
  const asWho = async <T>(who: NonNullable<Who>, door: ProfileDoor, work: (q: Queryer) => Promise<T>):
    Promise<{ out: T } | 'guest_thread' | 'no_db'> => {
    if (who.guest) {
      if (SIGNED_DOORS.has(door)) return 'guest_thread';
      if (!deps.db) return 'no_db';
      return { out: await work(deps.db) };
    }
    return { out: await withActor(who.tx, who.actor, work) };
  };
  const refused = (reply: FastifyReply, r: 'guest_thread' | 'no_db') =>
    r === 'guest_thread' ? fail(reply, 401, 'unauthenticated') : fail(reply, 503, 'not_configured');
  return { viewer, perCaller, asWho, refused };
}

export function registerProfileRoutes(app: FastifyInstance, deps: ProfileRouteDeps): void {
  const { viewer, perCaller, asWho, refused } = profileReader(deps);

  app.get('/api/v1/profiles/:door/:key', {
    schema: { params: PARAMS, response: { 200: PUBLIC_PROFILE_SCHEMA, ...REFUSALS } },
  }, async (req, reply) => {
    perCaller(reply);
    const { door: path, key } = req.params as { door: string; key: string };
    const door = DOORS[path];
    const who = await viewer(req, reply); if (!who) return reply;
    const r = await asWho(who, door, (q) => publicProfile(q, door, key));
    if (typeof r === 'string') return refused(reply, r);
    if (r.out === null) return fail(reply, 404, 'not_found');
    return reply.code(200).send(r.out);
  });

  app.get('/api/v1/profiles/:door/:key/ratings', {
    schema: {
      params: PARAMS,
      querystring: {
        type: 'object', additionalProperties: false,
        properties: { kind: { type: 'string', enum: [...RATING_KINDS] }, cursor: { type: 'string', maxLength: 400 } },
      },
      response: { 200: RATINGS_PAGE, ...REFUSALS },
    },
  }, async (req, reply) => {
    perCaller(reply);
    const { door: path, key } = req.params as { door: string; key: string };
    const door = DOORS[path];
    const { kind, cursor } = req.query as { kind?: RatingKind; cursor?: string };
    const who = await viewer(req, reply); if (!who) return reply;
    try {
      const r = await asWho(who, door, (q) => publicRatings(q, door, key, { kind, cursor }));
      if (typeof r === 'string') return refused(reply, r);
      if (r.out === null) return fail(reply, 404, 'not_found');
      return reply.code(200).send(r.out);
    } catch (err) {
      // A cursor this list did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });
}
