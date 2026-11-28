// منصة مقاولون — the caller's own lists over HTTP: V1/V2 push tokens, L1–L3 saved things,
// M1–M3 blocked accounts, N1–N4 ideabooks. Batch 48, migration 0291. And C9, a contact's notice to the contractor (0344).
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  SAVED_KINDS, block, blockByContent, blockedAccounts, contractorContacted, forgetPushToken, registerPushToken, save, savedIds, unblock, unsave,
  type DevicePlatform, type SavedKind,
} from '../../core/src/social.ts';
import { deleteIdeabook, ideabook, myIdeabooks, putIdeabook, type IdeabookPhotoDraft } from '../../core/src/ideabooks.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { CONTENT_FIELDS, CONTENT_ONE_OF, contentOf } from './content-schema.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

// 0528: the block doors' 409 `conflict` reasons `block_hired` and `block_working` carry the hire's project and its text, which a schema that names neither would strip (fast-json-stringify drops what a
// schema does not declare): `projectId` and `label`, both always sent ('' for a text that may not be read or that is blank).
const ERROR_WITH_PROJECT = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } },
    projectId: { type: 'string' }, label: { type: 'string' } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerSocialRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const REFUSALS = { ...errorResponses, 404: ERROR_ONLY, 409: ERROR_ONLY };
  /** M2's and M2b's: a block over a hire under way is a 409 that names the project. */
  const BLOCK_REFUSALS = { ...REFUSALS, 409: ERROR_WITH_PROJECT };
  const hireRefusal = (reply: Parameters<typeof fail>[0], out: { outcome: 'hired' | 'working'; projectId: string; label: string }) =>
    fail(reply, 409, 'conflict', { reason: out.outcome === 'hired' ? 'block_hired' : 'block_working', projectId: out.projectId, label: out.label });
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const KIND = { type: 'string', enum: [...SAVED_KINDS] } as const;

  // V1, V2 — this device's push token, in the BODY and never in the path (56a, c8's note on
  // 55c). The token decides whose notifications a device receives: V1 under any bearer moves it
  // to the caller, which is right for a sold phone, so it is a bearer secret for a notification
  // stream. A URL is what an access log records by default. This server logs nothing
  // (`logger: false`), but the proxy in front of it is configured outside this repository, so a
  // secret in the path would rest on a file nobody here can read. Bodies are not logged by
  // default. The path-carrying shapes were removed rather than kept beside these: no client had
  // shipped against them, and a route that accepts the secret in a URL invites it back.
  app.put('/api/v1/push-tokens', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['token', 'platform'], properties: {
        token: { type: 'string', minLength: 20, maxLength: 400 },
        platform: { type: 'string', enum: ['ios', 'android', 'web'] },
      } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { token, platform } = req.body as { token: string; platform: DevicePlatform };
    await withActor(r.tx, r.actor, (tx) => registerPushToken(tx, token, platform));
    return reply.code(204).send();
  });
  app.post('/api/v1/push-tokens/forget', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['token'], properties: { token: { type: 'string', minLength: 1, maxLength: 400 } } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { token } = req.body as { token: string };
    await withActor(r.tx, r.actor, (tx) => forgetPushToken(tx, token));
    return reply.code(204).send();
  });

  // L1, L2, L3 — saved things, by kind.
  app.get('/api/v1/me/saved/:kind', {
    schema: { params: { type: 'object', required: ['kind'], properties: { kind: KIND } },
      response: { 200: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind } = req.params as { kind: SavedKind };
    return reply.code(200).send({ ids: await withActor(r.tx, r.actor, (tx) => savedIds(tx, kind)) });
  });
  app.put('/api/v1/me/saved/:kind/:id', {
    schema: { params: { type: 'object', required: ['kind', 'id'], properties: { kind: KIND, id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind, id } = req.params as { kind: SavedKind; id: string };
    const out = await withActor(r.tx, r.actor, (tx) => save(tx, kind, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'self') return fail(reply, 409, 'conflict', { reason: 'self' });
    return reply.code(204).send();
  });
  app.delete('/api/v1/me/saved/:kind/:id', {
    schema: { params: { type: 'object', required: ['kind', 'id'], properties: { kind: KIND, id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind, id } = req.params as { kind: SavedKind; id: string };
    await withActor(r.tx, r.actor, (tx) => unsave(tx, kind, id));
    return reply.code(204).send();
  });

  // M1, M2, M3 — whom I blocked.
  app.get('/api/v1/me/blocked', {
    // `via`: the content a block by content was made from (M2b, 0354), the blocker's own; null for a block by account.
    schema: { response: { 200: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, name: { type: 'string' }, at: { type: 'string' },
      via: { type: ['object', 'null'], properties: { kind: { type: 'string' }, title: { type: 'string' } }, required: ['kind', 'title'] },
    }, required: ['id', 'name', 'at', 'via'] } } }, required: ['items'] }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return reply.code(200).send({ items: await withActor(r.tx, r.actor, (tx) => blockedAccounts(tx)) });
  });
  app.put('/api/v1/me/blocked/:userId', {
    schema: { params: { type: 'object', required: ['userId'], properties: { userId: UUID } }, response: { 204: { type: 'null' }, ...BLOCK_REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { userId } = req.params as { userId: string };
    const out = await withActor(r.tx, r.actor, (tx) => block(tx, userId));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'self') return fail(reply, 409, 'conflict', { reason: 'self' });
    // 0528: a hire under way between the two (the customer's block of his contractor, or the hired contractor's block of his customer) is refused, naming the project.
    if (typeof out === 'object') return hireRefusal(reply, out);
    return reply.code(204).send();
  });
  // M2b — block whoever posted a property, a listing, a sponsored advert or a request, from its page, which names nobody
  // (REPORT-BY-CONTENT). Like any block, by the owner's decision of 5 Nov 2026: M2's own row, and the 200 names the
  // account, which M1 then lists by name and M3 lifts. Metered per account as J2 BY ADVERT is (core's BLOCK_BY_CONTENT),
  // taken first; the body is uuids only, so nothing the caller chooses fails after the take. A hidden advert is a 404
  // as no advert is; one's own, 409 `self`.
  app.post('/api/v1/me/blocked/by-content', {
    schema: {
      body: { type: 'object', additionalProperties: false, properties: { ...CONTENT_FIELDS }, oneOf: [...CONTENT_ONE_OF] },
      response: { 200: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, ...BLOCK_REFUSALS, 429: ERROR_ONLY },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, (tx) => blockByContent(tx, contentOf(req.body as Parameters<typeof contentOf>[0])));
    switch (out.outcome) {
      case 'blocked': return reply.code(200).send({ id: out.id });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });
      // 0528: the same refusal as M2's, and the meter taken first stays spent.
      case 'hired': case 'working': return hireRefusal(reply, out);
      case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
    }
  });
  app.delete('/api/v1/me/blocked/:userId', {
    schema: { params: { type: 'object', required: ['userId'], properties: { userId: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { userId } = req.params as { userId: string };
    // 0521 (offrw B7): a lift is metered per pair (four an hour, twelve a day), because every block and every lift tells the other person; a BLOCK never is. A lift of no block is the same state, 204.
    const out = await withActor(r.tx, r.actor, (tx) => unblock(tx, userId));
    if (out === 'rate_limited') return fail(reply, 429, 'unblock_limit');
    return reply.code(204).send();
  });

  // C9 — «تواصل جديد»: the caller opened a call or a WhatsApp to this contractor, from their profile (W-8i, 0344). The
  // plan's C9 (`POST /contractors/:id/contact`, signed-in, blocked-checked, thirty a day; docs/YOUR-STEPS.md) was to hand
  // over the number; since the owner's AQ the number is public, and C9 stays the rate-limited notice and its trail, as
  // the plan kept it. The contractor is in the path and the caller is the actor; nothing else comes from the client, and
  // the copy is the server's. 204 WHETHER OR NOT A NOTICE WAS WRITTEN: written, told already today, a meter spent, a contractor hidden or
  // gone, or nobody's id at all — the answer would tell the caller about a contractor's state, or that a block stands.
  app.post('/api/v1/contractors/:id/contacted', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    await withActor(r.tx, r.actor, (tx) => contractorContacted(tx, id));
    return reply.code(204).send();
  });

  // N1–N4 — دفاتر الأفكار.
  const PHOTO = {
    type: 'object',
    properties: {
      ordinal: { type: 'integer' }, imageUrl: { type: 'string' }, title: { type: 'string' }, note: { type: 'string' }, photoNote: { type: 'string' },
      contractorId: { type: ['string', 'null'] }, contractorName: { type: 'string' }, contractorImageUrl: { type: 'string' }, contractorLocation: { type: 'string' },
      contractorVerified: { type: 'boolean' }, trades: { type: 'array', items: { type: 'string' } },
      portfolioId: { type: ['string', 'null'] }, stillPublished: { type: 'boolean' }, savedAt: { type: 'string' },
    },
    // The contractor's picture and place are returned (0336): N3 stores them, and a client that keeps what N2 or N3
    // answers and sends it back must have them to send. The serializer drops what this list does not name.
    required: ['ordinal', 'imageUrl', 'title', 'note', 'photoNote', 'contractorId', 'contractorName', 'contractorImageUrl', 'contractorLocation',
      'contractorVerified', 'trades', 'portfolioId', 'stillPublished', 'savedAt'],
  } as const;
  const BOOK = { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, updatedAt: { type: 'string' }, photos: { type: 'array', items: PHOTO } }, required: ['id', 'title', 'updatedAt', 'photos'] } as const;
  // N3's 409: a duplicate picture, or a link that is not there, named as it was sent (W-4e). The serializer drops what
  // a schema does not name, so the two links are named here.
  const UNKNOWN_SUBJECT = {
    type: 'object',
    properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, portfolioId: { type: 'string' }, contractorId: { type: 'string' } }, required: ['code'] } },
    required: ['error'],
  } as const;
  // `?image=` asks each book whether it holds that picture (`holds`), for a save sheet that marks
  // the books it is already in; without it, no holds.
  app.get('/api/v1/me/ideabooks', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { image: { type: 'string', pattern: '^https://', minLength: 9, maxLength: 800 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string' }, title: { type: 'string' }, updatedAt: { type: 'string' }, photos: { type: 'integer' }, coverUrl: { type: ['string', 'null'] },
        legacyKey: { type: ['string', 'null'] }, holds: { type: 'boolean' } },
        required: ['id', 'title', 'updatedAt', 'photos', 'coverUrl', 'legacyKey'] } } }, required: ['items'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { image } = req.query as { image?: string };
    return reply.code(200).send({ items: await withActor(r.tx, r.actor, (tx) => myIdeabooks(tx, image)) });
  });
  app.get('/api/v1/me/ideabooks/:id', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 200: BOOK, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => ideabook(tx, id));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });
  app.put('/api/v1/me/ideabooks/:id', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['title', 'items'],
        properties: { title: { type: 'string', minLength: 1, maxLength: 60 }, items: { type: 'array', maxItems: 60, items: { type: 'object', additionalProperties: false, required: ['imageUrl'],
          properties: { imageUrl: { type: 'string', pattern: '^https://', minLength: 9, maxLength: 800 }, title: { type: ['string', 'null'], maxLength: 120 }, note: { type: ['string', 'null'], maxLength: 200 },
            photoNote: { type: ['string', 'null'], maxLength: 2000 }, contractorId: { ...UUID, type: ['string', 'null'] }, contractorName: { type: ['string', 'null'], maxLength: 120 },
            contractorImageUrl: { type: ['string', 'null'], pattern: '^(?:https://|$)', maxLength: 800 }, contractorLocation: { type: ['string', 'null'], maxLength: 60 }, contractorVerified: { type: ['boolean', 'null'] },
            trades: { type: ['array', 'null'], maxItems: 20, items: { type: 'string', maxLength: 80 } }, portfolioId: { ...UUID, type: ['string', 'null'] } } } } } },
      response: { 200: BOOK, ...REFUSALS, 409: UNKNOWN_SUBJECT, 422: ERROR_ONLY },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string }; const { title, items } = req.body as { title: string; items: IdeabookPhotoDraft[] };
    const out = await withActor(r.tx, r.actor, (tx) => putIdeabook(tx, id, title, items));
    switch (out.outcome) {
      case 'saved': return reply.code(200).send(out.book);
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'shelf_full': return fail(reply, 422, 'shelf_full', { reason: 'twenty' });
      case 'duplicate_photo': return fail(reply, 409, 'conflict', { reason: 'duplicate_photo' });
      // The link refused, as it was sent (W-4e): the client drops that one and sends again.
      case 'unknown_subject': return fail(reply, 409, 'conflict', { reason: 'unknown_subject', ...('portfolioId' in out ? { portfolioId: out.portfolioId } : { contractorId: out.contractorId }) });
    }
  });
  app.delete('/api/v1/me/ideabooks/:id', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } }, response: { 204: { type: 'null' }, ...REFUSALS } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    if (!(await withActor(r.tx, r.actor, (tx) => deleteIdeabook(tx, id)))) return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });
}
