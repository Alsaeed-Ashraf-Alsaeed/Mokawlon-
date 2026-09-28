// منصة مقاولون — the three view counters (G11, H8, I7), B7 (have I hired this contractor),
// and the canary the ops timer calls. Batch 49; no migration.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { recordView, type ViewTarget } from '../../core/src/views.ts';
import { myHires } from '../../core/src/hires.ts';
import { accessToken, errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerViewRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { ready, signedIn } = guards(deps);
  const REFUSALS = { ...errorResponses, 403: ERROR_ONLY, 404: ERROR_ONLY };
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;

  // G11, H8, I7 — a view, counted once per viewer per day; signed in or not (D8's shape). The
  // owner's own view is `counted: false` (core/src/views.ts).
  for (const [path, target] of [['properties', 'property'], ['listings', 'listing'], ['ads', 'sponsoredAd']] as [string, ViewTarget][]) {
    app.post(`/api/v1/${path}/:id/views`, {
      schema: {
        params: { type: 'object', required: ['id'], properties: { id: UUID } },
        body: { type: 'object', additionalProperties: false, properties: { viewer: { type: 'string', minLength: 8, maxLength: 64 } } },
        response: { 200: { type: 'object', properties: { counted: { type: 'boolean' } }, required: ['counted'] }, ...REFUSALS },
      },
    }, async (req, reply) => {
      const r = ready(req, reply); if (!r) return reply;
      const { id } = req.params as { id: string };
      const { viewer } = (req.body ?? {}) as { viewer?: string };
      const token = accessToken(req);
      let actor: { role: 'anon' } | { role: 'user'; accountId: string; sessionId: string } = { role: 'anon' };
      if (token !== null) {
        const v = await r.auth.verifier.verify(token);
        if (!v.ok) return fail(reply, 401, v.code);
        actor = { role: 'user', accountId: v.accountId, sessionId: v.sessionId };
      }
      const counted = await withActor(r.tx, actor, (tx) => recordView(tx, target, id, viewer ?? null));
      if (counted === null) return fail(reply, 404, 'not_found');
      return reply.code(200).send({ counted });
    });
  }

  // B7 — have we worked together: the engagements between me and this account, from either
  // side, each with its review entitlement. The path keeps the catalogue's name; the id is
  // the OTHER party, whoever they were to me (49 fix, mokawlon-c8).
  app.get('/api/v1/me/hires/:contractorId', {
    schema: {
      params: { type: 'object', required: ['contractorId'], properties: { contractorId: UUID } },
      response: { 200: { type: 'object', properties: { hired: { type: 'boolean' }, hires: { type: 'array', items: { type: 'object', properties: {
        engagementId: { type: 'string' }, requestId: { type: 'string' }, hiredAt: { type: 'string' }, completedAt: { type: ['string', 'null'] }, cancelledAt: { type: ['string', 'null'] },
        role: { type: 'string', enum: ['customer', 'contractor'] },
        canReview: { type: 'boolean' }, reviewId: { type: ['string', 'null'] }, projectSummary: { type: 'string' } },
        required: ['engagementId', 'requestId', 'hiredAt', 'completedAt', 'cancelledAt', 'role', 'canReview', 'reviewId', 'projectSummary'] } } },
        required: ['hired', 'hires'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { contractorId } = req.params as { contractorId: string };
    return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myHires(tx, contractorId)));
  });

  // The canary — the ops timer's smoke test: a signed-in CANARY account writes one metered
  // row (the write path, the actor, the session, RLS — everything a real request needs) and
  // is answered its own id. Any other account is 403: the canary is not a feature. What it
  // proves is the TRANSACTION and the ACTOR, not a domain write: do not "fix" it later into
  // writing something real (c8).
  app.post('/api/v1/canary', {
    schema: { response: { 200: { type: 'object', properties: { id: { type: 'string' }, at: { type: 'string' } }, required: ['id', 'at'] }, ...REFUSALS, 429: ERROR_ONLY } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const { rows: [me] } = await tx.query('SELECT is_canary FROM accounts WHERE id = app_account_id()');
      if (me?.is_canary !== true) return 'not_canary' as const;
      const { rows: [m] } = await tx.query(`SELECT rate_limit_take('canary', app_account_id()::text, 10, interval '1 hour', 300) AS ok`);
      return m?.ok === true ? 'ok' as const : 'limited' as const;
    });
    if (out === 'not_canary') return fail(reply, 403, 'forbidden', { reason: 'not_canary' });
    if (out === 'limited') return fail(reply, 429, 'rate_limited');
    return reply.code(200).send({ id: r.actor.accountId, at: new Date().toISOString() });
  });
}
