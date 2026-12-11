// منصة مقاولون — posting a sponsored announcement (I3), and editing it (I4).
//
// The READ routes live in `server.ts` and are public. These are signed in, through the same
// `guards().signedIn` as `/me`, with the same live-sign-in check in `withActor`.
//
// The body carries only what a publisher chooses. Everything about an announcement's
// STANDING — `status`, `reviewNote`, `expiresAt`, `ownerVisible`, `postedAt`, `priority`, the
// slug — is locked against the application role in the schema (0100), so
// `additionalProperties: false` makes sending one a 400 rather than a value silently dropped
// and a publisher who believes their announcement is approved.
//
// `price` IS NOT IN THIS SCHEMA and that is not an omission: it is a generated column derived
// from `priceText` by the database (0100). A client sends «١٢٥٠ ريال قابل للتفاوض» and the
// board gets 1250.00 without anybody parsing it. Adding `price` here would be a field the
// app role has no grant to write.

import type { HistoryTab } from '../../core/src/queue-history.ts';
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, adQueue, adHistory, createAd, decideAd, editAd, myAd_, myAds, renewAd, setAdActive, withdrawAd,
  type AdDraft,
} from '../../core/src/ad-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { oneGallery, photosSchema } from './photo-schema.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

export function registerAdRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn, elevated } = guards(deps);

  // ONE DEFINITION of what a publisher may say, used by the create and the edit.
  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['title', 'kind'],
    // The gallery, named exactly one way (H4i): `uploadIds`, or the ordered `photos` list.
    ...oneGallery('uploadIds', 'photos'),
    properties: {
      // One to eighty is the table's own rule (0100) — no floor of five here, unlike a
      // listing or a property advertisement.
      title: { type: 'string', minLength: 1, maxLength: 80 },
      details: { type: 'string', maxLength: 1500 },
      kind: { type: 'string', enum: ['offering', 'seeking'] },
      // The number a caller dials, which is NOT the publisher's login number.
      contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      locationUrl: { type: 'string', maxLength: 500 },
      // FREE TEXT, and forty characters is the column's cap. The numeric price is the
      // database's to derive.
      priceText: { type: 'string', maxLength: 40 },
      // Three is `ordinal BETWEEN 1 AND 3` (0100), and a repeat is refused rather than
      // collapsed — by `uniqueItems` here and by `duplicate_trade` in core, which agree.
      tradeIds: {
        type: 'array', maxItems: 3, uniqueItems: true,
        items: { type: 'integer', minimum: 1, maximum: 32767 },
      },
      // Four is `ordinal BETWEEN 1 AND 4` (0100), and an empty list is allowed: this table
      // has no photo floor.
      uploadIds: {
        type: 'array', maxItems: 4, uniqueItems: true,
        items: { type: 'string', pattern: UUID_PATTERN },
      },
      // The same four, as one ordered list that may KEEP a migrated photograph (H4i, 0302).
      photos: photosSchema(4),
    },
  } as const;

  /** Which way the draft named its gallery, so a refusal names the field the client sent. */
  const galleryOf = (body: unknown): string =>
    (body !== null && typeof body === 'object' && 'photos' in body ? 'photos' : 'uploadIds');

  /** The answers a draft can earn, shared by the create and the edit. */
  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string, body: unknown) => {
    const gallery = galleryOf(body);
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'unknown_trade': return fail(reply, 409, 'conflict', { reason: 'unknown_trade', field: 'tradeIds' });
      // 0575 (legal issue 19): a trade the app no longer offers («عامل»).
      case 'trade_retired': return fail(reply, 409, 'conflict', { reason: 'trade_retired', field: 'tradeIds' });
      // THESE THREE ARE UNREACHABLE THROUGH THIS DOOR, and that is recorded rather than
      // pretended. `maxItems`/`uniqueItems` refuse first, with a 400 `validation_failed`
      // whose `issues` already name the field (`/tradeIds must NOT have more than 3 items`),
      // so an HTTP client never sees these 422s. They are the IN-PROCESS contract: AGENTS.md
      // has the website's server code calling core directly with no HTTP hop, and that caller
      // gets the named outcome. Measured by `mokawlon-a0` over the real route stack with
      // positive controls, after core and the schema were found to disagree about what a
      // repeated trade means — they now agree that it is refused. Do not delete these as dead
      // code, and do not widen the schema to reach them: the caps fail closed and are cheap.
      case 'duplicate_trade': return fail(reply, 422, 'duplicate_trade', { field: 'tradeIds' });
      case 'too_many_trades': return fail(reply, 422, 'too_many_trades', { field: 'tradeIds' });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: gallery });
      // Only a `photos` list can earn these two, and the customer's answer to both is the same:
      // close the form and open it again (H4i, 0302). A keep the row no longer holds that way —
      // an edit elsewhere dropped it, or it is another row's — and an uploaded photograph's
      // address sent as a keep, which must travel as its upload.
      case 'photo_gone': return fail(reply, 409, 'conflict', { reason: 'photo_gone', field: 'photos' });
      case 'photo_has_upload': return fail(reply, 409, 'conflict', { reason: 'photo_has_upload', field: 'photos' });
      // One photograph twice — by a capitalised id `uniqueItems` cannot see, in either field.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: gallery });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: gallery });
    }
  };

  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD,
    422: ERROR_WITH_FIELD };

  // I3 — post an announcement. It is born pending.
  app.post('/api/v1/ads', {
    schema: {
      body: DRAFT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'slug', 'status'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, (tx) => createAd(tx, req.body as AdDraft));
    // `pending`, said out loud: a publisher whose announcement does not appear needs to know
    // it is waiting rather than lost.
    if (out.outcome === 'created') {
      return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    }
    // A create cannot answer `unknown` — there is no row to miss.
    return draftRefusal(reply, out.outcome, req.body);
  });

  // I4 — edit. The whole announcement as it now stands, and it goes back for review.
  app.put('/api/v1/ads/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: DRAFT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => editAd(tx, id, req.body as AdDraft));
    if (out.outcome !== 'saved') return draftRefusal(reply, out.outcome, req.body);
    // THE NEW STATUS, said out loud. An edit sends an approved announcement back for review.
    return reply.code(200).send({ id, status: out.status });
  });

  const AD_VIEW = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
      details: { type: 'string' }, kind: { type: 'string' }, priceText: { type: 'string' },
      price: { type: ['number', 'null'] }, status: { type: 'string' },
      reviewNote: { type: 'string' }, isActive: { type: 'boolean' },
      ownerVisible: { type: 'boolean' }, cityId: { type: ['integer', 'null'] },
      tradeIds: { type: 'array', items: { type: 'integer' } },
      // Each photograph beside its upload (H4f-1): the edit form sends each back as its upload,
      // or — `uploadId` null, one the migration carried over as an address — as `{keep: url}` (H4i).
      photos: {
        type: 'array',
        items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] },
      },
      views: { type: 'integer' }, postedAt: { type: 'string' }, expiresAt: { type: ['string', 'null'] },
      // The number on the advert (W-5b): the edit form sends it back, so an edit read without it cleared it. I10's queue
      // spreads this view, so a moderator sees the number they approve for publication, as the app's queue shows it.
      contactPhone: { type: ['string', 'null'] },
      // The publisher's display name (0518; owner, 25 Nov 2026, item 37): the caller's own on I8 and I9, the row's publisher on
      // I10's queue (which names it again below). '' for an account with no name.
      publisherName: { type: 'string' },
    },
    required: ['id', 'slug', 'title', 'kind', 'status', 'isActive', 'tradeIds', 'photos', 'views', 'postedAt', 'contactPhone'],
  } as const;

  // I5 — pause it, or switch it back on. NOT an edit: `is_active` is exempt from the
  // re-review trigger, so an approved announcement keeps its approval.
  //
  // ONE FIELD, where the siblings take two. A listing is sold and a property is closed;
  // `sponsored_ads` has no `deal_status` at all. And there is no licence here to have lapsed.
  // A paused announcement switches back on while its run lasts; over a run that has ended it
  // is refused, 422 `ad_run_ended` (rev11's S-a on SWITCH-RUN): the sweep would switch it off
  // again. Its own code, not the listings' `run_ended`, because its way back is «إعادة النشر»
  // (I12), where theirs is an edit sent for review.
  app.patch('/api/v1/ads/:id/active', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: { type: 'object', additionalProperties: false, required: ['isActive'],
        properties: { isActive: { type: 'boolean' } } },
      response: {
        200: { type: 'object', properties: { isActive: { type: 'boolean' } }, required: ['isActive'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { isActive } = req.body as { isActive: boolean };
    const out = await withActor(r.tx, r.actor, (tx) => setAdActive(tx, id, isActive));
    // Narrowed on `saved`, as H6's and G9's routes are: a refusal added later cannot fall through into the 200.
    if (out.outcome !== 'saved') {
      return out.outcome === 'run_ended' ? fail(reply, 422, 'ad_run_ended') : fail(reply, 404, 'not_found');
    }
    return reply.code(200).send({ isActive: out.isActive });
  });

  // I6 — off the strip. FINAL: the pictures are let go with it (0252).
  app.delete('/api/v1/ads/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawAd(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });

  // I12 — an approved announcement whose run has ended runs again (0349). Back for review with no run held: the new
  // thirty days start at the APPROVAL (owner, 30 Oct 2026), and the moderators are told as an edit tells them (0298).
  // `{}`, or no body at all: the schema names no field, so an absent body reaches the door as `{}` does (measured,
  // ad-write.db.test.ts), and any field is a 400.
  //
  // Not an edit, so it sends nothing: what the announcement says, its trades and its photographs are untouched. A
  // refusal names its reason: `not_renewable` is every state but approved-and-ended — pending (renewed already, or an
  // edit waiting), rejected, still running, or never expiring — so the row moved under the page.
  app.post('/api/v1/ads/:id/renew', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: { type: 'object', additionalProperties: false, properties: {} },
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => renewAd(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'not_renewable') return fail(reply, 409, 'conflict', { reason: 'not_renewable' });
    return reply.code(200).send({ id, status: 'pending' });
  });

  // I8 — the publisher's own announcements, in whatever state each is in. The list's rows only: the one-row read and
  // I10's queue spread AD_VIEW, and neither has a hidden row to mark.
  // TAKEDOWN-RO (0384): a row a report's takedown hid stays in its owner's list, read-only (its detail stays 404).
  const MY_AD_ROW = {
    ...AD_VIEW,
    properties: { ...AD_VIEW.properties, takenDown: { type: 'boolean' } },
    required: [...AD_VIEW.required, 'takenDown'],
  } as const;
  app.get('/api/v1/me/ads', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: { cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: MY_AD_ROW }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit } = req.query as { cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myAds(tx, { cursor, limit })));
    } catch (err) {
      // A cursor this route did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // I9 — one of them, by id. A stranger's answers 404, the same as one that never existed,
  // so this cannot be asked whose an announcement is.
  app.get('/api/v1/me/ads/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: AD_VIEW, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const row = await withActor(r.tx, r.actor, (tx) => myAd_(tx, id));
    if (!row) return fail(reply, 404, 'not_found');
    return reply.code(200).send(row);
  });

  // I10/I11 — the moderator's queue and the decision. `guards().elevated`: signed in, in
  // `moderators`, AND holding a live elevation on THIS session (while the owner's switch is open, 0403: a
  // listed moderator's live session is enough), asked of the database every request rather than read from a claim.
  const QUEUED_AD = {
    type: 'object',
    properties: {
      ...AD_VIEW.properties,
      publisherId: { type: 'string' }, publisherName: { type: 'string' }, publisherImageUrl: { type: ['string', 'null'] },
      updatedAt: { type: 'string' },
      // Goods E2b: what the advert's page publishes once approved (the district, the typed district, the maps link), so the
      // moderator reads them before approving. Listed here, or fast-json-stringify drops them from the reply.
      districtId: { type: ['integer', 'null'] }, districtRaw: { type: 'string' }, locationUrl: { type: 'string' },
    },
    required: [...AD_VIEW.required, 'publisherId', 'updatedAt', 'districtId', 'districtRaw', 'locationUrl'],
  } as const;

  app.get('/api/v1/admin/ads', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: {
          // G5: «قيد المراجعة» (pending, the default) keeps the queue's order, oldest first and unpaged (0327); the
          // history tabs «المنشورة», «المرفوضة» and «الكل» are newest changed first, keyset-paged (queue-history.ts, 0379).
          status: { type: 'string', enum: ['pending', 'published', 'rejected', 'all'] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        } },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: QUEUED_AD }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: 'pending' | HistoryTab; cursor?: string; limit?: number };
    // The pending order is unpaged: a cursor there is one this route never minted. nextCursor null, so one reader
    // serves every tab (phone, 7 Nov).
    if (status === undefined || status === 'pending') {
      if (cursor !== undefined) return fail(reply, 400, 'bad_cursor');
      const items = await withActor(r.tx, r.actor, (tx) => adQueue(tx, { limit }));
      return reply.code(200).send({ items, nextCursor: null });
    }
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => adHistory(tx, status, { cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  app.post('/api/v1/admin/ads/:id/decision', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          // `pending` is deliberately NOT here: it is where an edit puts a row, not a
          // decision a moderator makes.
          status: { type: 'string', enum: ['approved', 'rejected'] },
          note: { type: ['string', 'null'], maxLength: 300 },
          // THIRTY by default (0100), where the marketplace is 90 and the property board 60.
          runDays: { type: 'integer', minimum: 1, maximum: 365 },
          // pwR5-Q3a: the state the moderator SAW when he pressed. An item that moved since (a colleague decided it) is refused 409 `state_changed` and nothing is written or told;
          // absent, the door runs as it always did (the paused site, an older build).
          seenStatus: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
        },
      },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const body = req.body as { status: 'approved' | 'rejected'; note?: string | null; runDays?: number; seenStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) =>
      decideAd(tx, id, body.status, body.note, body.runDays ?? 30, body.seenStatus));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'state_changed') return fail(reply, 409, 'conflict', { reason: 'state_changed' });
    return reply.code(200).send({ status: body.status });
  });
}
