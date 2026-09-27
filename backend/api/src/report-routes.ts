// منصة مقاولون — reports over HTTP: O1 file (anyone, signed in or not), O2 the moderator's
// queue, O3 the verdict and its undo. Batch 47, migration 0288.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { REPORT_KINDS, REPORT_REASONS, fileReport, type ReportDraft } from '../../core/src/reports.ts';
import { BadCursorError, reportOf, reportQueue, resolveReport, restoreReport } from '../../core/src/reports-admin.ts';
import { accessToken, errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerReportRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { ready, elevated } = guards(deps);
  const REFUSALS = { ...errorResponses, 400: ERROR_ONLY, 403: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY, 429: ERROR_ONLY };
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const ROW = {
    type: 'object',
    properties: {
      id: { type: 'string' }, kind: { type: 'string' }, kindLabel: { type: 'string' }, reason: { type: 'string' }, reasonLabel: { type: 'string' }, details: { type: 'string' },
      contentId: { type: ['string', 'null'] }, contentKey: { type: ['string', 'null'] }, contentSummary: { type: 'string' }, filedAt: { type: 'string' },
      status: { type: 'string' }, resolvedBy: { type: ['string', 'null'] }, resolvedAt: { type: ['string', 'null'] }, resolutionNote: { type: 'string' },
      tookDown: { type: 'boolean' }, tookDownAt: { type: ['string', 'null'] },
      reporterId: { type: ['string', 'null'] }, reporterPhone: { type: ['string', 'null'] },
      reportedId: { type: ['string', 'null'] }, reportedPhone: { type: ['string', 'null'] }, reportedName: { type: ['string', 'null'] },
      openAgainstReported: { type: 'integer' }, takedownAvailable: { type: 'boolean' },
    },
    required: ['id', 'kind', 'kindLabel', 'reason', 'reasonLabel', 'details', 'contentId', 'contentKey', 'contentSummary', 'filedAt', 'status', 'resolvedBy', 'resolvedAt',
      'resolutionNote', 'tookDown', 'tookDownAt', 'reporterId', 'reporterPhone', 'reportedId', 'reportedPhone', 'reportedName', 'openAgainstReported', 'takedownAvailable'],
  } as const;

  // O1 — file. A guest may (0120); a signed-in caller is the reporter. The address has a share.
  app.post('/api/v1/reports', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['reportedUserId', 'kind', 'reason'],
        properties: { reportedUserId: UUID, kind: { type: 'string', enum: [...REPORT_KINDS] }, reason: { type: 'string', enum: [...REPORT_REASONS] },
          details: { type: ['string', 'null'], maxLength: 500 }, contentId: { ...UUID, type: ['string', 'null'] },
          contentKey: { type: ['string', 'null'], maxLength: 200 }, contentSummary: { type: ['string', 'null'], maxLength: 1000 } } },
      response: { 200: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const token = accessToken(req);
    let actor: { role: 'anon' } | { role: 'user'; accountId: string; sessionId: string } = { role: 'anon' };
    if (token !== null) {
      const v = await r.auth.verifier.verify(token);
      if (!v.ok) return fail(reply, 401, v.code);
      actor = { role: 'user', accountId: v.accountId, sessionId: v.sessionId };
    }
    const b = req.body as ReportDraft;
    const out = await withActor(r.tx, actor, (tx) => fileReport(tx, b, req.ip));
    switch (out.outcome) {
      case 'filed': return reply.code(200).send({ id: out.id });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
    }
  });

  // O2 — the queue, and one report.
  app.get('/api/v1/admin/reports', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { status: { type: 'string', enum: ['pending', 'resolved', 'dismissed'] }, cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: ROW }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: 'pending' | 'resolved' | 'dismissed'; cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => reportQueue(tx, { status, cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'validation_failed', { issues: ['cursor is not one this route minted'] });
      throw err;
    }
  });
  app.get('/api/v1/admin/reports/:id', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 200: ROW, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => reportOf(tx, id));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // O3 — the verdict, with the takedown in the same statement when asked; and its undo.
  const answer = (reply: Parameters<typeof fail>[0], out: Awaited<ReturnType<typeof resolveReport>>) => {
    switch (out.outcome) {
      case 'resolved': return reply.code(200).send({ report: out.report });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'refused':
        if (out.code === 'report_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });
        if (out.code === 'moderator_elevated') return fail(reply, 403, 'forbidden', { reason: 'not_elevated' });
        return fail(reply, 409, 'conflict', { reason: out.code });
    }
  };
  app.post('/api/v1/admin/reports/:id/resolve', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['status'],
        properties: { status: { type: 'string', enum: ['resolved', 'dismissed', 'pending'] }, note: { type: ['string', 'null'], maxLength: 300 }, takedown: { type: 'boolean' } } },
      response: { 200: { type: 'object', properties: { report: ROW }, required: ['report'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { status, note, takedown } = req.body as { status: 'resolved' | 'dismissed' | 'pending'; note?: string | null; takedown?: boolean };
    return answer(reply, await withActor(r.tx, r.actor, (tx) => resolveReport(tx, id, status, note, takedown === true)));
  });
  app.post('/api/v1/admin/reports/:id/restore', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, properties: { note: { type: ['string', 'null'], maxLength: 300 } } },
      response: { 200: { type: 'object', properties: { report: ROW }, required: ['report'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { note } = (req.body ?? {}) as { note?: string | null };
    return answer(reply, await withActor(r.tx, r.actor, (tx) => restoreReport(tx, id, note)));
  });
}
