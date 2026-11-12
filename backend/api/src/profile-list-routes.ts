// منصة مقاولون — S-C2 over HTTP: what a person publishes, on their public profile (owner, 10 Nov 2026, item 14: a FULL profile when
// an avatar is pressed, without any contact). Through the same doors as profile-routes.ts, and each item the very card its board
// serves (core/src/profiles.ts says how):
//   GET /api/v1/profiles/:door/:key/properties   the person's live property ads       (PropertyCard, as GET /properties)
//   GET /api/v1/profiles/:door/:key/listings     the person's live goods listings     (ListingCard, as GET /listings)
//   GET /api/v1/profiles/:door/:key/projects     the person's published projects     (the projects board's card, as GET /requests)
// each → 200 {items, nextCursor}, 15 a page, newest first, ?cursor=. Every miss is the profile's ONE 404 `not_found`; a caller who
// blocked the person gets an empty page, as their boards hide that person's items; a guest reads every door but by-thread (401); a
// cursor of another door, key or list is 400 bad_cursor. Cache: as the profile's, per caller.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { BadCursorError } from '../../core/src/cursor.ts';
import { PROPERTY_CARD_SCHEMA } from '../../core/src/properties.ts';
import { LISTING_CARD_SCHEMA } from '../../core/src/listings.ts';
import { REQUEST_PAGE_SCHEMA } from '../../core/src/requests.ts';
import { publicItems, type ProfileList } from '../../core/src/profiles.ts';
import { fail } from './auth-routes.ts';
import { DOORS, PARAMS, REFUSALS, profileReader, type ProfileRouteDeps } from './profile-routes.ts';

const pageOf = (items: object) => ({
  type: 'object', additionalProperties: false, required: ['items', 'nextCursor'],
  properties: { items, nextCursor: { type: ['string', 'null'] } },
} as const);
const QUERY = {
  type: 'object', additionalProperties: false, properties: { cursor: { type: 'string', maxLength: 400 } },
} as const;

export function registerProfileListRoutes(app: FastifyInstance, deps: ProfileRouteDeps): void {
  const { viewer, perCaller, asWho, refused } = profileReader(deps);
  type Who = NonNullable<Awaited<ReturnType<typeof viewer>>>;
  /** The page of one list for the caller `who` (each route asks viewer() itself, where the sign-in walks read it). */
  const page = async (req: FastifyRequest, reply: FastifyReply, who: Who, name: ProfileList) => {
    const { door: path, key } = req.params as { door: string; key: string };
    const door = DOORS[path];
    const { cursor } = req.query as { cursor?: string };
    try {
      const r = await asWho(who, door, (q) => publicItems(q, door, key, name, { cursor }));
      if (typeof r === 'string') return refused(reply, r);
      if (r.out === null) return fail(reply, 404, 'not_found');
      return reply.code(200).send(r.out);
    } catch (err) {
      // A cursor this list did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  };

  app.get('/api/v1/profiles/:door/:key/properties', {
    schema: { params: PARAMS, querystring: QUERY, response: { 200: pageOf({ type: 'array', items: PROPERTY_CARD_SCHEMA }), ...REFUSALS } },
  }, async (req, reply) => {
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    return page(req, reply, who, 'properties');
  });
  app.get('/api/v1/profiles/:door/:key/listings', {
    schema: { params: PARAMS, querystring: QUERY, response: { 200: pageOf({ type: 'array', items: LISTING_CARD_SCHEMA }), ...REFUSALS } },
  }, async (req, reply) => {
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    return page(req, reply, who, 'listings');
  });
  app.get('/api/v1/profiles/:door/:key/projects', {
    schema: { params: PARAMS, querystring: QUERY, response: { 200: pageOf(REQUEST_PAGE_SCHEMA.properties.items), ...REFUSALS } },
  }, async (req, reply) => {
    perCaller(reply);
    const who = await viewer(req, reply); if (!who) return reply;
    return page(req, reply, who, 'projects');
  });
}
