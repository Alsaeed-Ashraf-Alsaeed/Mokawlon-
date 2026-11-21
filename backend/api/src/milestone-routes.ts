// منصة مقاولون — a project's milestones over HTTP (migrations 0481, 0482; the owner, 17 and 18 Nov 2026: design D, latest first,
// every change agreed by both sides):
//   GET   /api/v1/chats/:id/milestones          the page of the project chat's hire: its milestones, latest first, and what waits
//   POST  /api/v1/chats/:id/milestones          «إضافة مرحلة» {title, details?, startsOn, endsOn, amount}: a proposal the other side answers
//   PATCH /api/v1/milestones/:id                the edit sheet, the same body: a proposal of mine revised in place, an agreed one asked
//   POST  /api/v1/milestones/:id/asks           {kind: done | remove}: «تم الإنجاز؟» or «حذف المرحلة», which the other side confirms
//   POST  /api/v1/chats/:id/close               «إغلاق المشروع»: the project closes when the other side accepts
//   POST  /api/v1/project-asks/:id/answer       {accept, reason?, revision?}: the other side's yes, or no with a reason; with the
//                                               revision the card showed (0487), a proposal revised since is 409 `stale`
//   POST  /api/v1/project-asks/:id/withdraw     whoever asked takes it back
// Every rule is the door's (0481); a route only says who is asking and maps the door's names to answers. Every route is signed-in
// only and party-only, and "not yours" and "not there" are ONE answer, 404, on all seven: a chat, a milestone or an ask id cannot
// be walked to learn whose it is. Every step that lands answers 200 with the page as it now stands, which the app draws.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  answerAsk, askClose, askOnMilestone, changeMilestone, proposeMilestone, threadMilestones, withdrawAsk,
  ASK_KINDS, ASK_STATES, ASK_STEPS, MILESTONE_STATES, type MilestoneFields,
} from '../../core/src/milestones.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

// The wire reason for "this ask is already answered or taken back". NOT `not_open`: that is D13's reason for a project that takes no
// more quotes, and the app maps it to THAT sentence (api_messages.dart). The door's own outcome is still `not_open`.
export const ASK_SETTLED = 'ask_settled';

/** A milestone's values on the wire: what it says, and a change's asked-for and old values. */
export const MILESTONE_VALUES_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'details', 'startsOn', 'endsOn', 'amount'],
  properties: { title: { type: 'string' }, details: { type: 'string' }, startsOn: { type: 'string' }, endsOn: { type: 'string' }, amount: { type: 'number' } },
} as const;

/** A message's milestones card (core's messageAsk), which chat-routes.ts sends on every message: null on all but the cards. */
export const ASK_CARD_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['id', 'step', 'kind', 'state', 'mine', 'latest', 'milestoneId', 'values', 'was', 'reason', 'revision'],
  properties: {
    id: { type: 'string' }, step: { type: 'string', enum: [...ASK_STEPS] }, kind: { type: 'string', enum: [...ASK_KINDS] },
    state: { type: 'string', enum: [...ASK_STATES] }, mine: { type: 'boolean' }, latest: { type: 'boolean' },
    milestoneId: { type: ['string', 'null'] },
    values: { anyOf: [MILESTONE_VALUES_SCHEMA, { type: 'null' }] }, was: { anyOf: [MILESTONE_VALUES_SCHEMA, { type: 'null' }] },
    reason: { type: ['string', 'null'] }, revision: { type: 'integer' },
  },
} as const;

/** A project chat's top card's milestones row (core's aboutMilestones), which chat-routes.ts sends in a project's `about`. */
export const ABOUT_MILESTONES_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['current', 'allDone', 'waitsForMe'],
  properties: {
    current: { anyOf: [{
      type: 'object', additionalProperties: false, required: ['id', 'title', 'startsOn', 'endsOn', 'state'],
      properties: { id: { type: 'string' }, title: { type: 'string' }, startsOn: { type: 'string' }, endsOn: { type: 'string' },
        state: { type: 'string', enum: ['proposed', 'active'] } },
    }, { type: 'null' }] },
    allDone: { type: 'boolean' }, waitsForMe: { type: 'boolean' },
  },
} as const;

