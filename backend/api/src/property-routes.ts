// منصة مقاولون — advertising a property (G7), and editing the advertisement (G8).
//
// The READ routes live in `server.ts` and are public. These are signed in, through the same
// `guards().signedIn` as `/me`, with the same live-sign-in check in `withActor`.
//
// The body carries only what an owner chooses. Everything about an advertisement's STANDING —
// `status`, `reviewNote`, `expiresAt`, `ownerVisible`, `postedAt`, `licenceRetiredAt`, the slug
// — is locked against the application role in the schema (0080), so `additionalProperties:
// false` makes sending one a 400 rather than a value that is silently dropped and an owner who
// believes their advertisement is approved.
//
// WHAT MAKES THIS DIFFERENT FROM `listing-routes.ts`, and it is not the shape: a property
// advertisement is regulated. The REGA licence number and its expiry are required of anything
// that offers a property, a broker or an agent needs a فال licence as well, and نفاذ can be
// switched on for publishers. Each of those earns its own refusal CODE and names the FIELD it
// belongs to, because "conflict" on a form with four licence boxes tells the person nothing.

import { QUEUE_TABS, type HistoryTab } from '../../core/src/queue-history.ts';
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, createProperty, decideProperty, editProperty, MY_PROPERTIES_DEAL, myProperties, myProperty, propertyQueuePage, propertyHistory, propertyQueueRow,
  PROPERTY_QUEUE_SORTS, setPropertyFlags, withdrawProperty, type PropertyDraft, type PropertyQueueFilter,
  type MyPropertiesDeal, type PropertyQueueSort,
} from '../../core/src/property-write.ts';
import { searchKey } from '../../core/src/search-key.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { oneGallery, photosSchema } from './photo-schema.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ADVERTISER_ROLES = ['owner', 'broker', 'agent'] as const;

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

