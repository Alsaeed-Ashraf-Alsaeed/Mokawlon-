// منصة مقاولون — the conversations over HTTP: J1 list, J2 open, J3 read, J4 older, J5 send,
// J6 read-mark. Batch 40, migration 0273. J7 (the stream) and pictures (J-3) are their own
// batches.
//
// Every route is party-only. "Not a party", "no such thread" and "closed by a block" are ONE
// answer, 404, on every route that names a thread (the block on the send is the exception,
// refused openly — decision P): a thread id cannot be walked to learn who talks to whom.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, markRead, myThreads, olderMessages, openThread, sendMessage, threadIsOpen, threadWithMessages,
} from '../../core/src/chat.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' },
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

export function registerChatRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_FIELD, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD };
  const THREAD = {
    type: 'object',
    properties: {
      id: { type: 'string' }, otherId: { type: 'string' }, otherName: { type: 'string' }, otherImageUrl: { type: 'string' },
      projectSummary: { type: 'string' }, requestId: { type: ['string', 'null'] },
      lastMessageText: { type: 'string' }, lastMessageAt: { type: ['string', 'null'] }, lastMessageMine: { type: 'boolean' },
      unread: { type: 'integer' }, createdAt: { type: 'string' },
    },
    required: ['id', 'otherId', 'otherName', 'otherImageUrl', 'projectSummary', 'requestId', 'lastMessageText', 'lastMessageAt', 'lastMessageMine', 'unread', 'createdAt'],
  } as const;
  const MESSAGE = {
    type: 'object',
    properties: {
      id: { type: 'string' }, senderId: { type: 'string' }, mine: { type: 'boolean' },
      text: { type: 'string' }, imageUrl: { type: ['string', 'null'] }, sentAt: { type: 'string' },
    },
    required: ['id', 'senderId', 'mine', 'text', 'imageUrl', 'sentAt'],
  } as const;
  const page = (item: object) => ({
    type: 'object',
    properties: { items: { type: 'array', items: item }, nextCursor: { type: ['string', 'null'] } },
    required: ['items', 'nextCursor'],
  } as const);

  // J1 — my threads, newest activity first.
  app.get('/api/v1/chats', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: page(THREAD), ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit } = req.query as { cursor?: string; limit?: number };
    try {
      const out = await withActor(r.tx, r.actor, (tx) => myThreads(tx, { cursor, limit }));
      return reply.code(200).send(out);
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'validation_failed', { issues: ['cursor is not one this route minted'] });
      throw err;
    }
  });

  // J2 — open (or find) my thread with somebody. A blocked pair is refused openly (decision P).
  app.post('/api/v1/chats', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['otherUserId'],
        properties: { otherUserId: UUID, projectSummary: { type: ['string', 'null'], maxLength: 200 }, requestId: { ...UUID, type: ['string', 'null'] } } },
      response: { 200: { type: 'object', properties: { id: { type: 'string' }, created: { type: 'boolean' } }, required: ['id', 'created'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { otherUserId, projectSummary, requestId } = req.body as { otherUserId: string; projectSummary?: string | null; requestId?: string | null };
    const out = await withActor(r.tx, r.actor, (tx) => openThread(tx, otherUserId, projectSummary, requestId));
    switch (out.outcome) {
      case 'opened': return reply.code(200).send({ id: out.id, created: out.created });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'blocked': return fail(reply, 403, 'blocked');
    }
  });

  // J3 — one thread with its newest messages.
  app.get('/api/v1/chats/:id', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 200: { type: 'object', properties: { thread: THREAD, messages: { type: 'array', items: MESSAGE } }, required: ['thread', 'messages'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => threadWithMessages(tx, id));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // J4 — older messages, before a message id.
  app.get('/api/v1/chats/:id/messages', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      querystring: { type: 'object', additionalProperties: false,
        properties: { before: UUID, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: page(MESSAGE), ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { before, limit } = req.query as { before?: string; limit?: number };
    const out = await withActor(r.tx, r.actor, async (tx) => (await threadIsOpen(tx, id)) ? olderMessages(tx, id, { before, limit }) : null);
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // J5 — send words. The door queues the other side's push and the stream's notify.
  app.post('/api/v1/chats/:id/messages', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['text'],
        properties: { text: { type: 'string', minLength: 1, maxLength: 4000 } } },
      response: { 200: { type: 'object', properties: { id: { type: 'string' }, sentAt: { type: 'string' } }, required: ['id', 'sentAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { text } = req.body as { text: string };
    const out = await withActor(r.tx, r.actor, (tx) => sendMessage(tx, id, text));
    switch (out.outcome) {
      case 'sent': return reply.code(200).send({ id: out.id, sentAt: out.sentAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'blocked': return fail(reply, 403, 'blocked');
      case 'empty': return fail(reply, 400, 'validation_failed', { issues: ['a message has words'] });
    }
  });

  // J6 — I have read it.
  app.post('/api/v1/chats/:id/read', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => markRead(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });
}