const OPEN_ASK = {
  type: 'object', additionalProperties: false, required: ['id', 'kind', 'mine', 'askedAt', 'change', 'revision'],
  properties: {
    id: { type: 'string' }, kind: { type: 'string', enum: [...ASK_KINDS] }, mine: { type: 'boolean' }, askedAt: { type: 'string' },
    change: { anyOf: [MILESTONE_VALUES_SCHEMA, { type: 'null' }] }, revision: { type: 'integer' },
  },
} as const;

const MILESTONE = {
  type: 'object', additionalProperties: false,
  required: ['id', 'title', 'details', 'startsOn', 'endsOn', 'amount', 'state', 'mine', 'fromOffer', 'offeredEndsOn', 'createdAt', 'ask'],
  properties: {
    ...MILESTONE_VALUES_SCHEMA.properties,
    id: { type: 'string' }, state: { type: 'string', enum: [...MILESTONE_STATES] }, mine: { type: 'boolean' },
    fromOffer: { type: 'boolean' },
    // 0503: the end date the offer had, when the hire moved the offer's dates; null otherwise.
    offeredEndsOn: { type: ['string', 'null'] },
    createdAt: { type: 'string' }, ask: { anyOf: [OPEN_ASK, { type: 'null' }] },
  },
} as const;

/** 0503: a message's card of the accepted offer's milestones (core's offerCard), which chat-routes.ts sends on every message: null
 *  on all but that card. Live: each milestone as it stands now, earliest first; the hire's day, which a moved date's hint names. */
export const OFFER_CARD_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['hiredOn', 'milestones'],
  properties: {
    hiredOn: { type: 'string' },
    milestones: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['id', 'title', 'amount', 'startsOn', 'endsOn', 'offeredEndsOn', 'state'],
      properties: { id: { type: 'string' }, title: { type: 'string' }, amount: { type: 'number' }, startsOn: { type: 'string' },
        endsOn: { type: 'string' }, offeredEndsOn: { type: ['string', 'null'] }, state: { type: 'string', enum: [...MILESTONE_STATES] } },
    } },
  },
} as const;

/** 0503: a project chat's top card's period of the hire (core's agreedPeriodOf), which chat-routes.ts sends in a project's `about`. */
export const AGREED_PERIOD_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['startsOn', 'endsOn', 'shiftDays', 'hiredOn'],
  properties: { startsOn: { type: 'string' }, endsOn: { type: 'string' }, shiftDays: { type: 'integer' }, hiredOn: { type: 'string' } },
} as const;

export const MILESTONES_PAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['requestId', 'role', 'hire', 'otherGone', 'closing', 'canReview', 'hiredOn', 'milestones'],
  properties: {
    requestId: { type: 'string' }, role: { type: 'string', enum: ['customer', 'contractor'] },
    hire: { type: 'string', enum: ['hired', 'done', 'cancelled'] }, otherGone: { type: 'boolean' },
    closing: { anyOf: [OPEN_ASK, { type: 'null' }] }, canReview: { type: 'boolean' },
    // 0503: the hire's day in Riyadh, which a moved date's hint names.
    hiredOn: { type: 'string' },
    milestones: { type: 'array', items: MILESTONE },
  },
} as const;

const DAY = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;
// The door counts the title (1–120 once trimmed and its spaces folded) and the details (at most 500) in code points, and says which
// field it refused; the wire only bounds what a body may carry.
const FIELDS = {
  type: 'object', additionalProperties: false, required: ['title', 'startsOn', 'endsOn', 'amount'],
  properties: {
    title: { type: 'string', maxLength: 2000 }, details: { type: ['string', 'null'], maxLength: 5000 },
    startsOn: DAY, endsOn: DAY, amount: { type: 'number' },
  },
} as const;

/** Every refusal of the seven doors, by name: a field's is 400 naming the field, a stranger's 404, a block 403, the meter 429, and
 *  the rest 409 `conflict` with the door's own name (but `not_open`, ASK_SETTLED). */
