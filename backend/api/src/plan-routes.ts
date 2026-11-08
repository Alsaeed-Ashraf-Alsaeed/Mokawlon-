// منصة مقاولون — the payment schedule over HTTP: E1 read, E2 draft, E3 accept, E4 move,
// E6 close (batch 37, 0267); E5 the evidence photographs as checked uploads (batch 38, 0268); E7 an agreed schedule
// deleted by both (0385).
//
// Every rule is the door's (0060, named in 0267); a route here only says who is asking and
// maps the door's names to answers. "Not a party" and "not there" are ONE answer, 404, on
// every route: the schedule is party-only and a stranger learns nothing from an id.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  acceptPlan, answerPlanClose, askPlanClose, closePlan, moveStage, planFor, savePlan, setStagePhotos, stagePhoto,
  withdrawPlanClose,
  type PlanView, type StageDraft, type StageMove,
} from '../../core/src/plan.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { ObjectStore } from './object-store.ts';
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

export function registerPlanRoutes(app: FastifyInstance, deps: AuthRouteDeps & { store?: ObjectStore }): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD };

  const STAGE = {
    type: 'object',
    properties: {
      id: { type: 'string' }, key: { type: 'string' }, ordinal: { type: 'integer' },
      title: { type: 'string' }, amount: { type: 'number' }, status: { type: 'string' },
      note: { type: 'string' }, dueAt: { type: ['string', 'null'] }, updatedAt: { type: 'string' },
      photos: { type: 'array', items: { type: 'string' } },
      // G6 (0381): a milestone of the work after the handover, «أعمال إضافية بعد التسليم».
      afterHandover: { type: 'boolean' },
    },
    required: ['id', 'key', 'ordinal', 'title', 'amount', 'status', 'note', 'dueAt', 'updatedAt', 'photos', 'afterHandover'],
  } as const;
  const PLAN = {
    type: 'object',
    properties: {
      requestId: { type: 'string' }, contractorId: { type: 'string' }, contractorName: { type: 'string' },
      structureVersion: { type: 'string' }, acceptedAt: { type: ['string', 'null'] },
      acceptedTotal: { type: ['number', 'null'] }, totalAmount: { type: 'number' }, paidAmount: { type: 'number' },
      // E7 (0385): the customer's standing ask to delete the agreed schedule, null when none.
      closeAskedAt: { type: ['string', 'null'] },
      completedAt: { type: ['string', 'null'] }, createdAt: { type: 'string' }, updatedAt: { type: 'string' },
      myRole: { type: 'string', enum: ['customer', 'contractor'] },
      canReview: { type: 'boolean' },
      stages: { type: 'array', items: STAGE },
    },
    required: ['requestId', 'contractorId', 'contractorName', 'structureVersion', 'acceptedAt', 'acceptedTotal', 'closeAskedAt',
      'totalAmount', 'paidAmount', 'completedAt', 'createdAt', 'updatedAt', 'myRole', 'canReview', 'stages'],
  } as const;

  // A photograph attached through E5 is a private object: the wire carries the API's own
  // address for it, which answers a party with a signed GET. A legacy address the loader kept
  // is carried as it is.
  const withPhotoAddresses = (plan: PlanView) => ({
    ...plan,
    stages: plan.stages.map((st) => ({
      ...st,
      photos: st.photos.map((ph) => ph.url ?? `/api/v1/requests/${plan.requestId}/plan/stages/${st.id}/photos/${ph.ordinal}`),
    })),
  });

  // E1 — the schedule, to its two parties.
  app.get('/api/v1/requests/:id/plan', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 200: PLAN, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const plan = await withActor(r.tx, r.actor, (tx) => planFor(tx, id));
    if (!plan) return fail(reply, 404, 'not_found');
    return reply.code(200).send(withPhotoAddresses(plan));
  });

  // E2 — the customer's draft: opens the schedule the first time, then writes the milestones.
  // `id` on a milestone is its key; omitted, the title is (the door's rule, 0060).
  app.put('/api/v1/requests/:id/plan', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['stages'],
        properties: {
          stages: {
            type: 'array', minItems: 1, maxItems: 30,
            items: {
              type: 'object', additionalProperties: false, required: ['title', 'amount'],
              properties: {
                id: { type: ['string', 'null'], maxLength: 120 },
                title: { type: 'string', minLength: 1, maxLength: 120 },
                amount: { type: 'number', minimum: 0, maximum: 100000000 },
                dueAt: { type: ['string', 'null'], pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
              },
            },
          },
        },
      },
      response: { 200: PLAN, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { stages } = req.body as { stages: StageDraft[] };
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const saved = await savePlan(tx, id, stages);
      return saved.outcome === 'saved' ? { saved, plan: await planFor(tx, id) } : { saved, plan: null };
    });
    switch (out.saved.outcome) {
      case 'saved':
        if (!out.plan) return fail(reply, 404, 'not_found');
        return reply.code(200).send(withPhotoAddresses(out.plan));
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_customer': return fail(reply, 403, 'forbidden', { reason: 'not_the_customer' });
      case 'too_many_stages': return fail(reply, 422, 'too_many_stages', { reason: 'max 30' });
      case 'stages_min': return fail(reply, 400, 'validation_failed', { issues: ['a schedule has at least one milestone'] });
      default: return fail(reply, 409, 'conflict', { reason: out.saved.outcome });
    }
  });

  // E3 — the contractor accepts, AT the version they were shown.
  app.post('/api/v1/requests/:id/plan/accept', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['structureVersion'],
        properties: { structureVersion: { type: 'string', pattern: '^[0-9]{1,18}$' } } },
      response: { 200: { type: 'object', properties: { acceptedAt: { type: 'string' } }, required: ['acceptedAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { structureVersion } = req.body as { structureVersion: string };
    const out = await withActor(r.tx, r.actor, (tx) => acceptPlan(tx, id, structureVersion));
    switch (out.outcome) {
      case 'accepted': return reply.code(200).send({ acceptedAt: out.acceptedAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_contractor': return fail(reply, 403, 'forbidden', { reason: 'not_the_contractor' });
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // E4 — one move on the matrix. The contractor starts and submits; the customer approves,
  // pays, or sends back (`submitted → inProgress`).
  app.post('/api/v1/requests/:id/plan/stages/:stageId/move', {
    schema: {
      params: { type: 'object', required: ['id', 'stageId'], properties: { id: UUID, stageId: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['next'],
        properties: {
          next: { type: 'string', enum: ['inProgress', 'submitted', 'approved', 'paid'] },
          note: { type: ['string', 'null'], maxLength: 280 },
        },
      },
      response: { 200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] }, ...REFUSALS, 403: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, stageId } = req.params as { id: string; stageId: string };
    const { next, note } = req.body as { next: StageMove; note?: string | null };
    const out = await withActor(r.tx, r.actor, (tx) => moveStage(tx, id, stageId, next, note));
    switch (out.outcome) {
      case 'moved': return reply.code(200).send({ status: out.status });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'move_not_allowed': return fail(reply, 403, 'move_not_allowed', { reason: next });
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // E5 — the contractor's evidence on a milestone, the whole set: the caller's own completed
  // `stage_evidence` uploads (U1/U2), six at most. Refused once the milestone is approved or paid:
  // the photographs the customer accepted it on are the record (`evidence_frozen`, 0314).
  app.put('/api/v1/requests/:id/plan/stages/:stageId/photos', {
    schema: {
      params: { type: 'object', required: ['id', 'stageId'], properties: { id: UUID, stageId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['uploadIds'],
        properties: { uploadIds: { type: 'array', maxItems: 6, items: UUID } } },
      response: { 200: { type: 'object', properties: { photos: { type: 'integer' } }, required: ['photos'] }, ...REFUSALS, 403: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, stageId } = req.params as { id: string; stageId: string };
    const { uploadIds } = req.body as { uploadIds: string[] };
    const out = await withActor(r.tx, r.actor, (tx) => setStagePhotos(tx, id, stageId, uploadIds));
    switch (out.outcome) {
      case 'set': return reply.code(200).send({ photos: out.photos });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_contractor': return fail(reply, 403, 'forbidden', { reason: 'not_the_contractor' });
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // E5's read: one photograph, to a party, as a short-lived signed address on the store — a
  // private object is never at a public address. A store that cannot sign a GET answers 503
  // `not_configured`, never a guess. A legacy picture is the address the loader kept.
  app.get('/api/v1/requests/:id/plan/stages/:stageId/photos/:ordinal', {
    schema: {
      params: { type: 'object', required: ['id', 'stageId', 'ordinal'],
        properties: { id: UUID, stageId: UUID, ordinal: { type: 'integer', minimum: 1, maximum: 6 } } },
      response: { 302: { type: 'null' }, ...REFUSALS, 503: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, stageId, ordinal } = req.params as { id: string; stageId: string; ordinal: number };
    const hit = await withActor(r.tx, r.actor, (tx) => stagePhoto(tx, id, stageId, ordinal));
    if (!hit) return fail(reply, 404, 'not_found');
    if ('url' in hit) return reply.code(302).header('location', hit.url).header('cache-control', 'private, no-store').send();
    const store = deps.store;
    if (!store?.signGet) return fail(reply, 503, 'not_configured');
    const signed = await store.signGet(hit.key, 300);
    return reply.code(302).header('location', signed.url).header('cache-control', 'private, no-store').send();
  });

  // E6 — the customer drops a schedule nobody has accepted and nothing has started on. One the contractor agreed to is
  // refused (`accepted`): that one goes by E7's ask, below.
  app.delete('/api/v1/requests/:id/plan', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => closePlan(tx, id));
    switch (out) {
      case 'closed': return reply.code(204).send();
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_customer': return fail(reply, 403, 'forbidden', { reason: 'not_the_customer' });
      default: return fail(reply, 409, 'conflict', { reason: out });
    }
  });

  // E7 — the customer asks to delete a schedule the contractor agreed to (every milestone pending). A second ask is the
  // first one. A never-accepted schedule is refused here (`never_accepted`): DELETE /plan deletes it alone.
  app.post('/api/v1/requests/:id/plan/closing', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 200: { type: 'object', properties: { closeAskedAt: { type: 'string' } }, required: ['closeAskedAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => askPlanClose(tx, id));
    switch (out.outcome) {
      case 'asked': return reply.code(200).send({ closeAskedAt: out.closeAskedAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_customer': return fail(reply, 403, 'forbidden', { reason: 'not_the_customer' });
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // E7 — the customer takes the ask back. Nothing asked is the same 204.
  app.delete('/api/v1/requests/:id/plan/closing', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawPlanClose(tx, id));
    switch (out) {
      case 'withdrawn': return reply.code(204).send();
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_customer': return fail(reply, 403, 'forbidden', { reason: 'not_the_customer' });
    }
  });

  // E7 — the contractor answers: `agree` true deletes the schedule, false leaves it exactly as it is. A refusal may say
  // why (`reason`, 0386), and the customer's notice carries it; an agreement says nothing more.
  app.post('/api/v1/requests/:id/plan/closing/answer', {
    // BEFORE validation, because validation coerces (me-routes' `isAvailable`, mokawlon-a0): `"agree": "true"` became
    // true and `null` became false. A yes deletes the schedule for good, so only a JSON boolean is an answer — and a
    // reason sent with one is a client unsure what it is saying, refused before anything is deleted.
    preValidation: async (req, reply) => {
      const b = req.body as { agree?: unknown; reason?: unknown } | undefined;
      if (b && typeof b === 'object' && 'agree' in b && typeof b.agree !== 'boolean') {
        return fail(reply, 400, 'invalid', { field: 'agree' });
      }
      // Named here, and its length too: the schema's own refusal of an overlong one names no field.
      if (b && typeof b === 'object' && 'reason' in b
          && (b.agree !== false || typeof b.reason !== 'string' || [...b.reason].length > 300)) {
        return fail(reply, 400, 'invalid', { field: 'reason' });
      }
    },
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['agree'],
        properties: { agree: { type: 'boolean' }, reason: { type: 'string', maxLength: 300 } },
      },
      response: { 200: { type: 'object', properties: { closed: { type: 'boolean' } }, required: ['closed'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { agree, reason } = req.body as { agree: boolean; reason?: string };
    const out = await withActor(r.tx, r.actor, (tx) => answerPlanClose(tx, id, agree, reason ?? null));
    switch (out.outcome) {
      case 'answered': return reply.code(200).send({ closed: out.closed });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_contractor': return fail(reply, 403, 'forbidden', { reason: 'not_the_contractor' });
      case 'reason_on_refusal': return fail(reply, 400, 'invalid', { field: 'reason' });
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });
}
