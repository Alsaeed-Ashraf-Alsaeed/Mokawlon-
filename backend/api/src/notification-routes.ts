// منصة مقاولون — the inbox over HTTP: K1 list, K2 badge, K4 read one, K5 read all, K6 delete.
// Batch 41; no migration. K3 (the stream) is the SSE batch's.
//
// Every route is the caller's own. K4 and K6 answer 204 whatever the id names: the door's
// WHERE makes somebody else's row a no-op, and answering 404 for it would make an
// idempotent mark into an oracle over ids (the chat routes' rule, applied to an inbox).
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, deleteNotification, markAllNotificationsRead, markNotificationRead, myNotifications, NOTIFICATION_TYPES,
  unreadBadge, type NotificationType,
} from '../../core/src/notifications.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_WITH_ISSUES = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

// THE BADGE'S MUTED TYPES (W-8i): `?muted=a,b`, every name one of `notification_type`. A name outside the enum is
// a 400 by the schema, never a strip and never the database's 22P02; an empty value, or none, mutes nothing. K2
// and K3 take it; K1 does not, because the app filters its rows itself (core's unreadBadge).
const TYPE = `(?:${NOTIFICATION_TYPES.join('|')})`;
export const MUTED_QUERY = {
  type: 'object', additionalProperties: false,
  properties: { muted: { type: 'string', maxLength: 400, pattern: `^(?:${TYPE}(?:,${TYPE})*)?$` } },
} as const;
/** The muted types a request named — the schema has already refused any other name. */
export const mutedFrom = (q: unknown): NotificationType[] =>
  String((q as { muted?: string } | undefined)?.muted ?? '').split(',').filter((t) => t !== '') as NotificationType[];

export function registerNotificationRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_ISSUES };
  const NOTIFICATION = {
    type: 'object',
    properties: {
      id: { type: 'string' }, type: { type: 'string' }, title: { type: 'string' }, body: { type: 'string' },
      read: { type: 'boolean' }, createdAt: { type: 'string' },
      targetType: { type: ['string', 'null'] }, targetId: { type: ['string', 'null'] },
      // 0512: the offer a notice about an offer is about (null for every other notice); targetId stays the project.
      applicationId: { type: ['string', 'null'] },
    },
    // No `actorId`: who caused a notice is not published (core/src/notifications.ts, batch J F1).
    required: ['id', 'type', 'title', 'body', 'read', 'createdAt', 'targetType', 'targetId', 'applicationId'],
  } as const;

  // K1 — my inbox, newest first.
  app.get('/api/v1/notifications', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { cursor: { type: 'string', maxLength: 36 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: NOTIFICATION }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit } = req.query as { cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myNotifications(tx, { cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // K2 — the badge, less the types the reader muted (W-8i).
  app.get('/api/v1/notifications/unread', {
    schema: { querystring: MUTED_QUERY,
      response: { 200: { type: 'object', properties: { count: { type: 'integer' }, capped: { type: 'boolean' } }, required: ['count', 'capped'] }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const muted = mutedFrom(req.query);
    return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => unreadBadge(tx, muted)));
  });

  // K5 — all read. Registered before K4 only for reading order; the paths do not collide.
  app.post('/api/v1/notifications/read-all', {
    schema: { response: { 200: { type: 'object', properties: { marked: { type: 'integer' } }, required: ['marked'] }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const marked = await withActor(r.tx, r.actor, (tx) => markAllNotificationsRead(tx));
    return reply.code(200).send({ marked });
  });

  // K4 — one read.
  app.post('/api/v1/notifications/:id/read', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    await withActor(r.tx, r.actor, (tx) => markNotificationRead(tx, id));
    return reply.code(204).send();
  });

  // K6 — one gone.
  app.delete('/api/v1/notifications/:id', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    await withActor(r.tx, r.actor, (tx) => deleteNotification(tx, id));
    return reply.code(204).send();
  });
}
