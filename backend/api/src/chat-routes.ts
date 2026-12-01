// منصة مقاولون — the conversations over HTTP: J1 list, J2 open, J3 read, J4 older, J5 send,
// J6 read-mark. Batch 40, migration 0273. J7 (the stream) is its own batch. Pictures (J-3):
// J5 takes an upload id, and each one is read through its own signed address (0364).
//
// Every route is party-only. "Not a party", "no such thread" and "closed by a block" are ONE
// answer, 404, on every route that names a thread (the block on the send is the exception,
// refused openly — decision P): a thread id cannot be walked to learn who talks to whom.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, chatPhoto, chatUnreadTabs, markRead, myThreads, olderMessages, openThread, openThreadAsHired, openThreadByAdvert, sendMessage, threadIsOpen, threadWithMessages,
  ABOUT_STATUSES, CHAT_TAB_KINDS, CHAT_TAB_STATES, CLOSED_AS, THREAD_ADVERT_KINDS, type Advert, type ChatTabKind, type ChatTabState,
} from '../../core/src/chat.ts';
import { DEAL_STATES } from '../../core/src/deals.ts';
import { ABOUT_MILESTONES_SCHEMA, AGREED_PERIOD_SCHEMA, ASK_CARD_SCHEMA, OFFER_CARD_SCHEMA } from './milestone-routes.ts';
import type { ObjectStore } from './object-store.ts';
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

