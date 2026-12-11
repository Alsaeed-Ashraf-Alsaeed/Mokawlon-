// منصة مقاولون — posting a project (D3), editing it (D4), and the customer's own (D9/D10).
//
// The READ routes live in `server.ts` and are public. These are signed in.
//
// WHAT THIS SURFACE DOES DIFFERENTLY FROM THE THREE BOARDS, because a reader coming from
// `listing-routes.ts` will expect otherwise:
//
//   * NOBODY EDITS A PROJECT (0511; the owner, 23 Nov 2026). D4 is the door of one thing only: a project a moderator refused
//     or took down on a report is REPLACED by a new pending project, and the old one is deleted, in one transaction
//     (`request_replace`); the answer is the NEW project's `{ id, status: 'pending' }`. Every other project is refused
//     `edit_locked` (409), so a form opened before the project was approved, or an old build, is told why. `status` is not in
//     the app role's UPDATE grant at all, so no handler can move it: the lifecycle is `request_review` (D21) and
//     `request_complete` (D6).
//   * NOT ONCE HIRED (E-a, owner 19 Nov 2026). A project in progress, completed or cancelled is
//     refused `edit_hired` (409) before any write: the hire was made on the project as it stood.
//   * TWO GALLERIES. `siteUploadIds` is what the place looks like now, `inspirationUploadIds`
//     is what the customer wants. Six each, and they are ONE save (0254).
//   * A DUPLICATE CHECK. Posting the same job twice inside a day is refused, because approval
//     fans out to every contractor's inbox (0392).

import type { HistoryTab } from '../../core/src/queue-history.ts';
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, cancelRequest, completeRequest, createRequest, editRequest, myRequestOrTakedownById, myRequests, replacementOf, withdrawRequest,
  type RequestDraft,
} from '../../core/src/request-write.ts';
import { pendingOffersOf } from '../../core/src/application-read.ts';
import {
  fileQuote, myQuote, withdrawQuote, setOfferPrice, setOfferDetails, resplitOffer,
  type QuoteDraft, type OfferPriceDraft, type OfferDetailsDraft, type OfferAmountsDraft,
} from '../../core/src/application-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { oneGallery, photosSchema } from './photo-schema.ts';
import { repeatsAPhoto, type DraftPhoto } from '../../core/src/photo-list.ts';
import { decideRequest, requestQueue, requestHistory, type RequestDecision } from '../../core/src/request-admin.ts';
import { inviteContractor, recordRequestView, setRequestOpen } from '../../core/src/request-write.ts';
import { decideApplication, fileRound, scheduleRound, setVisit, type RoundDraft, type ScheduleDraft, type VisitMove } from '../../core/src/application-write.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { PROPOSED_STAGES_IN, PROPOSED_STAGES_OUT, ROUND_OUT, PRICE_LINES_IN, QUOTE_TERMS_OUT, QUOTE_TERMS_REQUIRED, STAGE_AMOUNTS_IN, LINE_AMOUNTS_IN,
  CHANGES_OUT, SCHEDULE_OUT, SCHEDULE_BODY, OFFER_PRICE_BODY, OFFER_DETAILS_BODY, OFFER_AMOUNTS_BODY } from './quote-schema.ts';

// WHICH GALLERY a photograph refusal is about, read off the body that earned it, so the form can
// turn that gallery red (owner, 15 Nov 2026: «show each error … the field should be red»). The
// site gallery when it is the one over six or repeating itself; else the reference gallery — a
// picture in both is the reference gallery's repeat, the site's having come first. Named the way
// the body named it (its uploads, or its ordered list).
export const galleryField = (body: RequestDraft, outcome: 'too_many_photos' | 'duplicate_photo'): string => {
  // Not `photoList`, which throws on a gallery named neither way: this runs on a refusal, and must
  // answer it rather than turn it into a 500.
  const list = (uploadIds?: string[], photos?: DraftPhoto[]): DraftPhoto[] =>
    photos ?? (uploadIds ?? []).map((uploadId) => ({ uploadId }));
  const site = list(body.siteUploadIds, body.sitePhotos);
  const inspiration = list(body.inspirationUploadIds, body.inspirationPhotos);
  const siteKey = body.sitePhotos !== undefined ? 'sitePhotos' : 'siteUploadIds';
  const inspirationKey = body.inspirationPhotos !== undefined ? 'inspirationPhotos' : 'inspirationUploadIds';
  const inspirationAtFault = outcome === 'too_many_photos'
    ? site.length <= 6 && inspiration.length > 6
    : !repeatsAPhoto(site) && repeatsAPhoto([...site, ...inspiration]);
  return inspirationAtFault ? inspirationKey : siteKey;
};

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' },
        // D10 only: a project its customer replaced answers 404 with the id of its replacement (0511).
        replacedBy: { type: 'string' },
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