export function registerPropertyRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn, elevated } = guards(deps);

  // ONE DEFINITION of what an owner may say, used by the create and the edit. Two copies is how
  // a field becomes settable on one route and not the other.
  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['title', 'propertyType', 'offerType'],
    // The gallery, named exactly one way (H4i): `uploadIds`, or the ordered `photos` list.
    ...oneGallery('uploadIds', 'photos'),
    properties: {
      // Five to eighty is the table's own rule, and it has no `migrated` exemption.
      title: { type: 'string', minLength: 5, maxLength: 80 },
      description: { type: 'string', maxLength: 2000 },
      propertyType: { type: 'string', maxLength: 60 },
      offerType: { type: 'string', maxLength: 40 },
      advertiserRole: { type: 'string', enum: [...ADVERTISER_ROLES] },
      // The number a buyer dials, which is NOT the owner's login number: E.164, as the
      // column's CHECK has it, and null to leave it off.
      contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      // The Kingdom's own box, which is the column's CHECK: a pin outside it is the ETL's
      // `pin_outside_ksa` quarantine reason, and there is no reason to accept one here.
      lat: { type: ['number', 'null'], minimum: 15, maximum: 33 },
      lng: { type: ['number', 'null'], minimum: 34, maximum: 56 },
      locationUrl: { type: 'string', maxLength: 500 },
      nationalAddress: { type: 'string', maxLength: 20 },
      area: { type: 'number', minimum: 0, maximum: 10000000 },
      // NULL is unpriced and 0 is not a price (0216). The column keeps two places and rounds, so the floor is the smallest price it can keep, a
      // halala: 0.004 passed an exclusive zero, was rounded to 0.00 and failed `properties_price_check` as a 500. `minimum`, not `multipleOf`:
      // `multipleOf: 0.01` refuses real prices over doubles (0.07, 19.99) and would also refuse the third decimal the column rounds today
      // (4500.456), which is no 500. The same line as the goods' (listing-routes.ts), for the same column shape.
      price: { type: ['number', 'null'], minimum: 0.01, maximum: 100000000000 },
      priceNegotiable: { type: 'boolean' },
      // THE LICENCES. Shape only here — whether one is REQUIRED depends on the offer group and
      // the advertiser's role, and whether it is still valid depends on Riyadh's date. Both of
      // those are answered against the database, by name, rather than in a schema.
      adLicenseNumber: { type: 'string', maxLength: 40 },
      adLicenseExpiry: { type: ['string', 'null'], format: 'date' },
      // 0484: the «تحقق الآن» that said the ad licence is valid (POST /api/v1/rega/ad-licence/check). Whether it is
      // needed, and whether it fits, is core's to answer by name (licence_unchecked).
      adLicenceCheckId: { type: ['string', 'null'], pattern: UUID_PATTERN },
      falLicenseNumber: { type: 'string', maxLength: 40 },
      extraLicenseNumber: { type: 'string', maxLength: 40 },
      hasDisputes: { type: 'boolean' },
      rightsNotes: { type: 'string', maxLength: 500 },
      specs: { type: 'object', maxProperties: 40 },
      // Ten is `ordinal BETWEEN 1 AND 10` (0080). Fewer than THREE is refused by name for
      // everything but `wanted`, which needs no photograph at all.
      uploadIds: {
        type: 'array', maxItems: 10, uniqueItems: true,
        items: { type: 'string', pattern: UUID_PATTERN },
      },
      // The same ten, as one ordered list that may KEEP a migrated photograph (H4i, 0302). The
      // floor of three counts kept and new together.
      photos: photosSchema(10),
    },
  } as const;

  /** Which way the draft named its gallery, so a refusal names the field the client sent. */
  const galleryOf = (body: unknown): string =>
    (body !== null && typeof body === 'object' && 'photos' in body ? 'photos' : 'uploadIds');

  /**
   * The answers a draft can earn, shared by the create and the edit.
   *
   * EVERY LICENCE REFUSAL CARRIES ITS OWN CODE AND FIELD. These are the five a person filling
   * in the form has to be able to act on, and they are not interchangeable: one says «you have
   * not given a licence number», one says «you have not given its expiry date» (PL4), one says
   * «the one you gave has expired», one says «a broker needs a فال licence too», and one says
   * «verify your identity through نفاذ first». Folded into a single `conflict` they would all
   * read as «something is wrong».
   */
  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string, body: unknown) => {
    const gallery = galleryOf(body);
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_type': return fail(reply, 409, 'conflict', { reason: 'unknown_type', field: 'propertyType' });
      case 'unknown_offer': return fail(reply, 409, 'conflict', { reason: 'unknown_offer', field: 'offerType' });
      case 'offer_not_for_type': return fail(reply, 409, 'conflict', { reason: 'offer_not_for_type', field: 'offerType' });
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'licence_required': return fail(reply, 422, 'licence_required', { field: 'adLicenseNumber' });
      case 'licence_expiry_required': return fail(reply, 422, 'licence_expiry_required', { field: 'adLicenseExpiry' });
      case 'licence_expired': return fail(reply, 422, 'licence_expired', { field: 'adLicenseExpiry' });
      // G9's alone: switched on over a run that has ended (rev22's N1). No field: no correction to the form cures it. A published
      // advertisement is not edited (legal issue 6), so its owner deletes it and adds a new one.
      case 'run_ended': return fail(reply, 422, 'run_ended');
      case 'fal_licence_required': return fail(reply, 422, 'fal_licence_required', { field: 'falLicenseNumber' });
      // 0484 (the owner, 18 Nov 2026): the ad licence not checked at REGA for this advertisement, or the check is over a
      // day old; the same licence on another advertisement; «مفوّض» on a new advertisement; and an advertisement hidden
      // until its broker's FAL is renewed, switched on.
      case 'licence_unchecked': return fail(reply, 422, 'licence_unchecked', { field: 'adLicenseNumber' });
      case 'licence_in_use': return fail(reply, 422, 'licence_in_use', { field: 'adLicenseNumber' });
      case 'role_not_offered': return fail(reply, 422, 'role_not_offered', { field: 'advertiserRole' });
      case 'fal_hidden': return fail(reply, 422, 'fal_hidden');
      // 403 rather than 422, because this is about WHO is asking and not about what they
      // sent — no correction to the form makes it go through.
      case 'nafath_required': return fail(reply, 403, 'forbidden', { reason: 'nafath_required' });
      case 'needs_photos': return fail(reply, 422, 'needs_photos', { field: gallery });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: gallery });
      // Only a `photos` list can earn these two, and the customer's answer to both is the same:
      // close the form and open it again (H4i, 0302). A keep the row no longer holds that way —
      // an edit elsewhere dropped it, or it is another row's — and an uploaded photograph's
      // address sent as a keep, which must travel as its upload.
      case 'photo_gone': return fail(reply, 409, 'conflict', { reason: 'photo_gone', field: 'photos' });
      case 'photo_has_upload': return fail(reply, 409, 'conflict', { reason: 'photo_has_upload', field: 'photos' });
      // One photograph twice — by a capitalised id `uniqueItems` cannot see, in either field.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: gallery });
      // Named, not left to the default below — which would call a full queue a bad photograph. Its own reason, not
      // listings' `too_many_pending`: the two caps differ (five, ten), and each client says the number it names.
      case 'too_many_pending_properties': return fail(reply, 409, 'conflict', { reason: 'too_many_pending_properties' });
      // An edit of a CLOSED advertisement (the owner, 25 Nov 2026): nothing to correct in the form; reopen the advertisement first.
      case 'property_closed': return fail(reply, 409, 'conflict', { reason: 'property_closed' });
      // An edit of a PUBLISHED advertisement (legal issue 6; the owner, 7 Dec 2026: no edit after publishing, by REGA's Art. 8(9)):
      // nothing to correct in the form; the owner deletes it and adds a new one. Named, not left to the default below, which would
      // call it a bad photograph.
      case 'property_published': return fail(reply, 409, 'conflict', { reason: 'property_published' });
      // A wanted property (0570, goods' rule of 0568): a met one stays closed (`wish_met`), and an open one closes only through the
      // chat (`chat_only`). Each a sentence, by reason, as goods' availability door answers them; nothing in a form to correct.
      case 'wish_met': return fail(reply, 409, 'conflict', { reason: 'wish_met' });
      case 'chat_only': return fail(reply, 409, 'conflict', { reason: 'chat_only' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: gallery });
    }
  };

  const REFUSALS = { ...errorResponses, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD,
    409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD };

  // G7 — advertise a property. It is born pending.
  app.post('/api/v1/properties', {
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
    const draft = req.body as PropertyDraft;
    const out = await withActor(r.tx, r.actor, (tx) => createProperty(tx, draft));
    // `pending`, said out loud: an owner whose advertisement does not appear needs to know it
    // is waiting rather than lost.
    if (out.outcome === 'created') {
      return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    }
    // A create cannot answer `unknown` — there is no row to miss — and `draftRefusal` maps it
    // to a 404, which would be a lie here. Everything else is the same set of answers.
    return draftRefusal(reply, out.outcome, req.body);
  });

  // G8 — edit. The whole advertisement as it now stands, and it goes back for review.
  app.put('/api/v1/properties/:id', {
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
    const out = await withActor(r.tx, r.actor, (tx) => editProperty(tx, id, req.body as PropertyDraft));
    if (out.outcome !== 'saved') return draftRefusal(reply, out.outcome, req.body);
    // THE NEW STATUS, said out loud: `pending`, the review it goes back to (`trg_properties_publish` for the row, the
    // gallery's door for its photographs — 0347). Only a pending or refused advertisement is edited: a published one is
    // refused above (`property_published`, legal issue 6).
    return reply.code(200).send({ id, status: out.status });
  });

  // G9 — pause it, or mark the deal reserved or closed. NOT an edit: these two columns are
  // exempt from the re-review trigger, so an approved advertisement keeps its approval.
  //
  // Switching one back ON is the one that can be refused: `trg_properties_publish` will not
  // reactivate an advertisement whose REGA licence has lapsed, which is the rule that replaced
  // Firebase's `onPropertyReactivated` — there the advert went live and a trigger pulled it
  // back a moment later, here it never goes live at all. Since 0322 it refuses an incomplete
  // licence too: the migration moves such an advertisement over switched off, for its owner to
  // complete.
  app.patch('/api/v1/properties/:id/flags', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: {
        type: 'object', additionalProperties: false, minProperties: 1,
        properties: {
          isActive: { type: 'boolean' },
          // `available`, `reserved`, `closed` — a property is closed, never `sold`; that value
          // is the marketplace enum's and is not in `property_deal_status`.
          dealStatus: { type: 'string', enum: ['available', 'reserved', 'closed'] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: { isActive: { type: 'boolean' }, dealStatus: { type: 'string' } },
          required: ['isActive', 'dealStatus'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const body = req.body as { isActive?: boolean; dealStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) => setPropertyFlags(tx, id, body));
    // Narrowed on `saved` rather than on each refusal in turn: the refusal member's
    // `outcome` is itself a union, so checking its members one at a time never narrows the
    // type and the success fields stay unreachable. The compiler is right — a third refusal
    // added later would fall through a chain of equality checks into the 200.
    if (out.outcome !== 'saved') {
      // THE CREATE'S OWN ANSWERS, through the one map (PL3, rev): no number, no expiry date
      // (PL4), lapsed, or a broker's or an agent's with no فال number, each against the field the
      // edit form puts it right in. 422 and not 409: the licence is a field the owner can correct.
      // The same map answers `unknown` with the 404.
      return draftRefusal(reply, out.outcome, req.body);
    }
    return reply.code(200).send({ isActive: out.isActive, dealStatus: out.dealStatus });
  });

  // G10 — off the board. FINAL: the photographs are let go with it (0248).
  app.delete('/api/v1/properties/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      response: { 204: { type: 'null' }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawProperty(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });

  // G12 — the owner's own advertisements, in whatever state each is in. NOT the board's view:
  // the rows that matter here are the ones that are not live, and the moderator's note on a
  // rejected one is the only place an owner learns why.
  const MY_PROPERTY = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
      propertyType: { type: 'string' }, offerType: { type: 'string' }, offerGroup: { type: 'string' },
      price: { type: ['number', 'null'] }, status: { type: 'string' }, reviewNote: { type: 'string' },
      dealStatus: { type: 'string' }, isActive: { type: 'boolean' }, ownerVisible: { type: 'boolean' },
      adLicenseNumber: { type: 'string' }, adLicenseExpiry: { type: ['string', 'null'] },
      licenceLapsed: { type: 'boolean' }, checks: { type: 'object', additionalProperties: false, required: ['adLicenceChecked', 'falVerified', 'nafathVerified', 'falHidden'], properties: { adLicenceChecked: { type: 'boolean' }, falVerified: { type: 'boolean' }, nafathVerified: { type: 'boolean' }, falHidden: { type: 'boolean' } } }, coverImage: { type: ['string', 'null'] },
      photos: { type: 'integer' }, views: { type: 'integer' }, postedAt: { type: 'string' }, expiresAt: { type: ['string', 'null'] },
      // TAKEDOWN-RO (0384): a row a report's takedown hid stays in its owner's list, read-only (its detail stays 404).
      takenDown: { type: 'boolean' },
      // WHO TOOK IT (0424): a closed ad's taker through a confirmed deal and the chat it was agreed in, null otherwise
      // (core's MyPropertyTaker). The name only, as the owner's chat list already shows it: no account id.
      taker: {
        type: ['object', 'null'], additionalProperties: false,
        properties: { name: { type: 'string' }, threadId: { type: 'string' } },
        required: ['name', 'threadId'],
      },
      // THE RATING THIS AD EARNED (0402/0406, once per property), live only, null when none (core's MyPropertyRating).
      rating: {
        type: ['object', 'null'], additionalProperties: false,
        properties: { rate: { type: 'number' }, body: { type: 'string' }, raterName: { type: 'string' }, writtenAt: { type: 'string' } },
        required: ['rate', 'body', 'raterName', 'writtenAt'],
      },
    },
    required: ['id', 'slug', 'title', 'status', 'dealStatus', 'isActive', 'licenceLapsed',
               'photos', 'views', 'postedAt', 'takenDown', 'taker', 'rating'],
  } as const;

  app.get('/api/v1/me/properties', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: {
          cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 },
          // «عقاراتي»'s chips: «المغلقة» ('closed', a deal done) or «المفتوحة» ('open', the rest); absent = «الكل».
          deal: { type: 'string', enum: [...MY_PROPERTIES_DEAL] },
        },
      },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: MY_PROPERTY }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit, deal } = req.query as { cursor?: string; limit?: number; deal?: MyPropertiesDeal };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myProperties(tx, { cursor, limit, deal })));
    } catch (err) {
      // A cursor this route did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // H4e-1 — one of them, whole, for the edit form: G8 replaces the advertisement and takes its
  // photographs as uploads or kept addresses (H4i), and nothing else answers either. A stranger's is 404, the same as none.
  const MY_PROPERTY_DETAIL = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' },
      reviewNote: { type: 'string' }, dealStatus: { type: 'string' }, isActive: { type: 'boolean' },
      ownerVisible: { type: 'boolean' }, postedAt: { type: 'string' }, expiresAt: { type: ['string', 'null'] },
      licenceLapsed: { type: 'boolean' }, checks: { type: 'object', additionalProperties: false, required: ['adLicenceChecked', 'falVerified', 'nafathVerified', 'falHidden'], properties: { adLicenceChecked: { type: 'boolean' }, falVerified: { type: 'boolean' }, nafathVerified: { type: 'boolean' }, falHidden: { type: 'boolean' } } },
      title: { type: 'string' }, description: { type: 'string' }, propertyType: { type: 'string' },
      offerType: { type: 'string' }, offerGroup: { type: 'string' }, advertiserRole: { type: 'string' },
      contactPhone: { type: ['string', 'null'] }, cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
      lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] },
      locationUrl: { type: 'string' }, nationalAddress: { type: 'string' }, area: { type: 'number' },
      price: { type: ['number', 'null'] }, priceNegotiable: { type: 'boolean' },
      adLicenseNumber: { type: 'string' }, adLicenseExpiry: { type: ['string', 'null'] },
      falLicenseNumber: { type: 'string' }, extraLicenseNumber: { type: 'string' },
      hasDisputes: { type: 'boolean' }, rightsNotes: { type: 'string' },
      specs: { type: 'object', additionalProperties: true },
      // `uploadId` null: a photograph the migration carried over as an address, which an edit
      // keeps as `{keep: url}` in `photos` (H4i, 0302).
      photos: {
        type: 'array',
        items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] },
      },
      views: { type: 'integer' },
    },
    required: ['id', 'slug', 'status', 'dealStatus', 'isActive', 'licenceLapsed', 'postedAt', 'title',
               'propertyType', 'offerType', 'advertiserRole', 'specs', 'photos', 'views'],
  } as const;
  app.get('/api/v1/me/properties/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: MY_PROPERTY_DETAIL, ...errorResponses, 404: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const row = await withActor(r.tx, r.actor, (tx) => myProperty(tx, id));
    if (!row) return fail(reply, 404, 'not_found');
    return reply.code(200).send(row);
  });

  // ---------------------------------------------------------------------------------------
  // G13/G14 — the moderator's queue, and the decision.
  //
  // `guards().elevated` is what stands in front: signed in, in `moderators`, AND holding a
  // live elevation on THIS session (A7; while the owner's switch is open, 0403, a listed moderator's live
  // session is enough), asked of the database on every request rather than
  // read from a claim. A signed-in caller who is not elevated gets 403 `not_elevated`, not
  // 404 — a 404 from an authorisation guard would have to be produced before the row is
  // looked up or it becomes an oracle, and the door already uses 404 for "no such row".
  //
  // THE QUEUE CARRIES THE LICENCE COLUMNS, because this is the REGA review and they are what
  // a moderator is checking. A queue showing the title and the price would be asking somebody
  // to approve an advertisement without its licence in front of them.
  // ---------------------------------------------------------------------------------------
  const QUEUED = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
      description: { type: 'string' }, propertyType: { type: 'string' }, offerType: { type: 'string' },
      offerGroup: { type: 'string' },
      price: { type: ['number', 'null'] }, area: { type: 'number' },
      // What else an approval vouches for (W-12e): the counts as the advertisement will publish them, the district,
      // the contact number the detail serves, and what the owner disclosed of a dispute.
      rooms: { type: ['integer', 'null'] }, bedrooms: { type: ['integer', 'null'] },
      bathrooms: { type: ['integer', 'null'] }, floors: { type: ['integer', 'null'] },
      status: { type: 'string' }, reviewNote: { type: 'string' },
      // 'closed': sold or rented, under «المكتملة» (0425); the card says so instead of «منشور».
      dealStatus: { type: 'string' },
      cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
      // The pin, as the detail publishes it: the moderator sees where the advert is.
      lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] },
      contactPhone: { type: ['string', 'null'] },
      hasDisputes: { type: 'boolean' }, rightsNotes: { type: 'string' },
      adLicenseNumber: { type: 'string' }, adLicenseExpiry: { type: ['string', 'null'] },
      licenceLapsed: { type: 'boolean' }, checks: { type: 'object', additionalProperties: false, required: ['adLicenceChecked', 'falVerified', 'nafathVerified', 'falHidden'], properties: { adLicenceChecked: { type: 'boolean' }, falVerified: { type: 'boolean' }, nafathVerified: { type: 'boolean' }, falHidden: { type: 'boolean' } } }, advertiserRole: { type: 'string' },
      // The publisher's platform badge (`verification_status = 'verified'`), a mark and never a document: the page a moderator opens for an
      // advert still waiting cannot ask the profile door (live adverts only), so the seal rides on the row (pathwalk item 50, REVIEW A-50-2).
      publisherVerified: { type: 'boolean' },
      falLicenseNumber: { type: 'string' },
      // EVERYTHING THE SELLER WROTE THAT THE PUBLIC PAGE PUBLISHES (pwR5-PQ), so a moderator reads it before he approves it. This schema is
      // the real filter: fast-json-stringify drops any key it does not name, so a core field with no line here never reaches the phone.
      // `specs` is the page's own composition and, unlike the page, still carries the seven licence NUMBERS (the moderators' only).
      specs: { type: 'object', additionalProperties: true },
      nationalAddress: { type: 'string' }, locationUrl: { type: 'string' }, priceNegotiable: { type: 'boolean' },
      extraLicenseNumber: { type: 'string' },
      districtRaw: { type: ['string', 'null'] }, regionId: { type: ['integer', 'null'] },
      photos: { type: 'array', items: { type: 'string' } },
      ownerId: { type: 'string' }, ownerName: { type: 'string' }, ownerImageUrl: { type: ['string', 'null'] },
      postedAt: { type: 'string' }, updatedAt: { type: 'string' },
    },
    required: ['id', 'slug', 'title', 'status', 'photos', 'ownerId', 'licenceLapsed', 'publisherVerified', 'specs',
               'postedAt', 'updatedAt'],
  } as const;

  app.get('/api/v1/admin/properties', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: {
          // G5: «قيد المراجعة» (pending, the default) keeps the queue's order, oldest first and unpaged (0327); the
          // history tabs «المنشورة», «المرفوضة» and «الكل» are newest changed first, keyset-paged (queue-history.ts, 0379).
          // «المكتملة» (0425): an approved advert whose deal is done, which «المنشورة» no longer lists.
          status: { type: 'string', enum: [...QUEUE_TABS] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
          // The approval queue's filters and sort (owner, 10 Nov 2026), PENDING ONLY: on a history tab any of them is
          // a 400 `pending_only`, never a silent no-op (a filter that looks applied and is not is a lie). All optional,
          // the set given ANDed. Values are exact (propertyType, offerType, advertiserRole) or numbers; an unknown
          // value is a query with no rows, not an error. `q` is letters, folded (search-key.ts), 1 to 60.
          q: { type: 'string', minLength: 1, maxLength: 60 },
          propertyType: { type: 'string', minLength: 1, maxLength: 40 },
          offerType: { type: 'string', minLength: 1, maxLength: 40 },
          advertiserRole: { type: 'string', minLength: 1, maxLength: 40 },
          // The columns' own ranges (smallint, integer): a number past them is the database's 22003, which would be a 500.
          // regionId is a whole province, every city in it (phone, 10 Nov: the pickers stop at a province); cityId
          // alone would be the province's seat only, a filter that looks applied and is not.
          regionId: { type: 'integer', minimum: 1, maximum: 32767 },
          cityId: { type: 'integer', minimum: 1, maximum: 32767 },
          districtId: { type: 'integer', minimum: 1, maximum: 2147483647 },
          licence: { type: 'string', enum: ['lapsed', 'valid'] },
          hasDisputes: { type: 'boolean' },
          hasPhotos: { type: 'boolean' },
          priceMin: { type: 'number', minimum: 0 },
          priceMax: { type: 'number', minimum: 0 },
          areaMin: { type: 'number', minimum: 0 },
          areaMax: { type: 'number', minimum: 0 },
          waitingOverDays: { type: 'integer', minimum: 0, maximum: 3650 },
          waitingUnderDays: { type: 'integer', minimum: 0, maximum: 3650 },
          sort: { type: 'string', enum: [...PROPERTY_QUEUE_SORTS] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: QUEUED }, nextCursor: { type: ['string', 'null'] },
            // How many pending rows match (at most 1000) and whether more do. Absent on the history tabs.
            total: { type: 'integer' }, totalCapped: { type: 'boolean' },
          },
          required: ['items', 'nextCursor'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit, sort, ...narrow } = req.query as {
      status?: 'pending' | HistoryTab; cursor?: string; limit?: number; sort?: PropertyQueueSort;
    } & PropertyQueueFilter;
    const filter: PropertyQueueFilter = narrow;
    const narrowed = sort !== undefined || Object.keys(filter).length > 0;
    // The pending order is unpaged: a cursor there is one this route never minted. nextCursor null, so one reader
    // serves every tab (phone, 7 Nov).
    if (status === undefined || status === 'pending') {
      if (cursor !== undefined) return fail(reply, 400, 'bad_cursor');
      // A q that folds to nothing (only marks, tatweel or spaces) would match every row: refused, never widened.
      if (filter.q !== undefined && searchKey(filter.q) === '') {
        return fail(reply, 400, 'validation_failed', { issues: ['/q must contain a letter or a digit'] });
      }
      if ((filter.priceMin ?? 0) > (filter.priceMax ?? Infinity) || (filter.areaMin ?? 0) > (filter.areaMax ?? Infinity)) {
        return fail(reply, 400, 'bad_range');
      }
      const page = await withActor(r.tx, r.actor, (tx) => propertyQueuePage(tx, { limit, filter, sort }));
      return reply.code(200).send({ ...page, nextCursor: null });
    }
    if (narrowed) return fail(reply, 400, 'pending_only');
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => propertyHistory(tx, status, { cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // PQ-NIT3: one advertisement as the tabs read it, by id, any status. The moderator's review page reads it again here, so a number the
  // seller changed shows as it is now (the public door serves none, and the page could only put back the number it opened with).
  app.get('/api/v1/admin/properties/:id', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: QUEUED, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const row = await withActor(r.tx, r.actor, (tx) => propertyQueueRow(tx, id));
    return row ? reply.code(200).send(row) : fail(reply, 404, 'not_found');
  });

  app.post('/api/v1/admin/properties/:id/decision', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          // `pending` is deliberately NOT here: it is the state an edit returns an
          // advertisement to, not a decision a moderator makes, and a route offering it would
          // put a row back in the queue it was just taken from.
          status: { type: 'string', enum: ['approved', 'rejected'] },
          // The owner reads this. 300 is the column's own cap (0080).
          note: { type: ['string', 'null'], maxLength: 300 },
          // How long an approved advertisement runs. SIXTY days by default here and ninety on
          // the marketplace, because a property advertisement's run is bounded by its licence.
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
      decideProperty(tx, id, body.status, body.note, body.runDays ?? 60, body.seenStatus));
    // A withdrawn advertisement answers the same as one that never existed, which is what it
    // is from the queue's point of view (0249).
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'state_changed') return fail(reply, 409, 'conflict', { reason: 'state_changed' });
    return reply.code(200).send({ status: body.status });
  });
}
