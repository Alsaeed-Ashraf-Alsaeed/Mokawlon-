// منصة مقاولون — B1-B3: the signed-in account's own row over HTTP (plan §5).
//
//   GET   /api/v1/me            → MeView
//   PATCH /api/v1/me            { name?, cityId?, aboutMe?, locale?, contractor?: {…} } → MeView
//   PUT   /api/v1/me/services   { tradeIds: [≤20, distinct] }                          → MeView
//   POST  /api/v1/me/contact-proof         { kind }        → { expiresInSeconds }: a code to the typed number
//   POST  /api/v1/me/contact-proof/verify  { kind, code }  → MeView, the number now proved
//
// The contact-proof pair is owner decision BE (0222): a typed contact or WhatsApp number is
// shown on the contractor's page only once a code sent TO IT has come back.
//   POST  /api/v1/me/delete-code                           → { expiresInSeconds }: a code to the login number
//   DELETE /api/v1/me             { code }                → { done: true }: the account, soft-deleted (B6, BG)
//   POST  /api/v1/me/data-copy                             → { copy }: a copy of the caller's own data (legal issue 28-a,
//                                                            0577); once in ten minutes, else 429 too_soon
//   POST  /api/v1/me/phone-change          { newPhone }    → { expiresInSeconds, newPhone }: a code to the login number and
//                                                            one to the new number (legal issue 28-a, 0578)
//   POST  /api/v1/me/phone-change/confirm  { oldCode, newCode } → MeView: both codes right, the number changed
//   POST  /api/v1/uploads/sign    { kind, contentType, bytes } → { id, upload }: a PUT to make (U1)
//   POST  /api/v1/uploads/:id/complete                     → { done, url }: what the store has (U2)
//
// Signed in through `guards().signedIn` — the same guard as sign-out, the same live-sign-in
// check in `withActor`. Every write answers the row as it now is, read in the SAME
// transaction, so a client never renders its own guess of what was saved.
//
// The request schemas repeat the database's CHECKs (0020, 0030) so a bad value is a 400
// that names its field rather than a 500 from a constraint; `additionalProperties: false`
// makes a field this route does not write — `slug`, `phone`, `verificationStatus`,
// `imageUrl` — a 400 rather than a silent drop.

import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  addPortfolio, clearPhoto, completeUpload, confirmPhoneChange, deleteCodeHash, deleteMe, moderatorStanding, myDataCopy, myLoginPhone,
  phoneChangeHash, proofHash, readMe, requestPhoneChange,
  readPortfolio, removePortfolio, requestDeleteCode, setPortfolioPhotos,
  requestContactProof, setPhoto,
  setServices, signUpload, updateMe, uploadKeys, verifyContactProof, RUNGS, rungKey, type RungBytes,
  type ContactKind, type MeView, type PortfolioAdd, type ProfilePatch, type UploadKind,
} from '../../core/src/me.ts';
import type { ObjectStore } from './object-store.ts';
import { newCode, normalisePhone } from '../../core/src/auth.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { photosSchema } from './photo-schema.ts';
import { RATING_SUMMARY_SCHEMA } from './rating-routes.ts';
import type { DraftPhoto } from '../../core/src/photo-list.ts';

const str = (max: number) => ({ type: 'string', maxLength: max }) as const;
const nstr = (max: number) => ({ type: ['string', 'null'], maxLength: max }) as const;
const nint = (min: number, max: number) => ({ type: ['integer', 'null'], minimum: min, maximum: max }) as const;
const PHONE_INPUT = { type: ['string', 'null'], maxLength: 32 } as const;

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, field: { type: 'string' }, reason: { type: 'string' },
        attemptsRemaining: { type: 'integer' }, retryAfterSeconds: { type: 'integer' },
        // The framework's validation failure names what to fix (server.ts's error handler); undeclared, it was
        // stripped from every 400 here (ISSUES-19).
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

const ME_VIEW = {
  type: 'object',
  properties: {
    id: { type: 'string' }, phone: { type: ['string', 'null'] }, name: { type: 'string' },
    slug: { type: ['string', 'null'] }, role: { type: 'string' },
    city: {
      type: ['object', 'null'],
      properties: { id: { type: 'integer' }, name: { type: 'string' } },
    },
    regionId: { type: ['integer', 'null'] }, imageUrl: { type: 'string' }, aboutMe: { type: 'string' },
    locale: { type: 'string' }, verificationStatus: { type: 'string' }, verifiedAt: { type: ['string', 'null'] },
    nafathVerified: { type: 'boolean' }, falVerified: { type: 'boolean' }, emailVerified: { type: 'boolean' }, isModerator: { type: 'boolean' },
    // B1 alone (V4): the caller's place on the moderators list; `isModerator` is this sign-in's step-up.
    isListedModerator: { type: 'boolean' },
    createdAt: { type: 'string' },
    contractor: {
      type: ['object', 'null'],
      properties: {
        isAvailable: { type: 'boolean' }, hourlyRateMinor: { type: ['integer', 'null'] },
        hourlyRateText: { type: ['string', 'null'] }, contactPhone: { type: ['string', 'null'] },
        contactPhoneProved: { type: 'boolean' },
        whatsappPhone: { type: ['string', 'null'] }, whatsappPhoneProved: { type: 'boolean' },
        website: { type: ['string', 'null'] },
        teamSize: { type: ['integer', 'null'] }, foundedYear: { type: ['integer', 'null'] },
        travelRadiusKm: { type: ['integer', 'null'] }, minProjectValue: { type: ['integer', 'null'] },
        maxProjectValue: { type: ['integer', 'null'] },
        servicesFreetext: { type: 'array', items: { type: 'string' } },
        ratingCount: { type: 'integer' }, ratingAvg: { type: ['number', 'null'] },
        trades: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: { type: 'integer' }, label: { type: 'string' }, primary: { type: 'boolean' } },
          },
        },
      },
    },
    // S-R: the profile's rating card, every kind combined and each on its own (core/src/ratings.ts), on every answer of the view.
    ratings: RATING_SUMMARY_SCHEMA,
  },
  required: ['id', 'name', 'role', 'contractor', 'ratings'],
} as const;

