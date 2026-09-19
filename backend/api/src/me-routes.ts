// منصة مقاولون — B1-B3: the signed-in account's own row over HTTP (plan §5).
//
//   GET   /api/v1/me            → MeView
//   PATCH /api/v1/me            { name?, cityId?, aboutMe?, locale?, contractor?: {…} } → MeView
//   PUT   /api/v1/me/services   { tradeIds: [≤20, distinct] }                          → MeView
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
import { readMe, setServices, updateMe, type MeView, type ProfilePatch } from '../../core/src/me.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

const str = (max: number) => ({ type: 'string', maxLength: max }) as const;
const nstr = (max: number) => ({ type: ['string', 'null'], maxLength: max }) as const;
const nint = (min: number, max: number) => ({ type: ['integer', 'null'], minimum: min, maximum: max }) as const;
const PHONE_INPUT = { type: ['string', 'null'], maxLength: 32 } as const;

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, field: { type: 'string' }, reason: { type: 'string' } },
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
    nafathVerified: { type: 'boolean' }, emailVerified: { type: 'boolean' }, isModerator: { type: 'boolean' },
    createdAt: { type: 'string' },
    contractor: {
      type: ['object', 'null'],
      properties: {
        isAvailable: { type: 'boolean' }, hourlyRateMinor: { type: ['integer', 'null'] },
        hourlyRateText: { type: ['string', 'null'] }, contactPhone: { type: ['string', 'null'] },
        whatsappPhone: { type: ['string', 'null'] }, website: { type: ['string', 'null'] },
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
  },
  required: ['id', 'name', 'role', 'contractor'],
} as const;

const responses = { 200: ME_VIEW, ...errorResponses, 400: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD };

export function registerMeRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  /** The row as it now is, or 401 when the account is gone (it cannot pass 0221, so rarely). */
  const answer = (me: MeView | null, reply: Parameters<typeof fail>[0]) =>
    me === null ? fail(reply, 401, 'session_revoked') : reply.code(200).send(me);

  // B1
  app.get('/api/v1/me', { schema: { response: responses } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return answer(await withActor(r.tx, r.actor, (tx) => readMe(tx)), reply);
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
      return fail(reply, 409, 'conflict', { reason: 'not_a_contractor' });
    }
    return answer(out, reply);
  });
}

/** A refusal carried out of the transaction, so the transaction rolls back rather than commits half. */
class Refused extends Error {
  readonly outcome: { outcome: string; field?: string };
  constructor(outcome: { outcome: string; field?: string }) {
    super(outcome.outcome);
    this.outcome = outcome;
  }
}
