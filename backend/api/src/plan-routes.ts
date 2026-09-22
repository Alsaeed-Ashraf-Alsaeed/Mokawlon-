// منصة مقاولون — the payment schedule over HTTP: E1 read, E2 draft, E3 accept, E4 move,
// E6 close. Batch 37, migration 0267. E5 (photographs as checked uploads) is its own batch.
//
// Every rule is the door's (0060, named in 0267); a route here only says who is asking and
// maps the door's names to answers. "Not a party" and "not there" are ONE answer, 404, on
// every route: the schedule is party-only and a stranger learns nothing from an id.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  acceptPlan, closePlan, moveStage, planFor, savePlan, type StageDraft, type StageMove,
} from '../../core/src/plan.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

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

export function registerPlanRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' } as const;
  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD };

  const STAGE = {
    type: 'object',
    properties: {
      id: { type: 'string' }, key: { type: 'string' }, ordinal: { type: 'integer' },
      title: { type: 'string' }, amount: { type: 'number' }, status: { type: 'string' },
      note: { type: 'string' }, dueAt: { type: ['string', 'null'] }, updatedAt: { type: 'string' },
      photos: { type: 'array', items: { type: 'string' } },
    },
    required: ['id', 'key', 'ordinal', 'title', 'amount', 'status', 'note', 'dueAt', 'updatedAt', 'photos'],
  } as const;
  const PLAN = {
    type: 'object',
    properties: {
      requestId: { type: 'string' }, contractorId: { type: 'string' }, contractorName: { type: 'string' },
      structureVersion: { type: 'string' }, acceptedAt: { type: ['string', 'null'] },
      acceptedTotal: { type: ['number', 'null'] }, totalAmount: { type: 'number' }, paidAmount: { type: 'number' },
      completedAt: { type: ['string', 'null'] }, createdAt: { type: 'string' }, updatedAt: { type: 'string' },
      myRole: { type: 'string', enum: ['customer', 'contractor'] },
      stages: { type: 'array', items: STAGE },
    },
    required: ['requestId', 'contractorId', 'contractorName', 'structureVersion', 'acceptedAt', 'acceptedTotal',
      'totalAmount', 'paidAmount', 'completedAt', 'createdAt', 'updatedAt', 'myRole', 'stages'],
  } as const;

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
    return reply.code(200).send(plan);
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
        return reply.code(200).send(out.plan);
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

  // E6 — the customer drops a schedule nobody has accepted and nothing has started on.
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
}