const responses = { 200: ME_VIEW, ...errorResponses, 400: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD };

export interface MeRouteDeps extends AuthRouteDeps {
  /** Where uploaded bytes go. Absent — no store is built yet — U1 and U2 answer 503. */
  store?: ObjectStore;
}

export function registerMeRoutes(app: FastifyInstance, deps: MeRouteDeps): void {
  const { signedIn, clearCookies } = guards(deps);
  /** The row as it now is, or 401 when the account is gone (it cannot pass 0221, so rarely). */
  const answer = (me: MeView | null, reply: Parameters<typeof fail>[0]) =>
    me === null ? fail(reply, 401, 'session_revoked') : reply.code(200).send(me);

  // B1, with the caller's place on the moderators list (`isListedModerator`, app_is_listed_moderator(), 0346) beside
  // `isModerator`, which is this sign-in's step-up: a client draws the moderators' tab from the database's list, as
  // the website's /admin gate reads moderatorStanding in-process — not from a list of numbers of its own (V4, the
  // phone lane). Here and not in MeView: the writes that answer the view are not asked it, and the site builds its
  // own views of MeView.
  app.get('/api/v1/me', { schema: { response: responses } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return answer(await withActor(r.tx, r.actor, async (tx) => {
      const me = await readMe(tx);
      return me && { ...me, isListedModerator: (await moderatorStanding(tx)) !== 'none' };
    }), reply);
  });

  // B2
  app.patch('/api/v1/me', {
    // BEFORE validation, because validation coerces: `isAvailable: null` became `false`,
    // and a client sending null to mean "leave it" went unavailable (mokawlon-a0, 14).
    preValidation: async (req, reply) => {
      const c = (req.body as { contractor?: { isAvailable?: unknown } } | undefined)?.contractor;
      if (c && typeof c === 'object' && 'isAvailable' in c && c.isAvailable === null) {
        return fail(reply, 400, 'invalid', { field: 'isAvailable' });
      }
    },
    schema: {
      body: {
        type: 'object', additionalProperties: false, minProperties: 1,
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 120 },
          cityId: nint(1, 32767),
          aboutMe: str(2000),
          locale: { type: 'string', enum: ['ar', 'en'] },
          contractor: {
            type: 'object', additionalProperties: false, minProperties: 1,
            properties: {
              isAvailable: { type: 'boolean' },
              hourlyRateMinor: nint(0, 10_000_000_000),
              hourlyRateText: nstr(40),
              contactPhone: PHONE_INPUT,
              whatsappPhone: PHONE_INPUT,
              website: nstr(300),
              teamSize: nint(0, 32_767),
              foundedYear: nint(1900, 2200),
              travelRadiusKm: nint(0, 2000),
              minProjectValue: nint(0, Number.MAX_SAFE_INTEGER),
              maxProjectValue: nint(0, Number.MAX_SAFE_INTEGER),
            },
          },
        },
      },
      response: responses,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    // The min/max pair is checked in core, against the stored row (mokawlon-a0, 14).
    const patch = req.body as ProfilePatch;
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const done = await updateMe(tx, patch);
      // A refusal is answered without writing: the transaction is rolled back by throwing.
      if (done.outcome !== 'updated') throw new Refused(done);
      return readMe(tx);
    }).catch((err: unknown) => (err instanceof Refused ? err.outcome : Promise.reject(err)));
    if (out !== null && 'outcome' in out) {
      if (out.outcome === 'invalid') return fail(reply, 400, 'invalid', { field: out.field });
      return fail(reply, 409, 'conflict', { reason: 'not_a_contractor' });
    }
    return answer(out, reply);
  });

  // B3
  app.put('/api/v1/me/services', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['tradeIds'],
        properties: {
          tradeIds: { type: 'array', maxItems: 20, uniqueItems: true, items: { type: 'integer', minimum: 1, maximum: 32767 } },
        },
      },
      response: responses,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { tradeIds } = req.body as { tradeIds: number[] };
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const done = await setServices(tx, tradeIds);
      if (done.outcome !== 'updated') throw new Refused(done);
      return readMe(tx);
    }).catch((err: unknown) => (err instanceof Refused ? err.outcome : Promise.reject(err)));
    if (out !== null && 'outcome' in out) {
      if (out.outcome === 'unknown_trade') return fail(reply, 400, 'invalid', { field: 'tradeIds' });
      // 0575 (legal issue 19): a trade the app no longer offers («عامل»), as the project and ad doors name it.
      if (out.outcome === 'trade_retired') return fail(reply, 409, 'conflict', { reason: 'trade_retired', field: 'tradeIds' });
      return fail(reply, 409, 'conflict', { reason: 'not_a_contractor' });
    }
    return answer(out, reply);
  });

  // B2's picture (0235). A SEPARATE ROUTE, not a field on PATCH /me, and the plan's §5 puts
  // `imageUrl` in ProfilePatch: PATCH writes columns the app role may write, and this one it
  // may not — `accounts.image_url` is locked, and `account_photo_set` is its only door. Two
  // different kinds of write do not belong behind one handler.
  //
  // The body is an UPLOAD ID, never a URL. See the core function for what a client-supplied
  // URL would let anybody put on the directory.
  app.put('/api/v1/me/photo', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['uploadId'],
        properties: { uploadId: { type: 'string', pattern: UUID_PATTERN } },
      },
      response: responses,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { uploadId } = req.body as { uploadId: string };
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const set = await setPhoto(tx, uploadId);
      // The row as it now is, read in the SAME transaction, so a client never renders its
      // own guess of what was saved.
      return set.outcome === 'done' ? { set, me: await readMe(tx) } : { set, me: null };
    });
    if (out.set.outcome === 'unknown') return fail(reply, 404, 'not_found');
    // Theirs, but U2 has not confirmed it yet: a 409 they can act on by completing the
    // upload, not a 404 that says the id is wrong.
    if (out.set.outcome === 'not_ready') return fail(reply, 409, 'conflict', { reason: 'upload_not_complete' });
    return answer(out.me, reply);
  });

  app.delete('/api/v1/me/photo', { schema: { response: responses } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return answer(await withActor(r.tx, r.actor, async (tx) => {
      await clearPhoto(tx);
      return readMe(tx);
    }), reply);
  });

  // B4/B5 — the portfolio: past work, from pictures the caller uploaded (0237). A GET as
  // well, which the plan does not list: the owner's own list includes hidden rows, and a
  // client cannot offer to delete a row whose id it has no way to learn.
  const PORTFOLIO_ITEM = {
    type: 'object',
    properties: {
      id: { type: 'string' }, title: { type: 'string' }, note: { type: 'string' },
      imageUrl: { type: 'string' }, photos: { type: 'array', items: { type: 'string' } },
      // The owner's own list only: each picture with the upload behind it, for B6 (0368). `uploadId` null is the
      // migration's picture, which an edit keeps as `{keep: url}`.
      gallery: {
        type: 'array',
        items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] },
      },
      cityId: { type: ['integer', 'null'] },
      completedOn: { type: ['string', 'null'] }, projectValue: { type: ['integer', 'null'] },
      isHidden: { type: 'boolean' }, addedAt: { type: 'string' },
    },
    required: ['id', 'title', 'note', 'imageUrl', 'photos', 'gallery', 'isHidden', 'addedAt'],
  } as const;
  const PORTFOLIO_PAGE = {
    type: 'object', properties: { items: { type: 'array', items: PORTFOLIO_ITEM } }, required: ['items'],
  } as const;

  app.get('/api/v1/me/portfolio', {
    schema: { response: { 200: PORTFOLIO_PAGE, ...errorResponses } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const items = await withActor(r.tx, r.actor, (tx) => readPortfolio(tx));
    return reply.code(200).send({ items });
  });

  app.post('/api/v1/me/portfolio', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['uploadIds'],
        properties: {
          // Ten is the database's rule too (0237). The schema says it here so a caller that
          // sends eleven is told which field is wrong rather than getting an outcome code.
          uploadIds: {
            type: 'array', minItems: 1, maxItems: 10, uniqueItems: true,
            items: { type: 'string', pattern: UUID_PATTERN },
          },
          title: str(200),
          note: str(2000),
          cityId: nint(1, 32767),
          // A date, not a timestamp: a project was finished on a day.
          completedOn: { type: ['string', 'null'], pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
          projectValue: nint(0, Number.MAX_SAFE_INTEGER),
        },
      },
      response: {
        200: { type: 'object', properties: { added: { type: 'integer' } }, required: ['added'] },
        ...errorResponses, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const body = req.body as PortfolioAdd;
    const out = await withActor(r.tx, r.actor, (tx) => addPortfolio(tx, body));
    switch (out.outcome) {
      case 'added': return reply.code(200).send({ added: out.added });
      case 'not_a_contractor': return fail(reply, 409, 'conflict', { reason: 'not_a_contractor' });
      // The cap is a limit on what may exist, not a malformed request: 422, with the number.
      case 'too_many': return fail(reply, 422, 'too_many_projects', { field: 'uploadIds' });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: 'uploadIds' });
      // `uniqueItems` answers a repeat first (400); the door names it too (0367), for any caller the schema misses.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: 'uploadIds' });
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city' });
      // A picture already in this portfolio. `uniqueItems` covers one call; the second call
      // is the one people make, and it was a 500 until 0238 (mokawlon-a0, 19d).
      case 'already_used': return fail(reply, 409, 'conflict', { reason: 'already_used' });
      // One answer for a picture that is not the caller's and one that was never finished:
      // the id came from this client's own upload, so it knows which of its ids it sent.
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo' });
    }
  });

  // B6 (GALLERY-EDIT, owner 6 Nov; 0368) — a published project's pictures, replaced by one ordered list: the first
  // the cover, each `{uploadId}` or, for the migration's picture, `{keep: url}` (photo-schema.ts, 0302's shape). What
  // the list drops is let go in the same call. Not the caller's project is 404, as B5.
  app.put('/api/v1/me/portfolio/:id/photos', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: {
        type: 'object', additionalProperties: false, required: ['photos'],
        properties: { photos: { ...photosSchema(10), minItems: 1 } },
      },
      response: {
        200: { type: 'object', properties: { photos: { type: 'integer' } }, required: ['photos'] },
        ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { photos } = req.body as { photos: DraftPhoto[] };
    const out = await withActor(r.tx, r.actor, (tx) => setPortfolioPhotos(tx, id, photos));
    switch (out.outcome) {
      case 'set': return reply.code(200).send({ photos: out.photos });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: 'photos' });
      // `uniqueItems` compares spellings; the door compares uuids, so a repeat in capitals lands here.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: 'photos' });
      case 'already_used': return fail(reply, 409, 'conflict', { reason: 'already_used', field: 'photos' });
      // Reopen the form: a keep this project no longer holds that way, or an uploaded picture sent as an address.
      case 'photo_gone': return fail(reply, 409, 'conflict', { reason: 'photo_gone', field: 'photos' });
      case 'photo_has_upload': return fail(reply, 409, 'conflict', { reason: 'photo_has_upload', field: 'photos' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: 'photos' });
    }
  });

  app.delete('/api/v1/me/portfolio/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      response: { 204: { type: 'null' }, ...errorResponses, 404: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => removePortfolio(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });

  // BE — send a code to the typed number. The code's hash is stored and the meters are
  // charged in a committed transaction BEFORE the message goes, so a failed send cannot
  // be retried faster than the cooldown (for a tester number, see `issueCode`: the first
  // transaction is rolled back and only the second is kept).
  app.post('/api/v1/me/contact-proof', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['kind'], properties: { kind: KIND } },
      response: {
        200: { type: 'object', properties: { expiresInSeconds: { type: 'integer' } }, required: ['expiresInSeconds'] },
        ...errorResponses, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind } = req.body as { kind: ContactKind };
    // A fixed code only when a TESTER ACCOUNT asks, and it is the CALLER'S OWN (the opus review of ce27d90cb:
    // MEDIUM-1, then LOW-2 of 8bf2f6d04). Keyed on the number, an account that is not a tester's could type a tester
    // number and turn every wrong answer at verify into an unmetered guess at that tester's SIGN-IN code (A2 meters a
    // tester's guesses, `otp_demo`; this door does not); and a tester account could do the same to another tester's.
    // With the caller's own code there is nothing to learn: the caller already holds it. Any other caller, or a number
    // that is not a tester number, takes the ordinary path: a fresh code, sent to the number.
    const callerPhone = await withActor(r.tx, r.actor, (tx) => myLoginPhone(tx));
    const callerCode = callerPhone === null ? undefined : r.auth.cfg.demoCodes.get(callerPhone);
    const fixedFor = (phone: string) => (callerCode !== undefined && r.auth.cfg.demoCodes.has(phone) ? callerCode : undefined);
    let issued;
    try {
      issued = await issueCode(fixedFor, (code, picked) => withActor(r.tx, r.actor, async (tx) => {
        const o = await requestContactProof(tx, kind, proofHash(r.auth.cfg.pepper, r.actor.accountId, kind, code));
        if (o.outcome === 'sent') picked(o.phone);
        return o;
      }));
    } catch (e) {
      if (e instanceof NumberMoved) return fail(reply, 409, 'conflict', { reason: 'number_changed' });
      throw e;
    }
    const { out, send } = issued;
    switch (out.outcome) {
      case 'sent':
        if (send !== null) {
          try {
            await r.auth.sender.send(out.phone, send, 'whatsapp', 'contact_proof');
          } catch {
            return fail(reply, 502, 'send_failed');
          }
        }
        // The number is the caller's own and not echoed: the screen already shows it.
        return reply.code(200).send({ expiresInSeconds: PROOF_TTL_SECONDS });
      case 'cooldown':
        reply.header('retry-after', String(out.retryAfterSeconds));
        return fail(reply, 429, 'cooldown', { retryAfterSeconds: out.retryAfterSeconds });
      case 'daily_limit': return fail(reply, 429, 'daily_limit');
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // BE — check the code; the number is proved, and the contractor page shows it.
  app.post('/api/v1/me/contact-proof/verify', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['kind', 'code'],
        properties: { kind: KIND, code: { type: 'string', pattern: '^[0-9]{6}$' } },
      },
      response: responses,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind, code } = req.body as { kind: ContactKind; code: string };
    // Two transactions, not one: a wrong code's counted attempt must COMMIT, and the view
    // afterwards is read as it now is.
    const out = await withActor(r.tx, r.actor, (tx) =>
      verifyContactProof(tx, kind, proofHash(r.auth.cfg.pepper, r.actor.accountId, kind, code)));
    if (out.outcome === 'wrong_code') return fail(reply, 400, 'wrong_code', { attemptsRemaining: out.attemptsRemaining });
    if (out.outcome === 'too_many_attempts') return fail(reply, 429, 'too_many_attempts');
    if (out.outcome !== 'proved') return fail(reply, 400, out.outcome);
    return answer(await withActor(r.tx, r.actor, (tx) => readMe(tx)), reply);
  });

  // BG: a code to the account's OWN login number, before B6 will delete anything.
  app.post('/api/v1/me/delete-code', {
    schema: {
      response: {
        200: { type: 'object', properties: { expiresInSeconds: { type: 'integer' } }, required: ['expiresInSeconds'] },
        ...errorResponses, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    // The login number, the account's own: a tester login number gets its fixed code, as at sign-in. The number is
    // the caller's, so only a tester account can ever be given a fixed code here.
    let issued;
    try {
      issued = await issueCode((phone) => r.auth.cfg.demoCodes.get(phone), (code, picked) => withActor(r.tx, r.actor, async (tx) => {
        const o = await requestDeleteCode(tx, deleteCodeHash(r.auth.cfg.pepper, r.actor.accountId, code));
        if (o.outcome === 'sent') picked(o.phone);
        return o;
      }));
    } catch (e) {
      if (e instanceof NumberMoved) return fail(reply, 409, 'conflict', { reason: 'number_changed' });
      throw e;
    }
    const { out, send } = issued;
    switch (out.outcome) {
      case 'sent':
        if (send !== null) {
          try {
            await r.auth.sender.send(out.phone, send, 'whatsapp', 'account_delete');
          } catch {
            return fail(reply, 502, 'send_failed');
          }
        }
        return reply.code(200).send({ expiresInSeconds: PROOF_TTL_SECONDS });
      case 'cooldown':
        reply.header('retry-after', String(out.retryAfterSeconds));
        return fail(reply, 429, 'cooldown', { retryAfterSeconds: out.retryAfterSeconds });
      case 'daily_limit': return fail(reply, 429, 'daily_limit');
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // B6. A SOFT delete (0210), and only with the code (BG, 0224). A wrong code is counted,
  // commits, and leaves the person signed in; the right one ends every sign-in inside the
  // delete, and only then are a browser's cookies cleared.
  app.delete('/api/v1/me', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['code'],
        properties: { code: { type: 'string', pattern: '^[0-9]{6}$' } },
      },
      response: {
        200: { type: 'object', properties: { done: { type: 'boolean' } }, required: ['done'] },
        ...errorResponses, 400: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { code } = req.body as { code: string };
    const out = await withActor(r.tx, r.actor, (tx) => deleteMe(tx, deleteCodeHash(r.auth.cfg.pepper, r.actor.accountId, code)));
    if (out.outcome === 'wrong_code') return fail(reply, 400, 'wrong_code', { attemptsRemaining: out.attemptsRemaining });
    if (out.outcome === 'too_many_attempts') return fail(reply, 429, 'too_many_attempts');
    if (out.outcome !== 'deleted') return fail(reply, 400, out.outcome);
    clearCookies(req, reply, r.auth);
    return reply.code(200).send({ done: true });
  });

  // Legal issue 28-a (0577): a copy of the caller's own data, which the data law gives a person the right to take. A POST,
  // not a GET: every copy is recorded, and a GET is a read a proxy or a prefetch may repeat. The database decides what is
  // the caller's; the copy's shape is its own (`additionalProperties`), so this route can never drop a section it does
  // not know.
  app.post('/api/v1/me/data-copy', {
    schema: {
      response: {
        200: { type: 'object', properties: { copy: { type: 'object', additionalProperties: true } }, required: ['copy'] },
        ...errorResponses, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, (tx) => myDataCopy(tx));
    if (out.outcome === 'too_soon') {
      reply.header('retry-after', String(out.retryAfterSeconds));
      return fail(reply, 429, 'too_soon', { retryAfterSeconds: out.retryAfterSeconds });
    }
    // Never cached: it is one person's data.
    reply.header('cache-control', 'no-store');
    return reply.code(200).send({ copy: out.copy });
  });

  // Legal issue 28-a, batch B (0578): a code to the account's login number and one to the new number, sent together; the
  // change lands only with both (`/confirm`). A tester account (DEMO_ACCOUNTS) is given its OWN fixed code for its login
  // number, as the deletion code is, and for a new number only when that is a tester number too, as the contact proof is
  // (`issueCode`'s rule: a fixed code only to a caller who already holds it). Any other number gets a fresh code by WhatsApp.
  // The login number is read and the codes are issued in ONE transaction: if the number the database locks is not the one
  // the codes were chosen for, the transaction rolls back and nothing is kept (409 number_changed).
  app.post('/api/v1/me/phone-change', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['newPhone'],
        properties: { newPhone: { type: 'string', minLength: 1, maxLength: 32 } },
      },
      response: {
        200: {
          type: 'object', properties: { expiresInSeconds: { type: 'integer' }, newPhone: { type: 'string' } },
          required: ['expiresInSeconds', 'newPhone'],
        },
        ...errorResponses, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { newPhone: typed } = req.body as { newPhone: string };
    const demo = r.auth.cfg.demoCodes;
    let issued;
    try {
      issued = await withActor(r.tx, r.actor, async (tx) => {
        const newPhone = await normalisePhone(tx, typed);
        if (newPhone === null) return null;
        const loginPhone = await myLoginPhone(tx);
        const testerCode = loginPhone === null ? undefined : demo.get(loginPhone);
        const oldCode = testerCode ?? newCode();
        const newSideCode = testerCode !== undefined && demo.has(newPhone) ? testerCode : newCode();
        const out = await requestPhoneChange(tx, newPhone,
          phoneChangeHash(r.auth.cfg.pepper, r.actor.accountId, 'old', oldCode),
          phoneChangeHash(r.auth.cfg.pepper, r.actor.accountId, 'new', newSideCode));
        if (out.outcome === 'sent' && out.oldPhone !== loginPhone) throw new NumberMoved();
        return {
          out,
          sendOld: testerCode === undefined ? oldCode : null,
          sendNew: newSideCode === testerCode ? null : newSideCode,
        };
      });
    } catch (e) {
      if (e instanceof NumberMoved) return fail(reply, 409, 'conflict', { reason: 'number_changed' });
      throw e;
    }
    if (issued === null) return fail(reply, 400, 'invalid', { field: 'newPhone' });
    const { out, sendOld, sendNew } = issued;
    switch (out.outcome) {
      case 'sent':
        try {
          if (sendOld !== null) await r.auth.sender.send(out.oldPhone, sendOld, 'whatsapp', 'phone_change_old');
          if (sendNew !== null) await r.auth.sender.send(out.newPhone, sendNew, 'whatsapp', 'phone_change_new');
        } catch {
          return fail(reply, 502, 'send_failed');
        }
        // The new number as it is stored, so the screen says where the second code went; the login number is the caller's own.
        return reply.code(200).send({ expiresInSeconds: PROOF_TTL_SECONDS, newPhone: out.newPhone });
      case 'cooldown':
        reply.header('retry-after', String(out.retryAfterSeconds));
        return fail(reply, 429, 'cooldown', { retryAfterSeconds: out.retryAfterSeconds });
      case 'daily_limit': return fail(reply, 429, 'daily_limit');
      default: return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  // Both codes, or nothing. A wrong pair is counted and commits, and leaves the number as it was; the right pair changes it,
  // ends every OTHER sign-in of the account (this one stays), and answers the account as it now is.
  app.post('/api/v1/me/phone-change/confirm', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['oldCode', 'newCode'],
        properties: {
          oldCode: { type: 'string', pattern: '^[0-9]{6}$' },
          newCode: { type: 'string', pattern: '^[0-9]{6}$' },
        },
      },
      response: responses,
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { oldCode, newCode: newSideCode } = req.body as { oldCode: string; newCode: string };
    const out = await withActor(r.tx, r.actor, (tx) => confirmPhoneChange(tx,
      phoneChangeHash(r.auth.cfg.pepper, r.actor.accountId, 'old', oldCode),
      phoneChangeHash(r.auth.cfg.pepper, r.actor.accountId, 'new', newSideCode)));
    if (out.outcome === 'wrong_code') return fail(reply, 400, 'wrong_code', { attemptsRemaining: out.attemptsRemaining });
    if (out.outcome === 'too_many_attempts') return fail(reply, 429, 'too_many_attempts');
    if (out.outcome === 'phone_taken') return fail(reply, 409, 'conflict', { reason: 'phone_taken' });
    if (out.outcome !== 'changed') return fail(reply, 400, out.outcome);
    return answer(await withActor(r.tx, r.actor, (tx) => readMe(tx)), reply);
  });

  // U1. The key is the DATABASE's (0230); the store signs a PUT for that key and nothing
  // else, so a client cannot choose where its bytes land.
  app.post('/api/v1/uploads/sign', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['kind', 'contentType', 'bytes'],
        properties: {
          kind: { type: 'string', enum: ['public_image', 'verification_doc', 'chat_image'] },
          contentType: { type: 'string', maxLength: 100 },
          bytes: { type: 'integer', minimum: 1, maximum: 8388608 },
          // A photo's two smaller sizes, in the full size's type (0295): both or neither.
          rungs: {
            type: 'object', additionalProperties: false, required: ['medium', 'small'],
            properties: {
              medium: { type: 'integer', minimum: 1, maximum: 8388608 },
              small: { type: 'integer', minimum: 1, maximum: 8388608 },
            },
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            upload: {
              type: 'object',
              properties: {
                url: { type: 'string' },
                headers: { type: 'object', additionalProperties: { type: 'string' } },
                expiresInSeconds: { type: 'integer' },
              },
            },
            // Declared, or the serializer drops it: one signed PUT per smaller size (0295).
            rungs: {
              type: 'object',
              properties: {
                medium: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  headers: { type: 'object', additionalProperties: { type: 'string' } },
                  expiresInSeconds: { type: 'integer' },
                },
              },
                small: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  headers: { type: 'object', additionalProperties: { type: 'string' } },
                  expiresInSeconds: { type: 'integer' },
                },
              },
              },
            },
          },
          required: ['id', 'upload'],
        },
        ...errorResponses, 400: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 413: ERROR_WITH_FIELD, 415: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    if (!deps.store) return fail(reply, 503, 'not_configured');
    const body = req.body as { kind: UploadKind; contentType: string; bytes: number; rungs?: RungBytes };
    const out = await withActor(r.tx, r.actor, (tx) => signUpload(tx, body.kind, body.contentType, body.bytes, body.rungs ?? null));
    if (out.outcome === 'unsupported_type') return fail(reply, 415, 'unsupported_type');
    // Sizes for a document, or one size without the other (0295).
    if (out.outcome === 'unsupported_rungs') return fail(reply, 400, 'invalid', { field: 'rungs' });
    if (out.outcome === 'too_large') return fail(reply, 413, 'upload_too_large');
    if (out.outcome === 'daily_limit') return fail(reply, 429, 'daily_limit');
    if (out.outcome !== 'signed') return fail(reply, 503, 'unavailable');
    let upload;
    const rungs: Partial<Record<(typeof RUNGS)[number]['name'], unknown>> = {};
    try {
      const type = body.contentType.toLowerCase();
      upload = await deps.store.signPut(out.objectKey, type, body.bytes);
      // Each smaller size at its key beside the base, in the base's type (0295).
      if (body.rungs) {
        for (const { name, suffix } of RUNGS) {
          rungs[name] = await deps.store.signPut(rungKey(out.objectKey, suffix), type, body.rungs[name]);
        }
      }
    } catch {
      // A store that IS configured and would not sign: a different answer from having no
      // store at all, so a client can tell "retry later" from "this build has no uploads"
      // (mokawlon-a0, 19a). The signature is spent either way; the row goes unused.
      return fail(reply, 503, 'store_unavailable');
    }
    return reply.code(200).send(body.rungs ? { id: out.id, upload, rungs } : { id: out.id, upload });
  });

  // U2. What the STORE has, not what the client says it sent.
  app.post('/api/v1/uploads/:id/complete', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      response: {
        200: {
          type: 'object',
          properties: { done: { type: 'boolean' }, url: { type: ['string', 'null'] } },
          required: ['done'],
        },
        ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const store = deps.store;
    if (!store) return fail(reply, 503, 'not_configured');
    const { id } = req.params as { id: string };
    // The keys are read under the caller's own row (0230), so this cannot HEAD anybody else's.
    const keys = await withActor(r.tx, r.actor, (tx) => uploadKeys(tx, id));
    // Asking is charged, because asking costs the store two calls (0234).
    if (keys === 'daily_limit') return fail(reply, 429, 'daily_limit');
    if (keys === 'unknown') return fail(reply, 404, 'not_found');
    // WHERE TO LOOK, and this is the retry path: U2 may be called again after the move
    // succeeded and this process died before the row was promoted. The bytes are then at the
    // public address and gone from `incoming/`, which is not "nothing uploaded" — it is the
    // same upload, one step further on. So a public image is looked for in both places, its
    // own private key first.
    let object = null, movedAlready = false;
    try {
      object = await store.head(keys.objectKey);
      if (object === null && keys.publicKey !== null) {
        object = await store.head(keys.publicKey);
        movedAlready = object !== null;
      }
    } catch {
      return fail(reply, 503, 'store_unavailable');
    }
    // Nothing there: the client has not sent the bytes, or the store refused them.
    if (object === null) return fail(reply, 409, 'conflict', { reason: 'nothing_uploaded' });
    // THE MEDIA TYPE, WITHOUT ITS PARAMETERS: a store that echoes `image/webp; charset=utf-8`
    // would otherwise never match the signature, and that upload could never complete
    // (mokawlon-a0, 19a).
    const seen = object.contentType.split(';')[0].trim().toLowerCase();
    // EVERY SIZE OF A PHOTO (0295), each looked for where it was signed and — the retry path
    // again — where it may already have been moved, and each compared with its signature BEFORE
    // anything moves. A size in neither place is a photo not yet uploaded.
    const rungsSeen: Partial<RungBytes> = {};
    const rungMoves: { from: string; to: string }[] = [];
    if (keys.rungs) {
      for (const { name, suffix } of RUNGS) {
        const from = rungKey(keys.objectKey, suffix);
        const to = keys.publicKey === null ? null : rungKey(keys.publicKey, suffix);
        let found = null, moved = false;
        try {
          found = await store.head(from);
          if (found === null && to !== null) { found = await store.head(to); moved = found !== null; }
        } catch {
          return fail(reply, 503, 'store_unavailable');
        }
        if (found === null) return fail(reply, 409, 'conflict', { reason: 'nothing_uploaded' });
        const type = found.contentType.split(';')[0].trim().toLowerCase();
        if (found.bytes !== keys.rungs[name] || type !== keys.contentType) {
          return fail(reply, 409, 'conflict', { reason: 'not_what_was_signed' });
        }
        rungsSeen[name] = found.bytes;
        if (!moved && to !== null) rungMoves.push({ from, to });
      }
    }
    // THE ORDER IS THE WHOLE OF IT (0233): the bytes reach the public address only after the
    // store's own numbers have been compared with the signature, and a refusal moves nothing,
    // so an unchecked object is never served. The check is `completeUpload`'s, and it is
    // therefore made twice — once here so nothing moves, or is settled (59d), on a mismatch,
    // and once in the database, which is the one that decides.
    if (!movedAlready) {
      if (object.bytes !== keys.bytes || seen !== keys.contentType) {
        return fail(reply, 409, 'conflict', { reason: 'not_what_was_signed' });
      }
    }
    // THE SMALLER SIZES FIRST, THE FULL ONE LAST (0295): the full size at its public address
    // then means every size got there before it — which is what the retry above relies on when
    // it finds the full size already moved.
    try {
      // With the type that was signed and just checked — the store sets nothing else (59c-1).
      for (const m of rungMoves) await store.move(m.from, m.to, keys.contentType);
      if (keys.publicKey !== null && !movedAlready) await store.move(keys.objectKey, keys.publicKey, keys.contentType);
      // A PRIVATE upload is completed where it was signed, so no move reaches it: its metadata is
      // replaced in place instead, by the same rule, before the row says it is done (59d).
      if (keys.publicKey === null) await store.settle(keys.objectKey, keys.contentType);
    } catch {
      return fail(reply, 503, 'store_unavailable');
    }
    const landed = keys.publicKey ?? keys.objectKey;
    const seenRungs: RungBytes | null = keys.rungs ? { medium: rungsSeen.medium!, small: rungsSeen.small! } : null;
    const out = await withActor(r.tx, r.actor, (tx) =>
      completeUpload(tx, id, object.bytes, seen, keys.publicKey === null ? null : store.publicUrl(landed), seenRungs));
    if (out.outcome === 'unknown') return fail(reply, 404, 'not_found');
    // Not what the signature promised: the row stays unfinished, and the WORKER sweeps both
    // — object first, then row — an hour later (0231). The store deletes nothing on its own.
    if (out.outcome !== 'done') return fail(reply, 409, 'conflict', { reason: 'not_what_was_signed' });
    return reply.code(200).send({ done: true, url: out.url });
  });
}