type Refusal = 'unknown' | 'blocked' | 'rate_limited' | 'bad_title' | 'bad_details' | 'bad_dates' | 'dates_reversed' | 'bad_amount'
  | 'reason_required' | 'reason_too_long' | 'not_open' | 'not_live' | 'other_gone' | 'closing' | 'too_many' | 'not_yours' | 'open_ask'
  | 'not_active' | 'unchanged' | 'yours' | 'stale';
function refused(reply: FastifyReply, outcome: Refusal) {
  switch (outcome) {
    case 'unknown': return fail(reply, 404, 'not_found');
    case 'blocked': return fail(reply, 403, 'blocked');
    // A MINIMUM wait, not a promise: the hourly meter clears in an hour, the daily one (60 a person) can need longer.
    case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
    case 'bad_title': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'title' });
    case 'bad_details': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'details' });
    // Either day: one missing, not on the calendar, or more than ten years away.
    case 'bad_dates': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'dates' });
    case 'dates_reversed': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'endsOn' });
    case 'bad_amount': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'amount' });
    case 'reason_required': case 'reason_too_long': return fail(reply, 400, 'validation_failed', { reason: outcome, field: 'reason' });
    case 'not_open': return fail(reply, 409, 'conflict', { reason: ASK_SETTLED });
    case 'not_live': case 'other_gone': case 'closing': case 'too_many': case 'not_yours': case 'open_ask': case 'not_active':
    case 'unchanged': case 'yours': case 'stale':
      return fail(reply, 409, 'conflict', { reason: outcome });
  }
}

export function registerMilestoneRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const ID = { type: 'object', required: ['id'], properties: { id: UUID } } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_FIELD, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD };
  const ANSWER = { 200: MILESTONES_PAGE_SCHEMA, ...REFUSALS };

  // The page. 404 for a stranger, a chat a block has closed, a chat that is not a project's, and a pair with no hire on it.
  app.get('/api/v1/chats/:id/milestones', { schema: { params: ID, response: ANSWER } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const page = await withActor(r.tx, r.actor, (tx) => threadMilestones(tx, id));
    if (!page) return fail(reply, 404, 'not_found');
    return reply.code(200).send(page);
  });

  app.post('/api/v1/chats/:id/milestones', { schema: { params: ID, body: FIELDS, response: ANSWER } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => proposeMilestone(tx, id, req.body as MilestoneFields));
    return out.outcome === 'proposed' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });

  app.patch('/api/v1/milestones/:id', { schema: { params: ID, body: FIELDS, response: ANSWER } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => changeMilestone(tx, id, req.body as MilestoneFields));
    return out.outcome === 'revised' || out.outcome === 'asked' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });

  app.post('/api/v1/milestones/:id/asks', {
    schema: {
      params: ID,
      body: { type: 'object', additionalProperties: false, required: ['kind'], properties: { kind: { type: 'string', enum: ['done', 'remove'] } } },
      response: ANSWER,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { kind } = req.body as { kind: 'done' | 'remove' };
    const out = await withActor(r.tx, r.actor, (tx) => askOnMilestone(tx, id, kind));
    return out.outcome === 'asked' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });

  app.post('/api/v1/chats/:id/close', { schema: { params: ID, response: ANSWER } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => askClose(tx, id));
    return out.outcome === 'asked' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });

  app.post('/api/v1/project-asks/:id/answer', {
    schema: {
      params: ID,
      body: {
        type: 'object', additionalProperties: false, required: ['accept'],
        properties: {
          accept: { type: 'boolean' }, reason: { type: ['string', 'null'], maxLength: 2000 },
          // The ask's version the answer saw (0487); a build before it sends none, which is not checked.
          revision: { type: ['integer', 'null'], minimum: 1 },
        },
      },
      response: ANSWER,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { accept, reason, revision } = req.body as { accept: boolean; reason?: string | null; revision?: number | null };
    const out = await withActor(r.tx, r.actor, (tx) => answerAsk(tx, id, accept, reason ?? null, revision ?? null));
    return out.outcome === 'accepted' || out.outcome === 'rejected' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });

  app.post('/api/v1/project-asks/:id/withdraw', { schema: { params: ID, response: ANSWER } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawAsk(tx, id));
    return out.outcome === 'withdrawn' ? reply.code(200).send(out.page) : refused(reply, out.outcome);
  });
}