export function registerRequestRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { ready, signedIn, elevated, signedInOrGuest } = guards(deps);

  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['details'],
    // Each gallery named exactly one way (H4i): its uploads, or its ordered list.
    allOf: [oneGallery('siteUploadIds', 'sitePhotos'), oneGallery('inspirationUploadIds', 'inspirationPhotos')],
    properties: {
      // Four thousand is the column's cap. There is no floor in the schema, but a project
      // nobody can act on helps nobody, so twenty characters is asked for here. The app's form
      // asks the same twenty, counted the same way (code points), since 15 Nov 2026: before
      // that it asked three words, and «دهان شقة كاملة» passed it to be refused here as
      // «أحد الحقول غير صحيح». Its test reads these two numbers out of this line.
      details: { type: 'string', minLength: 20, maxLength: 4000 },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      lat: { type: ['number', 'null'], minimum: 15, maximum: 33 },
      lng: { type: ['number', 'null'], minimum: 34, maximum: 56 },
      locationUrl: { type: 'string', maxLength: 500 },
      projectTypeKey: { type: ['string', 'null'], maxLength: 60 },
      contractScope: { type: ['string', 'null'], maxLength: 60 },
      // ZERO MEANS "NOT SAID" on this table, which is why the floor is 0 and not exclusive:
      // `requests_check1` only compares the two when both are above zero.
      budgetMin: { type: 'number', minimum: 0, maximum: 100000000 },
      budgetMax: { type: 'number', minimum: 0, maximum: 100000000 },
      isUrgent: { type: 'boolean' },
      specs: { type: 'object', maxProperties: 50 },
      tradeIds: {
        type: 'array', maxItems: 5, uniqueItems: true,
        items: { type: 'integer', minimum: 1, maximum: 32767 },
      },
      siteUploadIds: {
        type: 'array', maxItems: 6, uniqueItems: true,
        items: { type: 'string', pattern: UUID_PATTERN },
      },
      inspirationUploadIds: {
        type: 'array', maxItems: 6, uniqueItems: true,
        items: { type: 'string', pattern: UUID_PATTERN },
      },
      // The same six each, as ordered lists that may KEEP a migrated photograph of their own kind
      // (H4i, 0302). The names are the read side's; the entries are not (`photo-schema.ts`).
      sitePhotos: photosSchema(6),
      inspirationPhotos: photosSchema(6),
    },
  } as const;

  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string, body: RequestDraft) => {
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      // D3 only: a contractor's account posts no request (NOT-A-CUSTOMER, owner 6 Nov; 0369).
      case 'not_a_customer': return fail(reply, 409, 'conflict', { reason: 'not_a_customer' });
      // D4 only (E-a, owner 19 Nov 2026): a project in progress, completed or cancelled is not edited. No field: nothing in
      // the form is wrong, the project has moved on (a form opened before the hire and sent after it).
      case 'edit_hired': return fail(reply, 409, 'conflict', { reason: 'edit_hired' });
      // D4 only (0511): nobody edits a project but one a moderator refused or took down, which is replaced. A form opened
      // before the project was approved, or sent after it, or an old build: the project has not changed, the rule has.
      case 'edit_locked': return fail(reply, 409, 'conflict', { reason: 'edit_locked' });
      // D4 only (0511): four replacements an hour and twelve a day, a 429 by its own name (as `toggle_limit`).
      case 'replace_limit': return fail(reply, 429, 'replace_limit');
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'unknown_trade': return fail(reply, 409, 'conflict', { reason: 'unknown_trade', field: 'tradeIds' });
      case 'unknown_project_type': return fail(reply, 409, 'conflict', { reason: 'unknown_project_type', field: 'projectTypeKey' });
      // 0575 (legal issue 19): a type, or a trade, the app no longer offers. Named apart from «unknown»: it is known, and gone.
      case 'project_type_retired': return fail(reply, 409, 'conflict', { reason: 'project_type_retired', field: 'projectTypeKey' });
      case 'trade_retired': return fail(reply, 409, 'conflict', { reason: 'trade_retired', field: 'tradeIds' });
      case 'unknown_scope': return fail(reply, 409, 'conflict', { reason: 'unknown_scope', field: 'contractScope' });
      // THE ONE REFUSAL NO OTHER BOARD HAS. 409 rather than 422: nothing about the project is
      // malformed — it conflicts with one the customer already posted. The field is the
      // description: the similarity is measured on it, and changing it is the way past.
      case 'duplicate_request': return fail(reply, 409, 'duplicate_request', { field: 'details' });
      case 'budget_backwards': return fail(reply, 422, 'budget_backwards', { field: 'budgetMax' });
      // Reachable in process; over HTTP the schema's caps refuse first with a 400 whose
      // `issues` name the field. Same in-process contract as `ad-routes.ts`.
      case 'too_many_trades': return fail(reply, 422, 'too_many_trades', { field: 'tradeIds' });
      case 'duplicate_trade': return fail(reply, 422, 'duplicate_trade', { field: 'tradeIds' });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: galleryField(body, 'too_many_photos') });
      // A picture in BOTH galleries, or twice in one — reachable over HTTP, because
      // `uniqueItems` guards each list separately and cannot see across them.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: galleryField(body, 'duplicate_photo') });
      // Only a `sitePhotos`/`inspirationPhotos` list can earn these two, and the answer to both is
      // «close the form and open it again» (H4i, 0302). NO FIELD: the door does not say which
      // gallery, and naming one would be a guess.
      case 'photo_gone': return fail(reply, 409, 'conflict', { reason: 'photo_gone' });
      case 'photo_has_upload': return fail(reply, 409, 'conflict', { reason: 'photo_has_upload' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: 'siteUploadIds' });
    }
  };

  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD,
    422: ERROR_WITH_FIELD };

  const MY_REQUEST = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, details: { type: 'string' },
      status: { type: 'string' }, reviewNote: { type: 'string' },
      cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
      projectTypeKey: { type: ['string', 'null'] }, contractScope: { type: ['string', 'null'] },
      budgetMin: { type: 'number' }, budgetMax: { type: 'number' },
      isUrgent: { type: 'boolean' }, applicationsCount: { type: 'integer' }, views: { type: 'integer' },
      // 0513 (case 1.4): the offers still waiting for the customer's decision; `applicationsCount` counts every quote ever filed.
      pendingOffersCount: { type: 'integer' },
      tradeIds: { type: 'array', items: { type: 'integer' } },
      // Each photograph beside its upload (H4g-1): the edit form sends each back as its upload,
      // or — `uploadId` null, one the migration carried over as an address — as `{keep: url}` (H4i). The moderator's queue
      // keeps bare addresses — it never edits.
      sitePhotos: { type: 'array', items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] } },
      inspirationPhotos: { type: 'array', items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] } },
      // The rest of what D4 takes (H4g-1b) — the edit replaces the row, so the form needs all of it.
      locationUrl: { type: 'string' }, lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] },
      specs: { type: 'object', additionalProperties: true },
      postedAt: { type: 'string' }, publishedAt: { type: ['string', 'null'] },
      completedAt: { type: ['string', 'null'] },
      // «إلغاء المشروع» (0390): when the customer cancelled this hired project; its status is then `closed`.
      cancelledAt: { type: ['string', 'null'] },
      // 0532 (MOD-CANCEL): a MODERATOR'S takedown cancelled this project (closed, with `cancelledAt`, and hidden): the cards say «ملغي», not «أُخفي بعد مراجعة بلاغ».
      // Named here, once, for D9 and D10 (both spread this), or the response schema strips it.
      cancelledByModerator: { type: 'boolean' },
      // 0532: «عدّل وأعد الإرسال» is open to this project (`request_replace_refusal` is NULL): asked of a hidden or refused row only, false for every other. The app asks it only for a cancelled row.
      replaceable: { type: 'boolean' },
      // W8-3: the customer's first name as the boards and D2 show it (0318's stored column), so the customer's own page heads its poster row with it, not the trades.
      posterFirstName: { type: 'string' },
    },
    required: ['id', 'slug', 'details', 'status', 'tradeIds', 'sitePhotos',
               'inspirationPhotos', 'applicationsCount', 'views', 'postedAt', 'locationUrl', 'lat', 'lng', 'specs',
               'cancelledAt', 'cancelledByModerator', 'replaceable', 'posterFirstName'],
  } as const;

  // D3 — post a project. It is born pending and a moderator opens it.
  app.post('/api/v1/requests', {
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
    const out = await withActor(r.tx, r.actor, (tx) => createRequest(tx, req.body as RequestDraft));
    if (out.outcome === 'created') {
      return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    }
    return draftRefusal(reply, out.outcome, req.body as RequestDraft);
  });

  // D4 — «عدّل وأعد الإرسال» (0511). A project a moderator REFUSED (`rejected`, a first-review refusal or a takedown of an open
  // one) or TOOK DOWN on a report is replaced: a new `pending` project is made from this body, sent to the moderators as new, and
  // the old one is deleted, in one transaction. The answer is the NEW project's `{ id, status }` — `pending`, or what it has become
  // when this is a repeat of an earlier call (a double tap, a retry after a timeout: the same new id again). Clients navigate by the
  // answered id; an old build keeps its old id, re-reads its list, and finds the new row there.
  //   409 {reason: 'edit_locked'}  any other project: open, closed by hand, waiting for its first review. Nothing is written.
  //   409 {reason: 'edit_hired'}   in progress, completed, or cancelled after a hire (E-a, 19 Nov 2026), asked first. A project a MODERATOR's takedown cancelled
  //                                is replaceable unless its hire was cancelled with it (0532: `request_replace_refusal`, the one answer D9/D10's `replaceable` gives too).
  //   404                          not yours, not there, or deleted by its owner: one answer.
  //   429 {code: 'replace_limit'}  four replacements an hour, twelve a day.
  app.patch('/api/v1/requests/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: DRAFT_BODY,
      response: {
        200: { type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => editRequest(tx, id, req.body as RequestDraft));
    if (out.outcome !== 'replaced') return draftRefusal(reply, out.outcome, req.body as RequestDraft);
    return reply.code(200).send({ id: out.id, status: out.status });
  });

  // D9 — the customer's own projects, including the ones no board shows. The list's rows only: D10's one-row read
  // spreads nothing and has no hidden row to mark.
  // TAKEDOWN-RO (0384): a row a report's takedown hid stays in its owner's list, read-only (its detail stays 404).
  const MY_REQUEST_ROW = {
    ...MY_REQUEST,
    properties: { ...MY_REQUEST.properties, takenDown: { type: 'boolean' } },
    required: [...MY_REQUEST.required, 'takenDown'],
  } as const;
  app.get('/api/v1/me/requests', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: {
          status: { type: 'string',
            enum: ['pending', 'open', 'inProgress', 'completed', 'closed', 'rejected'] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        } },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: MY_REQUEST_ROW }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: string; cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, async (tx) => {
        const page = await myRequests(tx, { status, cursor, limit });
        // 0513 (case 1.4): the offers still waiting for the customer's decision, one grouped query for the page. Only an OPEN project has any waiting: a closed one and one a
        // takedown hid read 0, decided HERE from the status the page already holds, so the count's statement stays a lookup of the page's own ids (core's pendingOffersOf says why).
        const waiting = await pendingOffersOf(tx, page.items.filter((x) => !x.takenDown && x.status === 'open').map((x) => x.id));
        return { ...page, items: page.items.map((x) => ({ ...x, pendingOffersCount: waiting.get(x.id) ?? 0 })) };
      }));
    } catch (err) {
      // A cursor this route did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // D10 — one of them, by id, with the chat its close is asked in (A-a; the owner, 19 Nov 2026): core's `hireChatId`, null when
  // there is none. Named here or the serializer drops it; the list (D9) does not carry it.
  const MY_REQUEST_ONE = {
    ...MY_REQUEST,
    // `takenDown` (0511): a project a report's takedown hid is read by its owner, to be replaced; false for every other one.
    properties: { ...MY_REQUEST.properties, hireChatId: { type: ['string', 'null'] }, takenDown: { type: 'boolean' } },
    required: [...MY_REQUEST.required, 'hireChatId', 'takenDown'],
  } as const;
  app.get('/api/v1/me/requests/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: MY_REQUEST_ONE, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    // One transaction: the read, and on a miss the one more key read that says where a REPLACED project went (0511).
    const read = await withActor(r.tx, r.actor, async (tx) => {
      const found = await myRequestOrTakedownById(tx, id);
      // Only an open, visible project has offers waiting (D9 says the same, with the same filter).
      const row = found && { ...found, pendingOffersCount: found.takenDown || found.status !== 'open' ? 0 : (await pendingOffersOf(tx, [found.id])).get(found.id) ?? 0 };
      return row ? { row, replacedBy: null } : { row: null, replacedBy: await replacementOf(tx, id) };
    });
    if (read.row) return reply.code(200).send(read.row);
    // A project its customer REPLACED answers 404 like any deleted one, and says where it went — to its customer alone:
    // `error.replacedBy`, the id of the live replacement. A client that does not know the field reads a plain 404, as before.
    return read.replacedBy ? fail(reply, 404, 'not_found', { replacedBy: read.replacedBy }) : fail(reply, 404, 'not_found');
  });

  // D6 — «تم إنجاز المشروع». The customer says the work is done.
  //
  // THREE REFUSALS, EACH ITS OWN ANSWER: a customer told only "conflict" would retry the same
  // button. While the contractor can answer, nothing finishes here alone (0491): `close_by_both`,
  // the close request being the door. The payment plan's two (`plan_unpaid`, `plan_unaccepted`)
  // went with the plan (0544; the owner, 27 Nov 2026). The switch is EXHAUSTIVE, with no default
  // that answers for an outcome: a new outcome is a type error here, not a wrong reason.
  app.post('/api/v1/requests/:id/complete', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: {
        type: 'object', additionalProperties: false,
        // What the job is called on the contractor's public record. 200 is the column's cap;
        // omitted, the door takes the project's first trade, else «مشروع» (0306).
        properties: { title: { type: ['string', 'null'], maxLength: 200 } },
      },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { title } = (req.body ?? {}) as { title?: string | null };
    const out = await withActor(r.tx, r.actor, (tx) => completeRequest(tx, id, title));
    switch (out.outcome) {
      case 'completed': return reply.code(200).send({ status: 'completed' });
      // "not yours" and "no such project" are ONE answer (0256), so this cannot be walked to
      // learn which ids are real.
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_in_progress': return fail(reply, 409, 'conflict', { reason: 'not_in_progress' });
      case 'close_by_both': return fail(reply, 409, 'conflict', { reason: 'close_by_both' });
      default: {
        const never: never = out;
        throw new Error(`no answer for ${JSON.stringify(never)}`);
      }
    }
  });

  // «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16) — the CUSTOMER ends their hired project, whatever state its work
  // is in: every live hire is cancelled, so both sides rate (0389), the project closes for good, and each hired contractor
  // is told by the door. The contractor has no such route. "Not yours" and "not there" are one 404; anything but a
  // project in progress — a second cancel among them — is `not_cancellable`.
  app.post('/api/v1/requests/:id/cancel', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => cancelRequest(tx, id));
    switch (out.outcome) {
      case 'cancelled': return reply.code(200).send({ status: 'closed' });
      case 'unknown': return fail(reply, 404, 'not_found');
      default: return fail(reply, 409, 'conflict', { reason: 'not_cancellable' });
    }
  });

  // D7 — off the board. SOFT: applications, rounds and an engagement hang off this row. A hired project is cancelled
  // first (0390; owner, 9 Nov, item 16): `request_hired`, and nothing is written or told.
  app.delete('/api/v1/requests/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawRequest(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'hired') return fail(reply, 409, 'conflict', { reason: 'request_hired' });
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------------------------------
  // D12/D13/D14 — the CONTRACTOR's side. Everything above is the customer's.
  //
  // One route to SEND the offer, once (0515; the owner, 23 Nov 2026: «the offer should be done once»). A second
  // send of a pending offer is a 409 `quote_sent_once`: the offer card's own doors change it after, so nothing here
  // re-files. A 200 is therefore always a first send, `isNew: true`; the field stays in the answer for the builds
  // that read it, and says «تم إرسال عرضك». (Before 0515 this route filed OR re-filed, and `isNew` told them apart.)
  // ---------------------------------------------------------------------------------------
  const MY_QUOTE = {
    type: 'object',
    properties: {
      id: { type: 'string' }, requestId: { type: 'string' }, message: { type: 'string' },
      price: { type: 'number' }, durationDays: { type: 'integer' },
      validDays: { type: 'integer' }, materials: { type: 'string' },
      vat: { type: 'string' }, vatRate: { type: 'number' },
      costLabour: { type: 'number' }, costMaterials: { type: 'number' },
      costEquipment: { type: 'number' }, costOther: { type: 'number' },
      status: { type: 'string' }, negotiation: { type: 'string' },
      visitAt: { type: ['string', 'null'] }, visitStatus: { type: 'string' },
      // H5-1d: whether the caller proposed the visit, and the negotiation in order — what the
      // contractor's own quote needs to answer a round or a visit without a second request.
      visitProposedByMe: { type: 'boolean' }, thread: { type: 'array', items: ROUND_OUT },
      // 0513: what the contractor did to the offer outside the talk (the path merges it with `thread` by `at`).
      changes: CHANGES_OUT,
      // 0514: the schedule talk («موعد جديد»), in order, both sides' moves. No ids, no names.
      schedule: SCHEDULE_OUT,
      filedAt: { type: 'string' }, decidedAt: { type: ['string', 'null'] },
      // Turned out by the customer's hire of another quote (0479): «لم يتم اختيار عرضك», not refused on its own.
      lostToHire: { type: 'boolean' },
      // Ended by the customer's BLOCK (0525): `rejected` too and closed for good, «ملغي», not «مرفوض».
      closedByBlock: { type: 'boolean' },
      // Ended by a MODERATOR'S CANCEL of the project (0532): `rejected` (a waiting offer) or `approved` (the hire) and closed for good, «ملغي».
      cancelledByModerator: { type: 'boolean' },
      proposedStages: PROPOSED_STAGES_OUT,
      // 0501: how it is priced, the period, the contractor's own lines, the price as sent, the warranty.
      ...QUOTE_TERMS_OUT,
    },
    required: ['id', 'requestId', 'message', 'price', 'status', 'negotiation',
               'visitStatus', 'visitProposedByMe', 'thread', 'changes', 'schedule', 'filedAt', 'lostToHire', 'closedByBlock', 'cancelledByModerator', 'proposedStages',
               ...QUOTE_TERMS_REQUIRED],
  } as const;

  // `field` is the door's own name for the list a refusal is about, where the same reason is about different ones (a milestone name's
  // door says `stageTitles`, a re-split says `stageAmounts`): the default is D13's and D15's.
  const quoteRefusal = (reply: Parameters<typeof fail>[0], outcome: string, field?: string) => {
    switch (outcome) {
      // A project that is not there, is withdrawn, or has no quote of the caller's: ONE
      // answer, so this cannot be walked to learn which projects exist.
      case 'unknown': case 'unknown_request': return fail(reply, 404, 'not_found');
      case 'not_open': return fail(reply, 409, 'conflict', { reason: 'not_open' });
      case 'own_project': return fail(reply, 409, 'conflict', { reason: 'own_project' });
      // A quote is a contractor's (rev, H5-0a F2): 409 with the reason, as every other door that
      // asks for a contractor profile answers (me-routes).
      case 'not_a_contractor': return fail(reply, 409, 'conflict', { reason: 'not_a_contractor' });
      // The customer has hired on these terms and an engagement exists. Changing the price
      // now would rewrite what was agreed.
      case 'already_approved': return fail(reply, 409, 'conflict', { reason: 'already_approved' });
      // The customer picked another quote on this project (0485): this one is closed for good, whatever the project's state.
      case 'not_picked': return fail(reply, 409, 'conflict', { reason: 'not_picked' });
      // The customer refused this quote, or its contractor withdrew it (0510; the owner, 23 Nov 2026): closed for good, and no
      // other quote is sent on the project, whatever its state.
      case 'quote_refused': return fail(reply, 409, 'conflict', { reason: 'quote_refused' });
      case 'quote_withdrawn': return fail(reply, 409, 'conflict', { reason: 'quote_withdrawn' });
      // 0525 (the block batch): the customer's block ended this quote, closed for good (the owner, 28 Nov 2026: a lift restores nothing): to its CONTRACTOR, at D13, D14, D15, D17 and the offer card's doors.
      case 'quote_blocked': return fail(reply, 409, 'conflict', { reason: 'quote_blocked' });
      // 0526 (the block batch, rule 1): a block between the pair takes no NEW offer: the customer blocked the contractor (`apply_blocked`, S5) or the contractor blocked the customer (`apply_i_blocked`, S6). Facts of the PAIR: the
      // unblock lifts them (the app does not remember them: `kRefusalsFromOutsideTheOffer`), where `quote_blocked` stays.
      case 'apply_blocked': return fail(reply, 409, 'conflict', { reason: 'apply_blocked' });
      case 'apply_i_blocked': return fail(reply, 409, 'conflict', { reason: 'apply_i_blocked' });
      // 0515 (offrw B3; the owner, 23 Nov 2026: «the offer should be done once»): a PENDING quote is sent already. D13 sends once; the offer card's doors change it after.
      case 'already_sent': return fail(reply, 409, 'conflict', { reason: 'quote_sent_once' });
      // The price the two agreed in the talk stands (0489): an edit that moves it is refused, and so are milestones that no
      // longer add up to it.
      case 'already_agreed': return fail(reply, 409, 'conflict', { reason: 'already_agreed' });
      case 'stages_mismatch': return fail(reply, 409, 'conflict', { reason: 'stages_mismatch', field: field ?? 'proposedStages' });
      // The milestones (H5-1a, 0303). One key twice is reachable over HTTP — `uniqueItems` compares
      // whole objects; more than twelve is not (`maxItems` refuses first), and is the in-process
      // contract for the website's server code, which calls core with no route in front of it.
      case 'duplicate_stage': return fail(reply, 422, 'duplicate_stage', { field: 'proposedStages' });
      case 'too_many_stages': return fail(reply, 422, 'too_many_stages', { field: 'proposedStages' });
      // 0501 (the owner, 20 Nov 2026: the offer sheet). A price round waits for an answer, so the talk holds the price, the
      // lines' amounts and the milestones' amounts: a state of the quote, a conflict by its reason.
      case 'round_open': return fail(reply, 409, 'conflict', { reason: 'round_open', field: 'price' });
      // The rest are the save's own terms, each a 422 by its name with the field it is about, as the milestones' are.
      // More than twenty lines is the in-process contract (`maxItems` refuses first over HTTP), as twelve milestones is.
      case 'too_many_lines': case 'line_amount': case 'lines_required': case 'lines_mismatch':
        return fail(reply, 422, outcome, { field: outcome === 'lines_mismatch' ? field ?? 'priceLines' : 'priceLines' });
      case 'line_unnamed': return fail(reply, 422, outcome, { field: field ?? 'priceLines' });
      case 'total_required': return fail(reply, 422, outcome, { field: 'price' });
      case 'period_incomplete': case 'period_backwards': case 'period_too_long': case 'start_in_past': case 'start_too_far':
        return fail(reply, 422, outcome, { field: 'startsOn' });
      case 'warranty_too_long': return fail(reply, 422, outcome, { field: 'warranty' });
      case 'stages_undated': case 'period_required': case 'stage_unpriced': case 'stage_outside_period': case 'stage_same_end':
        return fail(reply, 422, outcome, { field: 'proposedStages' });
      // The withdrawal budget (0307): every withdrawal tells the customer, so withdraw and re-file
      // are bounded — a 429 by its own name, like D5's `toggle_limit`.
      case 'too_many_withdrawals': return fail(reply, 429, 'withdraw_limit');
      // 0513 (offrw B4a, the owner, 23 Nov 2026): the offer card's three doors — «حدد السعر», «تحديث التفاصيل», the one re-split of an agreed
      // offer. A block between the pair (the contractor's own offer: «blocked», the plain sentence the hire's refusal says too).
      case 'blocked': return fail(reply, 409, 'conflict', { reason: 'blocked' });
      // «حدد السعر»: the offer has what the door sets (once; the price talk's «سعر جديد» changes a price). A price of nothing is its own 422 (the
      // round's `price_required` says «تقترحه»: a price proposed, not one set).
      case 'already_priced': return fail(reply, 409, 'conflict', { reason: 'already_priced' });
      case 'set_price_required': return fail(reply, 422, 'set_price_required', { field: 'price' });
      // «تحديث التفاصيل»: a save that changes nothing, the twenty rows it takes, the four an hour (a 429, like the withdrawal's), and the
      // message's own two bounds (ten and five hundred code points), a milestone with no name.
      case 'nothing_changed': return fail(reply, 409, 'conflict', { reason: 'nothing_changed' });
      case 'details_full': return fail(reply, 409, 'conflict', { reason: 'details_full' });
      case 'details_limit': return fail(reply, 429, 'details_limit');
      case 'message_short': return fail(reply, 422, 'message_short', { field: 'message' });
      case 'message_long': return fail(reply, 422, 'message_long', { field: 'message' });
      case 'stage_unnamed': return fail(reply, 422, 'stage_unnamed', { field: field ?? 'stageTitles' });
      // The lists the names or the amounts were written for are no longer the offer's (D15's two reasons, here from the offer card's doors).
      case 'stages_changed': return fail(reply, 409, 'conflict', { reason: 'stages_changed', field: field ?? 'stageAmounts' });
      case 'lines_changed': return fail(reply, 409, 'conflict', { reason: 'lines_changed', field: field ?? 'lineAmounts' });
      // The re-split of an agreed offer: the price is not agreed, the amounts already add up, it was done once.
      case 'not_agreed': return fail(reply, 409, 'conflict', { reason: 'not_agreed' });
      case 'nothing_to_resplit': return fail(reply, 409, 'conflict', { reason: 'nothing_to_resplit' });
      case 'already_resplit': return fail(reply, 409, 'conflict', { reason: 'already_resplit' });
      // 0514 (offrw B4b; the owner, 23 Nov 2026): «موعد جديد», the schedule talk of an offer. The state and the talk are 409s by their reasons (a page re-reads on each);
      // the fields are 422s by their names. `schedule_limit` is a 429, like the other meters here. A contractor is refused for a suspended account only on the customer's moves.
      case 'contractor_away': return fail(reply, 409, 'conflict', { reason: 'contractor_away' });
      case 'schedule_ended': case 'schedule_needs_terms': case 'schedule_moved': case 'schedule_agreed': case 'schedule_not_your_turn':
      case 'schedule_rounds_full': case 'schedule_nothing_waiting': case 'schedule_unchanged':
        return fail(reply, 409, 'conflict', { reason: outcome });
      case 'schedule_note_required': return fail(reply, 422, 'schedule_note_required', { field: 'note' });
      case 'note_too_long': return fail(reply, 422, 'note_too_long', { field: 'note' });
      case 'period_too_short': return fail(reply, 422, 'period_too_short', { field: 'endsOn' });
      case 'schedule_limit': return fail(reply, 429, 'schedule_limit');
      // The call's own shape: the schema refuses it first over HTTP; the website's server code has no schema in front.
      // 0515: the same answer for the offer card's own lists (`details_shape`: a name past its bound, a place that is no whole number from 1 to 20, a key that is no string),
      // which each route's schema refuses first; the issue names the door's list when it is given one.
      case 'shape': return fail(reply, 400, 'validation_failed', { issues: [field ?? 'stageDates is not a list of {stageKey, endsOn}'] });
      default: return fail(reply, 409, 'conflict', { reason: 'not_undecided' });
    }
  };

  // D12 — the caller's own quote on one project.
  app.get('/api/v1/requests/:id/applications/me', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: MY_QUOTE, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const row = await withActor(r.tx, r.actor, (tx) => myQuote(tx, id));
    if (!row) return fail(reply, 404, 'not_found');
    return reply.code(200).send(row);
  });

  // D13 — file it, or re-file the one already there.
  app.put('/api/v1/requests/:id/applications/me', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: {
        type: 'object', additionalProperties: false,
        properties: {
          // 0512 (the lead's ruling, 23 Nov 2026): ONE limit for the offer's message at every door, 500 code points (ajv counts code
          // points, not UTF-16 units: the app's field and the site's already stop at 500). It was 1000. The COLUMN keeps 0040's 1000: a
          // loaded or older offer may hold up to that, and a CHECK of 500 would refuse every UPDATE of such a row, a hire's among them.
          message: { type: 'string', maxLength: 500 },
          price: { type: 'number', minimum: 0, maximum: 100000000 },
          durationDays: { type: 'integer', minimum: 0, maximum: 3650 },
          // 3650, as the column (0040), Firebase's rule and both forms allow — 365 here refused a
          // migrated quote's validity on its first re-file (H5-1b-3).
          validDays: { type: 'integer', minimum: 0, maximum: 3650 },
          // ENUMS, not free text, and the values are `quote_materials` and `quote_vat`.
          // Declared here so a wrong one is a 400 naming the field rather than a 22P02 the
          // API maps to nothing, which is a 500.
          materials: { type: 'string', enum: ['unspecified', 'included', 'excluded'] },
          vat: { type: 'string', enum: ['unspecified', 'included', 'excluded'] },
          // NOT NULL DEFAULT 0 in the schema, so `null` is not a value a client may send —
          // omitting the field is how you say nothing, and it lands on the column's default.
          vatRate: { type: 'number', minimum: 0, maximum: 99.99 },
          costLabour: { type: 'number', minimum: 0, maximum: 100000000 },
          costMaterials: { type: 'number', minimum: 0, maximum: 100000000 },
          costEquipment: { type: 'number', minimum: 0, maximum: 100000000 },
          costOther: { type: 'number', minimum: 0, maximum: 100000000 },
          // The staged bid, as it now stands (H5-1a) — replaced whole; absent is a lump-sum bid.
          proposedStages: PROPOSED_STAGES_IN,
          // 0501 (the owner, 20 Nov 2026: the offer sheet; 21 Nov: the warranty). EACH, LEFT OUT, KEEPS WHAT IS STORED, so
          // the old shape, which sends none of them, re-files without wiping them. The period is two calendar days, both
          // or neither (null clears both); the lines are replaced whole ([] clears them).
          priceMode: { type: 'string', enum: ['total', 'parts'] },
          startsOn: { type: ['string', 'null'], format: 'date' },
          endsOn: { type: ['string', 'null'], format: 'date' },
          priceLines: PRICE_LINES_IN,
          warranty: { type: 'string', maxLength: 120 },
        },
      },
      response: {
        200: { type: 'object',
          properties: { id: { type: 'string' }, isNew: { type: 'boolean' },
                        status: { type: 'string' } },
          required: ['id', 'isNew', 'status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor,
      (tx) => fileQuote(tx, id, (req.body ?? {}) as QuoteDraft));
    if (out.outcome !== 'filed') return quoteRefusal(reply, out.outcome);
    // A RE-FILE KEEPS THE VISIT AND THE NEGOTIATION. They belong to both parties, and a
    // contractor correcting a price must not cancel a visit the customer agreed to — so they
    // are absent from the body above rather than scrubbed out of it.
    return reply.code(200).send({ id: out.id, isNew: out.isNew, status: out.status });
  });

  // D14 — take it back. Only an undecided quote can be withdrawn; the customer is told, and a
  // quote withdrawn more than four times in an hour (twelve in a day) is a 429 (0307).
  app.delete('/api/v1/requests/:id/applications/me', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawQuote(tx, id));
    if (out.outcome !== 'withdrawn') return quoteRefusal(reply, out.outcome);
    return reply.code(204).send();
  });

  // «حدد السعر» (0513, offrw B4a; the owner, 23 Nov 2026: the offer is sent once and its edit is in the offer card only): the contractor's OWN
  // offer on the project, sent with its price or its period blank (a price after a site visit), takes what it is missing, ALL of it in one call, once.
  // A value it has is never changed here (`already_priced`): the price talk's «سعر جديد» changes a price. Not a round. The customer is told.
  // The quote is the caller's own (`/applications/me`), so a customer or a stranger has none: 404. 200 `{ id, changes }`: the offer's id and every
  // step it now has, so the page draws the new one without a second read.
  const OFFER_EDIT_OK = { type: 'object', properties: { id: { type: 'string' }, changes: CHANGES_OUT }, required: ['id', 'changes'] } as const;
  app.post('/api/v1/requests/:id/applications/me/price', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: OFFER_PRICE_BODY,
      response: { 200: OFFER_EDIT_OK, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => setOfferPrice(tx, id, (req.body ?? {}) as OfferPriceDraft));
    // Where the price stands the milestones sent are the offer's own with their dates (the review's HIGH-2): a different list is `stages_changed`, about THIS body's `proposedStages`.
    if (out.outcome !== 'set') return quoteRefusal(reply, out.outcome,
      out.outcome === 'stages_changed' ? 'proposedStages'
        : out.outcome === 'shape' ? 'proposedStages is not a list of at most twelve milestones, a stageKey each' : undefined);
    return reply.code(200).send({ id: out.id, changes: out.changes });
  });

  // «تحديث التفاصيل»: the offer's message, warranty, and the milestones' and the parts' names. Never an amount, a date or a price (none is a field: the
  // body is closed). Each field is checked only when sent. A save that changes nothing, a twenty-first row, a fifth save in an hour: refused by name.
  // THE MESSAGE'S LIMIT IS D13's TODAY (500 code points; the door's `message_long` is the same number, counted trimmed): the plan's message_long work is B2+B5's, and
  // this route keeps D13's number until that batch decides it (the review's NIT-9). The limit is pinned by offer-edit-b4.db.test.ts («the limit L», case 2.8), not changed.
  // A save merges into the latest step under the door's rules (0513) and EVERY save tells the customer. 200 `{ id, changes }`.
  app.patch('/api/v1/requests/:id/applications/me/details', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: OFFER_DETAILS_BODY,
      response: { 200: OFFER_EDIT_OK, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => setOfferDetails(tx, id, (req.body ?? {}) as OfferDetailsDraft));
    // The lists a refusal is about are this door's own: the names it carries, not D15's amounts.
    if (out.outcome !== 'set') return quoteRefusal(reply, out.outcome,
      ({ stage_unnamed: 'stageTitles', stages_changed: 'stageTitles', line_unnamed: 'lineLabels', lines_changed: 'lineLabels',
         shape: 'stageTitles or lineLabels is not a list the door reads' } as Record<string, string>)[out.outcome]);
    return reply.code(200).send({ id: out.id, changes: out.changes });
  });

  // The one amounts-only re-split of an AGREED offer whose milestones or parts do not add up to the agreed price (case 8.2): 0512's two lists, by key
  // and by place; the sums must be the agreed price afterwards. No round, no new price, once. The customer is told. 200 `{ id, changes }`.
  app.post('/api/v1/requests/:id/applications/me/amounts', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      body: OFFER_AMOUNTS_BODY,
      response: { 200: OFFER_EDIT_OK, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => resplitOffer(tx, id, (req.body ?? {}) as OfferAmountsDraft));
    // The sums that are still not the agreed price are about the lists this door took, not D13's.
    if (out.outcome !== 'set') return quoteRefusal(reply, out.outcome,
      out.outcome === 'stages_mismatch' ? 'stageAmounts' : out.outcome === 'lines_mismatch' ? 'lineAmounts' : undefined);
    return reply.code(200).send({ id: out.id, changes: out.changes });
  });

  // D16 — THE DECISION THAT HIRES. The customer's side of a quote: approve one, or turn one
  // down. Approving is the first write here whose blast radius is other people's rows — every
  // rival is rejected and told, the project leaves the board, an engagement and both party
  // rows are created, the winner is told and their thread is opened — and all of it is one
  // transaction in `application_decide` (0259), so this handler carries no ordering of its own.
  app.post('/api/v1/requests/:id/applications/:appId/decision', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN },
                      appId: { type: 'string', pattern: UUID_PATTERN } } },
      body: {
        type: 'object', additionalProperties: false, required: ['decision'],
        // Un-deciding (back to `pending`) is deliberately not on the wire: it is the un-hire,
        // whose consequences (a cancelled engagement, a plan reset) are a later batch's.
        // 0521 (LOW-3 of the review of 0515): `seenChanges`, how many rows of the offer's steps (`changes`) the page that sends the hire had read, as D15's `seenRounds` is of the talk: a hire
        // sent after another landed is `offer_moved`, nothing hired. Absent, what a build older than this sends, is not asked.
        properties: { decision: { type: 'string', enum: ['approved', 'rejected'] }, seenChanges: { type: 'integer', minimum: 0, maximum: 1000 } },
      },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const { decision, seenChanges } = req.body as { decision: 'approved' | 'rejected'; seenChanges?: number };
    const out = await withActor(r.tx, r.actor, (tx) => decideApplication(tx, id, appId, decision, seenChanges));
    switch (out.outcome) {
      case 'decided': return reply.code(200).send({ status: out.status });
      // Not the caller's project, no such quote, or a quote that is not on THIS project: one
      // answer, so the pair cannot be walked.
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_open': return fail(reply, 409, 'conflict', { reason: 'not_open' });
      case 'already_hired': return fail(reply, 409, 'conflict', { reason: 'already_hired' });
      case 'blocked': return fail(reply, 409, 'conflict', { reason: 'blocked' });
      // 0515 (the owner, 23 Nov 2026: «if the offer card has any pending like money request or time change the user had to accept or refuse first to accept the offer»):
      // the contractor's price or schedule waits for the customer. Asked at the move, after the three above.
      case 'answer_first': return fail(reply, 409, 'conflict', { reason: 'answer_first' });
      // 0521 (offrw B7): a suspended contractor is not hired (the owner's Q14a: the customer's moves wait; a refusal passes), and the offer's steps moved after the page read them.
      case 'contractor_away': return fail(reply, 409, 'conflict', { reason: 'contractor_away' });
      case 'offer_moved': return fail(reply, 409, 'conflict', { reason: 'offer_moved' });
      default: return fail(reply, 409, 'conflict', { reason: 'not_pending' });
    }
  });

  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;

  // D15 — a round in the negotiation, by either party. The door keeps the quote's summary
  // (`negotiation`, and the contractor's number) in step and tells the other side (0262).
  app.post('/api/v1/requests/:id/applications/:appId/rounds', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'], properties: { id: UUID, appId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['kind'],
        properties: {
          kind: { type: 'string', enum: ['counter', 'accepted', 'declined'] },
          price: { type: 'number', minimum: 0, maximum: 100000000 },
          durationDays: { type: 'integer', minimum: 0, maximum: 3650 },
          note: { type: 'string', maxLength: 280 },
          // 0489: the contractor's milestones re-split to the round's price, saved with it (owner, 18 Nov 2026). Since 0512 this is the OLD
          // body: it is reduced to its amounts by key, so a title or a date it carries overwrites nothing.
          proposedStages: PROPOSED_STAGES_IN,
          // 0512: the contractor's new amounts, by key and by place, written by the door after it has locked the project and the quote.
          // A customer sending them is answered as a stranger to the quote (404); a decline ignores them.
          stageAmounts: STAGE_AMOUNTS_IN,
          lineAmounts: LINE_AMOUNTS_IN,
          // 0512 (case 1.2): the number of rounds the sending page had read; another number under the lock is `talk_moved`.
          seenRounds: { type: 'integer', minimum: 0, maximum: 20 },
        } },
      response: { 200: { type: 'object', properties: { negotiation: { type: 'string' } }, required: ['negotiation'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const out = await withActor(r.tx, r.actor, (tx) => fileRound(tx, id, appId, req.body as RoundDraft));
    switch (out.outcome) {
      case 'filed': return reply.code(200).send({ negotiation: out.negotiation });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'rounds_full': return fail(reply, 409, 'conflict', { reason: 'rounds_full' });
      // 0356: the side whose counter is the latest round waits for the other side's answer.
      case 'not_your_turn': return fail(reply, 409, 'conflict', { reason: 'not_your_turn' });
      // 0263: an acceptance answers the other side's counter and carries no number of its own.
      case 'nothing_to_accept': return fail(reply, 409, 'conflict', { reason: 'nothing_to_accept' });
      // 0356 (FR17 T-b): a decline answers the other side's latest counter, as an acceptance does.
      case 'nothing_to_decline': return fail(reply, 409, 'conflict', { reason: 'nothing_to_decline' });
      // 0489 (the owner, 18 Nov 2026: a new price comes with a message, and the talk runs «till one agrees»).
      case 'not_open': return fail(reply, 409, 'conflict', { reason: 'not_open' });
      case 'blocked': return fail(reply, 409, 'conflict', { reason: 'blocked' });
      case 'already_agreed': return fail(reply, 409, 'conflict', { reason: 'already_agreed' });
      case 'same_price': return fail(reply, 409, 'conflict', { reason: 'same_price' });
      // 0515 (the owner, Q13a): an offer with no price yet is priced by its contractor's «حدد السعر», not countered from either side.
      case 'price_not_set': return fail(reply, 409, 'conflict', { reason: 'price_not_set' });
      case 'stages_mismatch': return fail(reply, 409, 'conflict', { reason: 'stages_mismatch', field: 'proposedStages' });
      // 0512: the quote is closed, and which way, TO ITS CONTRACTOR (it was the generic `not_pending` for all four): the same words D13
      // answers for the same states, so a page that read a hired, refused, withdrawn or passed-over offer is told which. The customer is
      // not answered by them (they are the contractor's sentences): core hands the customer the generic outcome, which falls to the default.
      case 'already_approved': case 'not_picked': case 'quote_refused': case 'quote_withdrawn': case 'quote_blocked':
        return fail(reply, 409, 'conflict', { reason: out.outcome });
      // 0512: the offer's milestones or lines are not the ones the amounts were written for; the talk is not the one the page read;
      // the contractor's account is suspended (the customer's counter and acceptance wait). All a page re-reads on.
      case 'stages_changed': return fail(reply, 409, 'conflict', { reason: 'stages_changed', field: 'stageAmounts' });
      case 'lines_changed': return fail(reply, 409, 'conflict', { reason: 'lines_changed', field: 'lineAmounts' });
      case 'talk_moved': return fail(reply, 409, 'conflict', { reason: 'talk_moved' });
      case 'contractor_away': return fail(reply, 409, 'conflict', { reason: 'contractor_away' });
      // 0512: a parts price's lines must add up to the price the round set; a line's amount is above zero.
      case 'lines_mismatch': case 'lines_required': case 'total_required':
        return fail(reply, 422, out.outcome, { field: 'priceLines' });
      case 'line_amount': return fail(reply, 422, 'line_amount', { field: 'lineAmounts' });
      case 'price_required': return fail(reply, 422, 'price_required', { field: 'price' });
      // 0501: a re-split of dated milestones meets the offer's period, by the same names as D13.
      case 'stages_undated': case 'period_required': case 'stage_unpriced': case 'stage_outside_period': case 'stage_same_end':
        return fail(reply, 422, out.outcome, { field: 'proposedStages' });
      case 'note_required': return fail(reply, 422, 'note_required', { field: 'note' });
      case 'note_too_long': return fail(reply, 422, 'note_too_long', { field: 'note' });
      case 'duplicate_stage': return fail(reply, 422, 'duplicate_stage', { field: 'proposedStages' });
      case 'too_many_stages': return fail(reply, 422, 'too_many_stages', { field: 'proposedStages' });
      case 'accept_carries_no_number':
        return fail(reply, 400, 'validation_failed', { issues: [`an acceptance carries no price or duration of its own; the counter's ${out.accepted} is what is accepted`] });
      default: return fail(reply, 409, 'conflict', { reason: 'not_pending' });
    }
  });

  // «موعد جديد» (0514, offrw B4b; the owner, 23 Nov 2026: «customer and contractor both can suggest a starting and ending time and the other side should approve it»):
  // the schedule talk of an offer, ONE door for both sides (as D15 is the price talk's). A proposal names a start, an end and a message (a contractor's also every
  // milestone's end date); the other side answers «accepted» (which applies it, in one transaction), «refused», or proposes back. Ten rows, the tenth an answer; the
  // agreed schedule is final; proposals are metered (a 429). 200 `{ id, schedule }`: the offer's id and every row it now has. A stranger or no such offer: 404.
  app.post('/api/v1/requests/:id/applications/:appId/schedule', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'], properties: { id: UUID, appId: UUID } },
      body: SCHEDULE_BODY,
      response: { 200: { type: 'object', properties: { id: { type: 'string' }, schedule: SCHEDULE_OUT }, required: ['id', 'schedule'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const out = await withActor(r.tx, r.actor, (tx) => scheduleRound(tx, id, appId, req.body as ScheduleDraft));
    if (out.outcome === 'stages_undated' || out.outcome === 'stage_outside_period' || out.outcome === 'stage_same_end' || out.outcome === 'period_required') {
      return fail(reply, 422, out.outcome, { field: 'stageDates' });                 // the milestone dates are this door's own list, not `proposedStages`
    }
    // An end before the start, or already over, is the END to change here (D13's `startsOn` is for its own form).
    if (out.outcome === 'period_backwards' || out.outcome === 'end_in_past') return fail(reply, 422, out.outcome, { field: 'endsOn' });
    if (out.outcome !== 'set') return quoteRefusal(reply, out.outcome, out.outcome === 'stages_changed' ? 'stageDates' : undefined);
    return reply.code(200).send({ id: out.id, schedule: out.schedule });
  });

  // D17 — a site visit: propose (with the moment), or answer the other side's proposal.
  app.put('/api/v1/requests/:id/applications/:appId/visit', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'], properties: { id: UUID, appId: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          status: { type: 'string', enum: ['proposed', 'confirmed', 'declined'] },
          visitAt: { type: 'string', format: 'date-time' },
        } },
      response: { 200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const { status, visitAt } = req.body as { status: VisitMove; visitAt?: string };
    const out = await withActor(r.tx, r.actor, (tx) => setVisit(tx, id, appId, status, visitAt));
    switch (out.outcome) {
      case 'set': return reply.code(200).send({ status: out.status });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_in_future': return fail(reply, 400, 'validation_failed', { issues: ['visitAt must be in the future'] });
      // 0521 (offrw B7): four proposals an hour per side and quote, a 429 by its own name like the schedule's; the other new refusals are conflicts by their reasons (the project takes no visit now
      // `not_open`, a block `blocked`, the caller's own proposal still waits `visit_waiting`, a confirmation after the moment `visit_in_past`) and so are the four ways an offer is closed, said to
      // its contractor as D15 says them (case 7.5), by the default below.
      case 'visit_limit': return fail(reply, 429, 'visit_limit');
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // ---- batch 36: the customer's open/close (D5), a view (D8), the moderator's queue (D20)
  // and decision (D21). Migration 0264.

  // D5 — closed, or reopened. Only those two: `inProgress` is the decision's (D16),
  // `completed` is D6's, `pending`/`rejected` are the moderator's. The door tells the
  // applicants with a stake; the same state again is a no-op.
  app.post('/api/v1/requests/:id/status', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['status'],
        properties: { status: { type: 'string', enum: ['open', 'closed'] } } },
      response: { 200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { status } = req.body as { status: 'open' | 'closed' };
    const out = await withActor(r.tx, r.actor, (tx) => setRequestOpen(tx, id, status === 'open'));
    switch (out.outcome) {
      case 'set': return reply.code(200).send({ status: out.status });
      // "not yours" and "no such project" are ONE answer (0256).
      case 'unknown': return fail(reply, 404, 'not_found');
      // The flip budget (0301): a 429 by its own name, so the app can say why and when.
      case 'too_many_flips': return fail(reply, 429, 'toggle_limit');
      // A cancelled project stays closed (0390).
      case 'cancelled': return fail(reply, 409, 'conflict', { reason: 'request_cancelled' });
      default: return fail(reply, 409, 'conflict', { reason: 'not_toggleable' });
    }
  });

  // W-8i — «دعوة لتقديم عرض»: the customer invites a named contractor to quote on their open project (0345). The
  // contractor is told in the server's copy, once per project and contractor for ever; `invited: false` is the app's
  // «سبق أن دعوت هذا المقاول لهذا المشروع». "Not yours" and "not there" are one 404; a contractor the directory does not
  // show is a 404 naming the field, which says only what the directory says to everybody. A block between the two (0526) is a 409
  // by its own name, `invitation_blocked` (the customer blocked the contractor) or `invitation_blocked_them` (he blocked the customer), and an offer
  // a block ended `invitation_quote_blocked`; never `quote_blocked`, the contractor's sentence. The meter is the caller's own: a 429 by its name.
  app.post('/api/v1/requests/:id/invitations', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['contractorId'],
        properties: { contractorId: UUID } },
      response: { 200: { type: 'object', properties: { invited: { type: 'boolean' } }, required: ['invited'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { contractorId } = req.body as { contractorId: string };
    const out = await withActor(r.tx, r.actor, (tx) => inviteContractor(tx, id, contractorId));
    switch (out) {
      case 'invited': return reply.code(200).send({ invited: true });
      case 'already': return reply.code(200).send({ invited: false });
      case 'unknown_request': return fail(reply, 404, 'not_found');
      case 'unknown_contractor': return fail(reply, 404, 'not_found', { field: 'contractorId' });
      case 'too_many': return fail(reply, 429, 'invitation_limit');
      default: return fail(reply, 409, 'conflict', { reason: out });
    }
  });

  // D8 — one view of a public project, from anyone. Signed in, the account is the dedup key;
  // not signed in, the client's own `viewer` key is (8–64 characters, the column's CHECK), and
  // without one nothing is counted. A token that is present but bad is a 401, not an
  // anonymous view: a client that thinks it is signed in should learn it is not — and so is a
  // browser's lapsed one, the API's mark without its token (`signedInOrGuest`). The project's
  // own customer is `counted: false` — they are not its audience (recordRequestView).
  app.post('/api/v1/requests/:id/views', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false,
        properties: { viewer: { type: 'string', minLength: 8, maxLength: 64 } } },
      response: { 200: { type: 'object', properties: { counted: { type: 'boolean' } }, required: ['counted'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const actor = await signedInOrGuest(req, reply, r.auth); if (!actor) return reply;
    const { id } = req.params as { id: string };
    const { viewer } = (req.body ?? {}) as { viewer?: string };
    const counted = await withActor(r.tx, actor, (tx) => recordRequestView(tx, id, viewer ?? null));
    if (counted === null) return fail(reply, 404, 'not_found');
    return reply.code(200).send({ counted });
  });

  const QUEUED_REQUEST = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, details: { type: 'string' },
      status: { type: 'string' }, reviewNote: { type: 'string' },
      cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
      projectTypeKey: { type: ['string', 'null'] }, contractScope: { type: ['string', 'null'] },
      budgetMin: { type: 'number' }, budgetMax: { type: 'number' }, isUrgent: { type: 'boolean' },
      tradeIds: { type: 'array', items: { type: 'integer' } },
      sitePhotos: { type: 'array', items: { type: 'string' } },
      inspirationPhotos: { type: 'array', items: { type: 'string' } },
      customerId: { type: 'string' }, customerName: { type: 'string' }, customerImageUrl: { type: ['string', 'null'] },
      postedAt: { type: 'string' }, updatedAt: { type: 'string' },
      // 0511 (M9): when this project REPLACES a refused or taken-down one, what that one's refusal said and when; null otherwise.
      previous: { type: ['object', 'null'],
        properties: { reviewNote: { type: 'string' }, reviewedAt: { type: ['string', 'null'] } } },
      // Goods E2 (the G7 lesson): the customer's answers as the open board publishes them on approval, so the moderator reads them.
      specs: { type: 'object', additionalProperties: true },
    },
    required: ['id', 'slug', 'details', 'status', 'tradeIds', 'sitePhotos', 'customerId', 'postedAt', 'updatedAt', 'specs'],
  } as const;

  // D20 — the review queue, oldest first. The guard is elevation (H10's reasoning applies
  // verbatim: per session, twelve hours, asked inside the actor's own transaction).
  app.get('/api/v1/admin/requests', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: {
          // G5: «قيد المراجعة» (pending, the default) keeps the queue's order, oldest first and unpaged (0327); the
          // history tabs «المنشورة», «المرفوضة» and «الكل» are newest changed first, keyset-paged (queue-history.ts, 0379).
          status: { type: 'string', enum: ['pending', 'published', 'rejected', 'all'] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
      },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: QUEUED_REQUEST }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...REFUSALS, 403: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: 'pending' | HistoryTab; cursor?: string; limit?: number };
    // The pending order is unpaged: a cursor there is one this route never minted. nextCursor null, so one reader
    // serves every tab (phone, 7 Nov).
    if (status === undefined || status === 'pending') {
      if (cursor !== undefined) return fail(reply, 400, 'bad_cursor');
      const items = await withActor(r.tx, r.actor, (tx) => requestQueue(tx, { limit }));
      return reply.code(200).send({ items, nextCursor: null });
    }
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => requestHistory(tx, status, { cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // D21 — the decision. `open` publishes (and, the first time, announces the project to the
  // contractors it fits — `announced` is how many); `rejected` records the note the customer
  // reads. `pending` is not offered: it is where a project starts, not a verdict.
  app.post('/api/v1/admin/requests/:id/decision', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          status: { type: 'string', enum: ['open', 'rejected'] },
          // The customer reads this. 500 is the column's own cap (0040).
          note: { type: ['string', 'null'], maxLength: 500 },
          // pwR5-Q3a: the state the moderator SAW when he pressed. An item that moved since (a colleague decided it) is refused 409 `state_changed` and nothing is written or told;
          // absent, the door runs as it always did (the paused site, an older build).
          seenStatus: { type: 'string', enum: ['pending', 'open', 'rejected'] },
        },
      },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' }, announced: { type: 'integer' } }, required: ['status', 'announced'] },
        ...REFUSALS, 403: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const body = req.body as { status: RequestDecision; note?: string | null; seenStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) => decideRequest(tx, id, body.status, body.note, body.seenStatus));
    if (out.outcome === 'unknown') return fail(reply, 404, 'not_found');
    if (out.outcome === 'state_changed') return fail(reply, 409, 'conflict', { reason: 'state_changed' });
    // 0533: a published project's refusal is a CANCEL and the customer reads the reason: the same code the price talk's missing note answers.
    if (out.outcome === 'note_required') return fail(reply, 422, 'note_required', { field: 'note' });
    return reply.code(200).send({ status: body.status, announced: out.announced });
  });
}
