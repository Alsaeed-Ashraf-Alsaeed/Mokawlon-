// منصة مقاولون — reports over HTTP: O1 file (anyone, signed in or not), O2 the moderator's
// queue, O3 the verdict and its undo. Batch 47, migration 0288.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { REPORT_KINDS, REPORT_REASONS, fileReport, fileReportByContent, type ReportDraft, type ReportReason } from '../../core/src/reports.ts';
import { CONTENT_FIELDS, CONTENT_ONE_OF, contentOf } from './content-schema.ts';
import { BadCursorError, reportOf, reportQueue, resolveReport, restoreReport } from '../../core/src/reports-admin.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerReportRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { ready, elevated, signedInOrGuest } = guards(deps);
  const REFUSALS = { ...errorResponses, 400: ERROR_ONLY, 403: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY, 429: ERROR_ONLY };
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const ROW = {
    type: 'object',
    properties: {
      id: { type: 'string' }, kind: { type: 'string' }, kindLabel: { type: 'string' }, reason: { type: 'string' }, reasonLabel: { type: 'string' }, details: { type: 'string' },
      contentId: { type: ['string', 'null'] }, contentKey: { type: ['string', 'null'] }, contentSummary: { type: 'string' }, filedAt: { type: 'string' },
      status: { type: 'string' }, resolvedBy: { type: ['string', 'null'] }, resolvedAt: { type: ['string', 'null'] }, resolutionNote: { type: 'string' },
      tookDown: { type: 'boolean' }, tookDownAt: { type: ['string', 'null'] },
      // Names, never phones (pathwalk round 5, item 43): the card shows who by name, and a field not shown is not sent.
      reporterId: { type: ['string', 'null'] }, reporterName: { type: ['string', 'null'] },
      reportedId: { type: ['string', 'null'] }, reportedName: { type: ['string', 'null'] },
      openAgainstReported: { type: 'integer' }, takedownAvailable: { type: 'boolean' },
      // REPORT-HOLD (0370/0371): the pictures dropped from the reported project while the report is open, kept for it.
      heldPhotos: { type: 'array', items: { type: 'string' } },
      // 0399: another moderator must decide it, because the CALLER is tied to a party (the door's refusal, read ahead).
      routed: { type: 'boolean' },
      // 0519: the CALLER is tied to a party and may decide it anyway, because no other moderator is free (the deadlock permit, read ahead): the
      // card warns before the press. And whether such a decision was made on it (a record; names nobody).
      inConflict: { type: 'boolean' }, decidedInConflict: { type: 'boolean' },
      // 0519: the CALLER is himself the reported party or the reporter: a party never decides (the card says that, not «another moderator decides»).
      party: { type: 'boolean' },
    },
    required: ['id', 'kind', 'kindLabel', 'reason', 'reasonLabel', 'details', 'contentId', 'contentKey', 'contentSummary', 'filedAt', 'status', 'resolvedBy', 'resolvedAt',
      'resolutionNote', 'tookDown', 'tookDownAt', 'reporterId', 'reporterName', 'reportedId', 'reportedName', 'openAgainstReported', 'takedownAvailable', 'heldPhotos', 'routed', 'inConflict', 'decidedInConflict', 'party'],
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
    const actor = await signedInOrGuest(req, reply, r.auth); if (!actor) return reply;
    const b = req.body as ReportDraft;
    const out = await withActor(r.tx, actor, (tx) => fileReport(tx, b, req.ip));
    switch (out.outcome) {
      case 'filed': return reply.code(200).send({ id: out.id });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
      // E6: «سبب آخر» with fewer than ten characters of its own words; nothing was filed and the share was not taken.
      case 'details_required': return fail(reply, 400, 'validation_failed', { issues: ['details'] });
    }
  });

  // O1b — file by content (REPORT-BY-CONTENT; the owner, 3 and 5 Nov 2026): a property's, a listing's, a sponsored
  // advert's or a request's page names nobody, so the body names the content and the server finds whom the report is
  // about (core's content-owner.ts). Anyone may, as O1; the same share of the address, taken first. The answer is the
  // report's id and nothing of whom it names; a hidden advert is a 404 as no advert is. A NUL in `details`, which
  // Postgres text cannot hold and which would fail the insert after the share was taken, is refused at the door before
  // the route runs, as on every route (B-NUL, server.ts).
  app.post('/api/v1/reports/by-content', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['reason'],
        properties: { ...CONTENT_FIELDS, reason: { type: 'string', enum: [...REPORT_REASONS] },
          details: { type: ['string', 'null'], maxLength: 500 } },
        oneOf: [...CONTENT_ONE_OF] },
      response: { 200: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const actor = await signedInOrGuest(req, reply, r.auth); if (!actor) return reply;
    const b = req.body as Parameters<typeof contentOf>[0] & { reason: ReportReason; details?: string | null };
    const out = await withActor(r.tx, actor, (tx) => fileReportByContent(tx, { content: contentOf(b), reason: b.reason, details: b.details ?? null }, req.ip));
    switch (out.outcome) {
      case 'filed': return reply.code(200).send({ id: out.id });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
      // E6: «سبب آخر» with fewer than ten characters of its own words; nothing was filed and the share was not taken.
      case 'details_required': return fail(reply, 400, 'validation_failed', { issues: ['details'] });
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
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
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
      case 'state_changed': return fail(reply, 409, 'conflict', { reason: 'state_changed' });
      case 'refused':
        if (out.code === 'report_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });
        // 0519: the caller is a party of the report himself: a party never decides, and nobody else's deciding is promised.
        if (out.code === 'report_party') return fail(reply, 409, 'conflict', { reason: 'party' });
        if (out.code === 'moderator_elevated') return fail(reply, 403, 'forbidden', { reason: 'not_elevated' });
        return fail(reply, 409, 'conflict', { reason: out.code });
    }
  };
  app.post('/api/v1/admin/reports/:id/resolve', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['status'],
        properties: { status: { type: 'string', enum: ['resolved', 'dismissed', 'pending'] }, note: { type: ['string', 'null'], maxLength: 300 }, takedown: { type: 'boolean' },
          // pwR5-Q3a: the state the moderator SAW; an item that moved since is refused 409 `state_changed`. Absent, the door runs as it always did.
          seenStatus: { type: 'string', enum: ['pending', 'resolved', 'dismissed'] } } },
      response: { 200: { type: 'object', properties: { report: ROW }, required: ['report'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { status, note, takedown, seenStatus } = req.body as { status: 'resolved' | 'dismissed' | 'pending'; note?: string | null; takedown?: boolean; seenStatus?: string };
    return answer(reply, await withActor(r.tx, r.actor, (tx) => resolveReport(tx, id, status, note, takedown === true, seenStatus)));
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
