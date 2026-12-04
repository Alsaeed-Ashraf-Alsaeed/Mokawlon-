// منصة مقاولون — the complaints register over HTTP, the moderator's side: Q7 the queue, Q8 one
// case and its files, Q9 the decision. Batch 45, migration 0279.
//
// Every route runs behind `elevated` — signed in, AND a live elevation on THIS session (A7; while the owner's
// switch is open, 0403, a listed moderator's live session is enough) —
// and the reads run under the triage policies, so the guard is a 403 in front of a read that
// would answer nothing anyway. A file is served as E5 serves a milestone's: a 302 to a GET
// signed for five minutes, `Cache-Control: private, no-store`, never the key.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, complaintCase, complaintEvidenceKey, complaintQueue, decideComplaint, type ModeratorStatus,
} from '../../core/src/complaints-admin.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { ObjectStore } from './object-store.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;
const MODERATOR_STATUSES: ModeratorStatus[] = ['received', 'inReview', 'awaitingComplainant', 'resolved', 'rejected'];
/** All seven `complaint_status` values: the state a moderator SAW may be any of them, `appealed` (open, and decidable) included — `MODERATOR_STATUSES` is what he may SET (pwR5-Q3a). */
const SEEN_STATUSES = ['received', 'inReview', 'awaitingComplainant', 'appealed', 'resolved', 'rejected', 'withdrawn'] as const;
const ACTIONS = ['underStudy', 'clarificationRequested', 'adCorrected', 'adRemoved', 'advertiserWarned', 'advertiserSuspended', 'listingLicenceChecked',
  'refunded', 'platformFixed', 'referredToAuthority', 'noViolationFound', 'outOfScope', 'duplicate', 'none'] as const;

