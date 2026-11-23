// منصة مقاولون — reviews over HTTP: F1 write, F2 read back, F3 reply (batch 39, migration 0271),
// F4, the other party on a project reviewed without being named (E-4), and F5, F4's read back (C2).
//
// The entitlement is the database's (0070's foreign key, 0271's doors); a route here says who
// is asking and maps the door's names to answers. "Not hired with them for that job" is ONE
// answer whatever the reason — no such project, no hire — so a review route cannot be walked to
// learn who hired whom. A hire is rated once it has ended, done or cancelled (0389): before that,
// 409 `job_not_ended`, which only reaches a party to the hire.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { CRITERIA } from '../../core/src/contractor-reviews.ts';
import { myCounterpartyReview, myReview, replyToReview, writeCounterpartyReview, writeReview, type ReviewDraft, type WriteOutcome } from '../../core/src/reviews-write.ts';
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

export function registerReviewRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD };
  // One review on the wire: C3's item shape, so the author reads back what the public sees.
  const REVIEW = {
    type: 'object',
    properties: {
      id: { type: 'string' }, rate: { type: 'number' }, body: { type: 'string' },
      reply: { type: ['string', 'null'] }, repliedAt: { type: ['string', 'null'] }, writtenAt: { type: 'string' },
      raterName: { type: 'string' }, legacy: { type: 'boolean' },
      criteria: { type: 'object', additionalProperties: { type: 'number' } },
    },
    required: ['id', 'rate', 'body', 'reply', 'repliedAt', 'writtenAt', 'raterName', 'legacy', 'criteria'],
  } as const;
  // The criteria are an ENUM in the database and a const array in core; the wire lists the
  // array, so a ninth criterion is refused here before the door refuses it by name. Which four a
  // review may score (the contractor's, from the hire's customer; the customer's, from the hire's
  // contractor, 0505) is the door's to say: the wire cannot see who is whose.
  const CRITERIA_BODY = {
    type: 'object', additionalProperties: false,
    properties: Object.fromEntries(CRITERIA.map((c) => [c, { type: 'number', minimum: 1, maximum: 5 }])),
  } as const;

  const DRAFT_PROPERTIES = {
    // One to five in halves: the door refuses anything else by name; the wire keeps the range.
    rate: { type: 'number', minimum: 1, maximum: 5 },
    body: { type: ['string', 'null'], maxLength: 400 },
    criteria: { ...CRITERIA_BODY, type: ['object', 'null'] },
  } as const;
  // F1's and F4's one answer for each of the door's names.
  const written = (reply: FastifyReply, out: WriteOutcome) => {
    switch (out.outcome) {
      case 'written': return reply.code(200).send({ id: out.id });
      case 'not_hired': return fail(reply, 403, 'not_hired');
      case 'job_not_ended': return fail(reply, 409, 'job_not_ended');
      case 'already_reviewed': return fail(reply, 409, 'already_reviewed');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'bad_rate': return fail(reply, 400, 'validation_failed', { issues: ['rate is one to five, in halves'] });
      case 'bad_criteria': return fail(reply, 400, 'validation_failed', { issues: ['criteria: an unknown name, or a score that is not one to five in halves'] });
    }
  };

  // F1 — the caller reviews a contractor (or a customer: either party, the other) for a job.
  app.post('/api/v1/contractors/:id/reviews', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['projectId', 'rate'],
        properties: { projectId: UUID, ...DRAFT_PROPERTIES },
      },
      response: { 200: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { projectId, ...draft } = req.body as { projectId: string } & ReviewDraft;
    return written(reply, await withActor(r.tx, r.actor, (tx) => writeReview(tx, id, projectId, draft)));
  });

  // F4 — the caller reviews the OTHER PARTY of their hire on this project, unnamed: the subject
  // is read from the caller's own party row, so a contractor rates the customer they worked for
  // without that customer's account id ever reaching them (E-4, the payment schedule's close).
  // Nothing on the wire names anybody: the answer is the review's id, and every refusal is F1's.
  app.post('/api/v1/requests/:id/reviews', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['rate'], properties: DRAFT_PROPERTIES },
      response: { 200: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    return written(reply, await withActor(r.tx, r.actor, (tx) => writeCounterpartyReview(tx, id, req.body as ReviewDraft)));
  });

  // F2 — the caller's own review of this subject for a job, and whether one may be written.
  app.get('/api/v1/contractors/:id/reviews/mine', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      querystring: { type: 'object', additionalProperties: false, required: ['projectId'], properties: { projectId: UUID } },
      response: {
        200: { type: 'object', properties: { review: { ...REVIEW, type: ['object', 'null'] }, canReview: { type: 'boolean' } }, required: ['review', 'canReview'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { projectId } = req.query as { projectId: string };
    const out = await withActor(r.tx, r.actor, (tx) => myReview(tx, id, projectId));
    return reply.code(200).send(out);
  });

  // F5 — F2 for F4 (C2, agreed with the app's lane, 9 Nov): the caller's own review of THE OTHER PARTY of their hire
  // on this project, and whether one may be written now, the subject read from the caller's own party row as F4 writes
  // it. Nothing on the wire names that party: the review is the caller's own, F2's shape. 404 for a project the caller
  // is party to no hire on — none, never hired there, somebody else's — one answer, so it cannot be walked to learn
  // who hired whom.
  app.get('/api/v1/requests/:id/reviews/mine', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      querystring: { type: 'object', additionalProperties: false, properties: {} },
      response: {
        200: { type: 'object', properties: { review: { ...REVIEW, type: ['object', 'null'] }, canReview: { type: 'boolean' } }, required: ['review', 'canReview'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => myCounterpartyReview(tx, id));
    if (out === null) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // F3 — the reviewed party answers, once.
  app.post('/api/v1/reviews/:reviewId/reply', {
    schema: {
      params: { type: 'object', required: ['reviewId'], properties: { reviewId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['reply'],
        properties: { reply: { type: 'string', minLength: 1, maxLength: 300 } } },
      response: { 200: { type: 'object', properties: { repliedAt: { type: 'string' } }, required: ['repliedAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { reviewId } = req.params as { reviewId: string };
    const { reply: text } = req.body as { reply: string };
    const out = await withActor(r.tx, r.actor, (tx) => replyToReview(tx, reviewId, text));
    switch (out.outcome) {
      case 'replied': return reply.code(200).send({ repliedAt: out.repliedAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_subject': return fail(reply, 403, 'forbidden', { reason: 'not_the_subject' });
      case 'already_replied': return fail(reply, 409, 'conflict', { reason: 'already_replied' });
      case 'blank': return fail(reply, 400, 'validation_failed', { issues: ['reply: nothing is left once trimmed'] });
    }
  });
}