const KIND = { type: 'string', enum: ['contact', 'whatsapp'] } as const;
/** How long a proof code lives: 0222's `expires_at`. */
const PROOF_TTL_SECONDS = 300;

/** Thrown inside an issue's transaction to roll it back: the number the database picked is a tester number. */
class TesterNumber extends Error {
  readonly phone: string;
  constructor(phone: string) { super('the number is a tester number'); this.name = 'TesterNumber'; this.phone = phone; }
}
/** The database picked another number on the second issue than on the first: nothing was kept. */
export class NumberMoved extends Error {
  constructor() { super('the number moved between the two issues'); this.name = 'NumberMoved'; }
}

/**
 * Issues a code for a number the DATABASE picks (the contact number of a kind, or the login number) and says which code
 * to send, or null when none is sent. A number `fixedFor` gives a code is a tester number: that code is issued and
 * nothing is sent, as A1 does for signing in (the owner, 28 Nov 2026: «the code is static … no need for actual message
 * sending»; 2 Dec 2026: the contact proof and the deletion code too). Each route says WHICH code (`fixedFor`): the
 * deletion code, the login number's own; the contact proof, the calling tester account's own. The number is known only
 * once the issue has run, so the first issue runs with a fresh code; when it picked a tester number its transaction is
 * rolled back — its hash, its cooldown and its meters with it — and the code is issued again with the fixed code, kept
 * only if the database picks the same number again. Any other number takes the one transaction it always took.
 */
export async function issueCode<T extends { outcome: string; phone?: string }>(
  fixedFor: (phone: string) => string | undefined,
  issue: (code: string, picked: (phone: string) => void) => Promise<T>,
): Promise<{ out: T; send: string | null }> {
  const fresh = newCode();
  try {
    const out = await issue(fresh, (phone) => { if (fixedFor(phone) !== undefined) throw new TesterNumber(phone); });
    return { out, send: fresh };
  } catch (e) {
    if (!(e instanceof TesterNumber)) throw e;
    const out = await issue(fixedFor(e.phone)!, (phone) => { if (phone !== e.phone) throw new NumberMoved(); });
    return { out, send: null };
  }
}

/** A refusal carried out of the transaction, so the transaction rolls back rather than commits half. */
class Refused extends Error {
  readonly outcome: { outcome: string; field?: string };
  constructor(outcome: { outcome: string; field?: string }) {
    super(outcome.outcome);
    this.outcome = outcome;
  }
}