export function registerComplaintAdminRoutes(app: FastifyInstance, deps: AuthRouteDeps & { store?: ObjectStore }): void {
  const { elevated } = guards(deps);
  const REFUSALS = { ...errorResponses, 400: ERROR_ONLY, 403: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY };
  const CASE = { type: 'string', pattern: '^[A-Za-z]{2}-[0-9]{4}-[0-9]{6}(-[A-Za-z0-9]{4})?$' } as const;
  const QUEUED = {
    type: 'object',
    properties: {
      caseNumber: { type: 'string' }, status: { type: 'string' }, statusLabel: { type: 'string' }, isOpen: { type: 'boolean' },
      category: { type: 'string' }, categoryLabel: { type: 'string' }, subject: { type: 'string' },
      complainantName: { type: 'string' }, complainantPhone: { type: 'string' }, againstPhone: { type: 'string' }, againstId: { type: ['string', 'null'] },
      registeredAt: { type: 'string' }, dueAt: { type: 'string' }, closedAt: { type: ['string', 'null'] },
      elapsedLabel: { type: 'string' }, overdue: { type: 'boolean' }, paused: { type: 'boolean' }, metSla: { type: ['boolean', 'null'] },
      lastAction: { type: 'string' }, actionLabel: { type: 'string' }, appealCount: { type: 'integer' },
      evidenceCount: { type: 'integer' }, stageCount: { type: 'integer' }, stuck: { type: 'boolean' }, routed: { type: 'boolean' },
    },
    required: ['caseNumber', 'status', 'statusLabel', 'isOpen', 'category', 'categoryLabel', 'subject', 'complainantName', 'complainantPhone', 'againstPhone', 'againstId',
      'registeredAt', 'dueAt', 'closedAt', 'elapsedLabel', 'overdue', 'paused', 'metSla', 'lastAction', 'actionLabel', 'appealCount', 'evidenceCount', 'stageCount', 'stuck', 'routed'],
  } as const;
  const CASE_VIEW = {
    type: 'object',
    properties: {
      ...QUEUED.properties,
      details: { type: 'string' }, reference: { type: 'string' }, complainantEmail: { type: 'string' }, source: { type: 'string' },
      resolutionNote: { type: 'string' }, resolvedAt: { type: ['string', 'null'] }, resolvedBy: { type: ['string', 'null'] },
      timeline: { type: 'array', items: { type: 'object', properties: {
        ordinal: { type: 'integer' }, status: { type: 'string' }, statusLabel: { type: 'string' }, action: { type: 'string' }, actionLabel: { type: 'string' },
        actor: { type: 'string' }, at: { type: 'string' }, note: { type: 'string' }, public: { type: 'boolean' }, byId: { type: ['string', 'null'] } },
        required: ['ordinal', 'status', 'statusLabel', 'action', 'actionLabel', 'actor', 'at', 'note', 'public', 'byId'] } },
      evidence: { type: 'array', items: { type: 'object', properties: {
        ordinal: { type: 'integer' }, name: { type: 'string' }, contentType: { type: 'string' }, bytes: { type: 'integer' }, at: { type: 'string' }, completed: { type: 'boolean' } },
        required: ['ordinal', 'name', 'contentType', 'bytes', 'at', 'completed'] } },
    },
    required: [...QUEUED.required, 'details', 'reference', 'complainantEmail', 'source', 'resolutionNote', 'resolvedAt', 'resolvedBy', 'timeline', 'evidence'],
  } as const;

  // Q7 — the queue.
  app.get('/api/v1/admin/complaints', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { open: { type: 'boolean' }, cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: QUEUED }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { open, cursor, limit } = req.query as { open?: boolean; cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => complaintQueue(tx, { open, cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // Q8 — one case, whole.
  app.get('/api/v1/admin/complaints/:caseNumber', {
    schema: { params: { type: 'object', required: ['caseNumber'], properties: { caseNumber: CASE } }, response: { 200: CASE_VIEW, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { caseNumber } = req.params as { caseNumber: string };
    const out = await withActor(r.tx, r.actor, (tx) => complaintCase(tx, caseNumber));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // Q8's file — a 302 to a signed GET, five minutes, never cached, never the key.
  app.get('/api/v1/admin/complaints/:caseNumber/evidence/:ordinal', {
    schema: { params: { type: 'object', required: ['caseNumber', 'ordinal'], properties: { caseNumber: CASE, ordinal: { type: 'integer', minimum: 1, maximum: 5 } } },
      response: { 302: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { caseNumber, ordinal } = req.params as { caseNumber: string; ordinal: number };
    const key = await withActor(r.tx, r.actor, (tx) => complaintEvidenceKey(tx, caseNumber, ordinal));
    if (!key) return fail(reply, 404, 'not_found');
    const store = deps.store;
    if (!store?.signGet) return fail(reply, 503, 'not_configured');
    let signedUrl;
    try { signedUrl = (await store.signGet(key, 300)).url; } catch { return fail(reply, 503, 'store_unavailable'); }
    return reply.code(302).header('location', signedUrl).header('cache-control', 'private, no-store').send();
  });

  // Q9 — the decision.
  app.post('/api/v1/admin/complaints/:caseNumber/decision', {
    schema: {
      params: { type: 'object', required: ['caseNumber'], properties: { caseNumber: CASE } },
      body: { type: 'object', additionalProperties: false, required: ['status', 'action'],
        properties: { status: { type: 'string', enum: MODERATOR_STATUSES }, action: { type: 'string', enum: [...ACTIONS] },
          // pwR5-Q3a: the state the moderator SAW; a case that moved since is refused 409 `state_changed`. Absent, the door runs as it always did. BEFORE `note`, so the site's pin on the tail of this object holds.
          seenStatus: { type: 'string', enum: [...SEEN_STATUSES] }, note: { type: ['string', 'null'], maxLength: 1000 } } },
      response: { 200: { type: 'object', properties: { complaint: CASE_VIEW }, required: ['complaint'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { caseNumber } = req.params as { caseNumber: string };
    const { status, action, note, seenStatus } = req.body as { status: ModeratorStatus; action: string; note?: string | null; seenStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) => decideComplaint(tx, caseNumber, status, action, note, seenStatus));
    switch (out.outcome) {
      case 'decided': return reply.code(200).send({ complaint: out.complaint });
      case 'unknown': return fail(reply, 404, 'not_found');
      // pwR5-Q3a: an open case that moved since the moderator read it (a colleague, the complainant's reply). A closed one keeps `closed` below.
      case 'state_changed': return fail(reply, 409, 'conflict', { reason: 'state_changed' });
      case 'refused':
        if (out.code === 'complaint_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });
        // Closed since the page was read: a moderator never reopens one, nor answers it twice (0352).
        if (out.code === 'case_closed') return fail(reply, 409, 'conflict', { reason: 'closed' });
        if (out.code === 'moderator_elevated') return fail(reply, 403, 'forbidden', { reason: 'not_elevated' });
        return fail(reply, 400, 'validation_failed', { issues: [out.code] });
    }
  });
}