export function registerChatRoutes(app: FastifyInstance, deps: AuthRouteDeps & { store?: ObjectStore }): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_FIELD, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD };
  // The card's details of the advert a thread is about (core's aboutOf; §6.3): one shape for the four kinds, each field named, so
  // nothing core does not name can ride out. A gone advert sends kind, title, status and mine alone; an unreadable one, kind and
  // status. No photograph, no phone, no licence number.
  const ABOUT = {
    type: 'object', additionalProperties: false, required: ['kind', 'status'],
    properties: {
      kind: { type: 'string', enum: [...THREAD_ADVERT_KINDS] }, title: { type: 'string' }, mine: { type: 'boolean' },
      status: { type: 'string', enum: [...new Set(Object.values(ABOUT_STATUSES).flat())] },
      // The offer a property or a good is advertised under (a good's since the goods P3 follow-up: the card reads its price line and its
      // sold word from it, and guesses only where a server names none).
      propertyType: { type: ['string', 'null'] }, offerType: { type: ['string', 'null'] }, offerGroup: { type: ['string', 'null'] },
      price: { type: ['number', 'null'] }, priceNegotiable: { type: 'boolean' }, area: { type: ['number', 'null'] },
      bedrooms: { type: ['integer', 'null'] }, bathrooms: { type: ['integer', 'null'] },
      categoryKey: { type: ['string', 'null'] }, condition: { type: ['string', 'null'] }, priceText: { type: 'string' },
      priceUnit: { type: ['string', 'null'] }, unitKey: { type: ['string', 'null'] }, unitRaw: { type: ['string', 'null'] },
      projectTypeKey: { type: ['string', 'null'] }, trades: { type: 'array', items: { type: 'integer' } },
      budgetMin: { type: ['number', 'null'] }, budgetMax: { type: ['number', 'null'] }, isUrgent: { type: 'boolean' },
      applicationsCount: { type: 'integer' },
      cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
      // The pair's newest deal on a property or a good: its state as the strip reads it, and whether the caller is its owner (the
      // publisher who asked «تم الاتفاق»), a boolean as every `mine` here.
      deal: { anyOf: [{ type: 'object', additionalProperties: false, required: ['state', 'mine'],
        properties: { state: { type: 'string', enum: [...DEAL_STATES] }, mine: { type: 'boolean' } } }, { type: 'null' }] },
      // A project's: the contractor party's quote (its application's status) and hire, and the hire's figure (null with none).
      quote: { type: ['string', 'null'] }, hire: { type: ['string', 'null'], enum: ['hired', 'done', 'cancelled', null] },
      agreedPrice: { type: ['number', 'null'] },
      // A project's: its hire's milestones row of the room's top card (0481), null with no hire.
      milestones: { anyOf: [ABOUT_MILESTONES_SCHEMA, { type: 'null' }] },
      // A project's: its hire's period, the accepted offer's, moved when it was accepted after its start (0503); null with none.
      agreedPeriod: { anyOf: [AGREED_PERIOD_SCHEMA, { type: 'null' }] },
      // 0533 (MOD-CANCEL): the WIRE FLAG of a project a moderator's takedown cancelled: its card carries exactly kind, title, status, mine, this and (when the pair was hired) hire. Sent `true` for that card ONLY, never on any other (absent, and a client reads
      // absent as false). Named here or the response schema strips it and the app draws a dead offer row.
      takenDown: { type: 'boolean' },
    },
  } as const;
  // The other person on a people chat (core's personOf; §19.4): what their own public profile shows this caller. Six keys, and no
  // id, phone, email or licence among them.
  const PERSON = {
    type: 'object', additionalProperties: false, required: ['kind', 'city', 'verified', 'nafathVerified', 'falVerified', 'rating', 'trades'],
    properties: {
      kind: { type: 'string', enum: ['contractor', 'customer'] }, city: { type: ['string', 'null'] },
      verified: { type: 'boolean' }, nafathVerified: { type: 'boolean' }, falVerified: { type: 'boolean' },
      rating: { anyOf: [{ type: 'object', additionalProperties: false, required: ['avg', 'count'],
        properties: { avg: { type: 'number' }, count: { type: 'integer' } } }, { type: 'null' }] },
      trades: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['tradeId', 'ordinal', 'isPrimary'],
        properties: { tradeId: { type: 'integer' }, ordinal: { type: 'integer' }, isPrimary: { type: 'boolean' } } } },
    },
  } as const;
  const THREAD = {
    type: 'object',
    properties: {
      id: { type: 'string' }, otherId: { type: 'string' }, otherName: { type: 'string' }, otherImageUrl: { type: 'string' },
      // The other party deleted their account (0442): the app says «هذا الحساب غير موجود» in the room. Named here or the response
      // schema would strip it.
      otherGone: { type: 'boolean' },
      projectSummary: { type: 'string' }, requestId: { type: ['string', 'null'] },
      // What the thread is about (0436): a property, a listing, a sponsored ad or a project, and its id; both null for the pair's
      // general thread. Named here or the response schema would strip them.
      advertKind: { type: ['string', 'null'], enum: [...THREAD_ADVERT_KINDS, null] }, advertId: { type: ['string', 'null'] },
      lastMessageText: { type: 'string' }, lastMessageAt: { type: ['string', 'null'] }, lastMessageMine: { type: 'boolean' },
      unread: { type: 'integer' }, createdAt: { type: 'string' },
      // The chat closed with its advert (0447): when, and whether this pair still writes ('agreed') or reads only. Null while open.
      closedAt: { type: ['string', 'null'] }, closedAs: { type: ['string', 'null'], enum: [...CLOSED_AS, null] },
      // The card (§6.3, §19.4): the advert's details, null for a general chat; the person, on a people chat only.
      about: { anyOf: [ABOUT, { type: 'null' }] }, person: { anyOf: [PERSON, { type: 'null' }] },
    },
    required: ['id', 'otherId', 'otherName', 'otherImageUrl', 'otherGone', 'projectSummary', 'requestId', 'advertKind', 'advertId', 'lastMessageText', 'lastMessageAt', 'lastMessageMine', 'unread', 'createdAt', 'closedAt', 'closedAs', 'about', 'person'],
  } as const;
  /** One row of the chats page's tab counts (J8's `tabs`). */
  const TAB_COUNTS = {
    type: 'object', additionalProperties: false,
    properties: { all: { type: 'integer' }, property: { type: 'integer' }, listing: { type: 'integer' }, request: { type: 'integer' }, people: { type: 'integer' } },
    required: ['all', 'property', 'listing', 'request', 'people'],
  } as const;
  const MESSAGE = {
    type: 'object',
    properties: {
      id: { type: 'string' }, senderId: { type: 'string' }, mine: { type: 'boolean' },
      text: { type: 'string' }, imageUrl: { type: ['string', 'null'] }, sentAt: { type: 'string' },
      // A milestones card (0481): its ask and its moment, as it stands now; null on every other message.
      ask: { anyOf: [ASK_CARD_SCHEMA, { type: 'null' }] },
      // The accepted offer's milestones card (0503), live; null on every other message.
      offerMilestones: { anyOf: [OFFER_CARD_SCHEMA, { type: 'null' }] },
    },
    required: ['id', 'senderId', 'mine', 'text', 'imageUrl', 'sentAt', 'ask', 'offerMilestones'],
  } as const;
  const page = (item: object) => ({
    type: 'object',
    properties: { items: { type: 'array', items: item }, nextCursor: { type: ['string', 'null'] } },
    required: ['items', 'nextCursor'],
  } as const);

  // J1 — my threads, newest activity first. The chats page's tabs (the owner, 13 Nov 2026; three top tabs since 14 Nov): `state`
  // «نشطة» 'open' / «مكتملة» 'agreed' / «مغلقة» 'readOnly', or 'closed', both closings, which the two-tab build still asks for;
  // and `kind` a listing tab or «الأشخاص». Each optional, absent meaning all: a call with neither lists what it always listed, so
  // every client in use keeps working. Both are named here: the querystring takes no other field. A cursor is its tab's only
  // (core's threadsTab); another's is 400 `bad_cursor`, and the app reads that tab from the top.
  app.get('/api/v1/chats', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: {
          cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 },
          state: { type: 'string', enum: [...CHAT_TAB_STATES] }, kind: { type: 'string', enum: [...CHAT_TAB_KINDS] },
        } },
      response: { 200: page(THREAD), ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit, state, kind } = req.query as { cursor?: string; limit?: number; state?: ChatTabState; kind?: ChatTabKind };
    try {
      const out = await withActor(r.tx, r.actor, (tx) => myThreads(tx, { cursor, limit, state, kind }));
      return reply.code(200).send(out);
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // J8 — how many unread messages I have in all: the chats tab's red number (owner, 10 Nov 2026), and since the tabs
  // (13 Nov) the number on each tab of the chats page by kind: `tabs.open`, `tabs.agreed` and `tabs.readOnly` for the three top
  // tabs (14 Nov), and `tabs.closed`, both closings, for the two-tab build. Core's chatUnreadTabs: sums of the counters the
  // server keeps, over the open threads the list shows, in one pass, each capped at 100 (the badge's «99+»). `unread` is what
  // it always was, closed chats included. A sum and capped, never a count.
  app.get('/api/v1/chats/unread', {
    schema: {
      querystring: { type: 'object', additionalProperties: false, properties: {} },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            unread: { type: 'integer' },
            tabs: {
              type: 'object', additionalProperties: false,
              properties: Object.fromEntries(CHAT_TAB_STATES.map((s) => [s, TAB_COUNTS])), required: [...CHAT_TAB_STATES],
            },
          },
          required: ['unread', 'tabs'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => chatUnreadTabs(tx)));
  });

  // J2 — open (or find) my thread with somebody: by their account, or BY ADVERT — a property's, a listing's or a sponsored
  // ad's id, whose owner the server finds (owner, 27 Oct 2026; the sponsored ad since 10 Nov, when contact became the app's
  // alone), so an advertiser's account reaches no card or detail page. Exactly one of the four. The thread is ABOUT what it
  // was opened from (0436): the advert's own, the project's own (`requestId`, by account), or the pair's general one. A blocked pair is refused
  // openly (decision P); opening by advert is metered (core's CHAT_BY_ADVERT),
  // and carries no `requestId`: a thread from an advert has no request, and a request that is no request would fail the
  // call after the meter's take, rolling the take back with it (J-2a's review, F1). By account, a `requestId` naming no
  // request is a 404 on that field. The summary refuses a NUL, which Postgres text cannot hold: bound, it failed the call
  // after the take the same way (F3), and by account it was a 500. The 200 names the other party, `otherId`, as J3 names
  // them on that thread at that moment (core's openThread reads it through J3's query), so the app need not read J3 to
  // learn who it opened a thread with; it is null exactly when J3 answers 404 on it: a pair blocked after their thread
  // exists (`created: false`), or a block committed during this call itself, on a thread this call created
  // (`created: true`). A client reads null as closed whatever `created` says.
  app.post('/api/v1/chats', {
    schema: {
      body: { type: 'object', additionalProperties: false,
        properties: {
          otherUserId: UUID, propertyId: UUID, listingId: UUID, sponsoredAdId: UUID,
          projectSummary: { type: ['string', 'null'], maxLength: 200, pattern: '^[^\\u0000]*$' },
          requestId: { ...UUID, type: ['string', 'null'] },
        },
        // The two rules stand apart. Inside an advert's branch, the requestId rule made that branch fail, so a body naming
        // an account AND an advert beside a requestId matched the account's branch alone — valid, opened by account, the
        // advert ignored (J-2a's review, F4).
        oneOf: [{ required: ['otherUserId'] }, { required: ['propertyId'] }, { required: ['listingId'] }, { required: ['sponsoredAdId'] }],
        not: { anyOf: [{ required: ['propertyId', 'requestId'] }, { required: ['listingId', 'requestId'] },
                       { required: ['sponsoredAdId', 'requestId'] }] } },
      response: {
        200: { type: 'object', properties: { id: { type: 'string' }, created: { type: 'boolean' }, otherId: { type: ['string', 'null'] } },
          required: ['id', 'created', 'otherId'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { otherUserId, propertyId, listingId, sponsoredAdId, projectSummary, requestId } = req.body as {
      otherUserId?: string; propertyId?: string; listingId?: string; sponsoredAdId?: string;
      projectSummary?: string | null; requestId?: string | null;
    };
    // The schema's one-of made exactly one of the four present, so the last arm is the sponsored ad's.
    const advert: Advert = propertyId !== undefined ? { kind: 'property', id: propertyId }
      : listingId !== undefined ? { kind: 'listing', id: listingId } : { kind: 'sponsoredAd', id: sponsoredAdId! };
    const out = await withActor(r.tx, r.actor, (tx) => otherUserId !== undefined
      ? openThread(tx, otherUserId, projectSummary, requestId)
      : openThreadByAdvert(tx, advert, projectSummary));
    switch (out.outcome) {
      case 'opened': return reply.code(200).send({ id: out.id, created: out.created, otherId: out.otherId });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_request': return fail(reply, 404, 'not_found', { field: 'requestId' });
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      case 'blocked': return fail(reply, 403, 'blocked');
      case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
    }
  });

  // J2 BY HIRE — the contractor HIRED on a project opens (or finds) their thread with its customer (owner item 21a, 10 Nov
  // 2026), whom the project's page does not name: the server finds them from the caller's own hire (core's openThreadAsHired).
  // ONE 404, with one body, for every miss — no such project, a deleted one, the project's own customer, an applicant who
  // was not hired, a contractor un-hired earlier, a stranger — so the door tells nobody which of them they are; a guest is
  // the 401 every route here gives. No meter: it can only answer the caller's OWN hires, so it walks nothing. The 200 is J2's,
  // and its `otherId` is the customer as J3 names them on that thread (null when a block has closed it). The summary is
  // bounded, and used only when this call creates the thread — which is the exception, since approving a quote already
  // opens one (0259); a NUL in it is refused at the door on every route (B-NUL), so it carries no pattern of its own.
  app.post('/api/v1/requests/:id/chat', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false,
        properties: { projectSummary: { type: ['string', 'null'], maxLength: 200 } } },
      response: {
        200: { type: 'object', properties: { id: { type: 'string' }, created: { type: 'boolean' }, otherId: { type: ['string', 'null'] } },
          required: ['id', 'created', 'otherId'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { projectSummary } = req.body as { projectSummary?: string | null };
    const out = await withActor(r.tx, r.actor, (tx) => openThreadAsHired(tx, id, projectSummary));
    switch (out.outcome) {
      case 'opened': return reply.code(200).send({ id: out.id, created: out.created, otherId: out.otherId });
      case 'blocked': return fail(reply, 403, 'blocked');
      // The miss, in every spelling: `unknown_request` (the project deleted between the hire's read and the thread's insert)
      // and `self` (the customer is the caller; engagements' CHECK makes it impossible) are not a different answer.
      case 'unknown': case 'unknown_request': case 'self': return fail(reply, 404, 'not_found');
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

  // J5 — send words, a photograph (an upload id, kind chat_image), or both. The door queues the
  // other side's push and the stream's notify.
  app.post('/api/v1/chats/:id/messages', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false,
        // Words, a picture, or both: one of the two is required. A picture alone omits `text`.
        anyOf: [{ required: ['text'] }, { required: ['uploadId'] }],
        properties: { text: { type: 'string', minLength: 1, maxLength: 4000 }, uploadId: UUID } },
      response: { 200: { type: 'object', properties: { id: { type: 'string' }, sentAt: { type: 'string' } }, required: ['id', 'sentAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { text, uploadId } = req.body as { text?: string; uploadId?: string };
    const out = await withActor(r.tx, r.actor, (tx) => sendMessage(tx, id, text ?? '', uploadId ?? null));
    switch (out.outcome) {
      case 'sent': return reply.code(200).send({ id: out.id, sentAt: out.sentAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'blocked': return fail(reply, 403, 'blocked');
      case 'empty': return fail(reply, 400, 'validation_failed', { issues: ['a message has words'] });
      // Not the caller's, not a chat picture, never finished, or let go: one answer, the id is
      // this client's own upload. Sent already: a retry after a lost answer (the first landed).
      case 'unknown_photo': return fail(reply, 409, 'conflict', { reason: 'unknown_photo' });
      case 'already_used': return fail(reply, 409, 'conflict', { reason: 'already_used' });
      // The other party has deleted their account (0443): nothing is stored and nobody is pushed. Answered where J3 says
      // otherGone, after a block (a blocked pair is 403, as before) and before the picture is looked at. The app maps the
      // reason to «هذا الحساب غير موجود» (mokawlon-25, who pins the string).
      case 'other_gone': return fail(reply, 409, 'conflict', { reason: 'other_gone' });
      // The chat closed with its advert and is read-only for this pair (0448; the owner, 13 Nov 2026: «no more messgaes
      // when a lsiting is closed»): nothing is stored and nobody is pushed. The pair who agreed keep writing (200), and a
      // people chat never closes. Answered after other_gone and before the picture is looked at.
      case 'advert_closed': return fail(reply, 409, 'conflict', { reason: 'advert_closed' });
    }
  });

  // A message's photograph, to a party of an open thread, as a short-lived signed address on the
  // store: a private object is never at a public address (E5's photo route, the same answers). A
  // store that cannot sign a GET is 503 `not_configured`, never a guess. A migrated picture is
  // never at this address (404): the reads answer the address the loader kept (REVIEW-CP).
  app.get('/api/v1/chats/:id/messages/:messageId/photo', {
    schema: {
      params: { type: 'object', required: ['id', 'messageId'], properties: { id: UUID, messageId: UUID } },
      response: { 302: { type: 'null' }, ...REFUSALS, 503: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, messageId } = req.params as { id: string; messageId: string };
    const hit = await withActor(r.tx, r.actor, (tx) => chatPhoto(tx, id, messageId));
    if (!hit) return fail(reply, 404, 'not_found');
    const store = deps.store;
    if (!store?.signGet) return fail(reply, 503, 'not_configured');
    const signed = await store.signGet(hit.key, 300);
    return reply.code(302).header('location', signed.url).header('cache-control', 'private, no-store').send();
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
