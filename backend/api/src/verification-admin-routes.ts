// منصة مقاولون — verification over HTTP, the moderator's side: P4 the queue, P5 the verdict,
// P6 the document. Batch 46b, migration 0284.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, decideVerification, openVerificationDocument, removeVerification, verificationOf, verificationQueue,
} from '../../core/src/verification-admin.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { ObjectStore } from './object-store.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerVerificationAdminRoutes(app: FastifyInstance, deps: AuthRouteDeps & { store?: ObjectStore }): void {
  const { elevated } = guards(deps);
  const REFUSALS = { ...errorResponses, 400: ERROR_ONLY, 403: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY };
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const ROW = {
    type: 'object',
    properties: {
      accountId: { type: 'string' }, contractorName: { type: 'string' }, accountName: { type: 'string' }, contractorPhone: { type: 'string' },
      document: { type: 'string' }, documentNumber: { type: 'string' }, numberWellFormed: { type: 'boolean' }, submissions: { type: 'integer' },
      status: { type: 'string' }, note: { type: 'string' }, submittedAt: { type: 'string' }, decidedAt: { type: ['string', 'null'] }, decidedBy: { type: ['string', 'null'] },
      documentOrdinal: { type: ['integer', 'null'] }, documentScanned: { type: 'boolean' }, documentMatches: { type: ['boolean', 'null'] }, documentScanNote: { type: 'string' },
      own: { type: 'boolean' }, anotherModerator: { type: ['boolean', 'null'] },
      // pwR5-A5c: on a waiting request, the latest removal of the account's badge (0531) and its reason; null on every other row.
      lastRemoval: { type: ['object', 'null'], properties: { at: { type: 'string' }, reason: { type: ['string', 'null'] } }, required: ['at', 'reason'] },
    },
    required: ['accountId', 'contractorName', 'accountName', 'contractorPhone', 'document', 'documentNumber', 'numberWellFormed', 'submissions', 'status', 'note',
      'submittedAt', 'decidedAt', 'decidedBy', 'documentOrdinal', 'documentScanned', 'documentMatches', 'documentScanNote', 'own', 'anotherModerator', 'lastRemoval'],
  } as const;

  // P4 — the queue.
  app.get('/api/v1/admin/verification', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { status: { type: 'string', enum: ['pending', 'verified', 'rejected'] }, cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: ROW }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: 'pending' | 'verified' | 'rejected'; cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => verificationQueue(tx, { status, cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // P4 — one request, by account.
  app.get('/api/v1/admin/verification/:accountId', {
    schema: { params: { type: 'object', required: ['accountId'], properties: { accountId: UUID } }, response: { 200: ROW, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { accountId } = req.params as { accountId: string };
    const out = await withActor(r.tx, r.actor, (tx) => verificationOf(tx, accountId));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // P6 — the document: the look recorded, then a 302 to a GET signed for sixty seconds.
  app.get('/api/v1/admin/verification/:accountId/document/:ordinal', {
    schema: { params: { type: 'object', required: ['accountId', 'ordinal'], properties: { accountId: UUID, ordinal: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 302: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { accountId, ordinal } = req.params as { accountId: string; ordinal: number };
    const store = deps.store;
    if (!store?.signGet) return fail(reply, 503, 'not_configured');
    const key = await withActor(r.tx, r.actor, (tx) => openVerificationDocument(tx, accountId, ordinal));
    if (!key) return fail(reply, 404, 'not_found');
    let signedUrl;
    try { signedUrl = (await store.signGet(key, 60)).url; } catch { return fail(reply, 503, 'store_unavailable'); }
    return reply.code(302).header('location', signedUrl).header('cache-control', 'private, no-store').send();
  });

  // P5 — the verdict, on the submission the moderator read.
  app.post('/api/v1/admin/verification/:accountId/decision', {
    schema: {
      params: { type: 'object', required: ['accountId'], properties: { accountId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['status', 'submissions'],
        // pwR5-Q3a: the state the moderator SAW; a request that moved since is refused 409 `state_changed`. Absent, the door runs as it always did.
        // Declared as a pattern ahead of `properties` (additionalProperties: false lets a matching name through) so the next line, which the site's
        // verificationQueueApi.test.ts pins byte for byte, is unchanged until the site half moves it (the CATCH-UP draft says how).
        patternProperties: { '^seenStatus$': { type: 'string', enum: ['pending', 'verified', 'rejected'] } },
        properties: { status: { type: 'string', enum: ['verified', 'rejected'] }, submissions: { type: 'integer', minimum: 1 }, note: { type: ['string', 'null'], maxLength: 500 } } },
      response: { 200: ROW, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { accountId } = req.params as { accountId: string };
    const { status, submissions, note, seenStatus } = req.body as { status: 'verified' | 'rejected'; submissions: number; note?: string | null; seenStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) => decideVerification(tx, accountId, submissions, status, note, seenStatus));
    switch (out.outcome) {
      case 'decided': return reply.code(200).send(out.verification);
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'state_changed': return fail(reply, 409, 'conflict', { reason: 'state_changed' });
      case 'refused':
        // A moderator's OWN request (0524): he is a party to it, so another moderator decides. There is no tie any more that routes a request away.
        if (out.code === 'verification_party') return fail(reply, 409, 'conflict', { reason: 'party' });
        if (out.code === 'verification_replaced') return fail(reply, 409, 'conflict', { reason: 'replaced' });
        // 0564: a badge that stands is taken away by the removal route below, which records why and tells the person; never by a verdict.
        if (out.code === 'verification_verified') return fail(reply, 409, 'conflict', { reason: 'verified' });
        if (out.code === 'moderator_elevated') return fail(reply, 403, 'forbidden', { reason: 'not_elevated' });
        return fail(reply, 400, 'validation_failed', { issues: [out.code] });
    }
  });

  // 0531 — a badge already given is taken away: its own door, so a removal means «the badge stands now». The note is the takedown routes' bound (300).
  app.post('/api/v1/admin/verification/:accountId/removal', {
    schema: {
      params: { type: 'object', required: ['accountId'], properties: { accountId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['submissions'],
        properties: { submissions: { type: 'integer', minimum: 1 }, note: { type: ['string', 'null'], maxLength: 300 } } },
      response: { 200: ROW, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { accountId } = req.params as { accountId: string };
    const { submissions, note } = req.body as { submissions: number; note?: string | null };
    const out = await withActor(r.tx, r.actor, (tx) => removeVerification(tx, accountId, submissions, note));
    switch (out.outcome) {
      case 'removed': return reply.code(200).send(out.verification);
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'refused':
        // His own badge is another moderator's (0524); a badge that does not stand (already removed, or the account lost it by a rename) is a conflict of its own.
        if (out.code === 'verification_party') return fail(reply, 409, 'conflict', { reason: 'party' });
        if (out.code === 'verification_replaced') return fail(reply, 409, 'conflict', { reason: 'replaced' });
        if (out.code === 'verification_not_verified') return fail(reply, 409, 'conflict', { reason: 'not_verified' });
        if (out.code === 'moderator_elevated') return fail(reply, 403, 'forbidden', { reason: 'not_elevated' });
        return fail(reply, 400, 'validation_failed', { issues: [out.code] });
    }
  });
}
