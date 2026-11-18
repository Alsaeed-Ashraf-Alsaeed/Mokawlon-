// منصة مقاولون — «تحقق الآن» over HTTP (migration 0484; the owner, 18 Nov 2026, first-hand). The signed-in caller's own:
//   POST /api/v1/rega/ad-licence/check {number, propertyType, cityId?, propertyId?}
//        -> {status: valid|not_found|expired|city_mismatch|type_mismatch|in_use, checkId, expiresOn}
//   POST /api/v1/rega/fal/check {number} -> {status: verified|not_found|expired, expiresOn, fal}
//   GET  /api/v1/rega/fal                -> {number, current, expiresOn, lapsed}
// REGA is asked with no database connection held. REGA down is 503 `provider_unavailable`, and the form cannot send
// (the owner: REGA down = publishing blocked). Every answer REGA gives is recorded and tells the person (the door's).
// `in_use` is a valid licence already on another advertisement still standing: recorded as valid, refused at send.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { falOf, recordRegaCheck, takeRegaCheck, type FalView } from '../../core/src/rega.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { RegaProvider } from './rega-provider.ts';

export interface RegaRouteDeps extends AuthRouteDeps {
  rega?: RegaProvider | null;
}

const FAL_VIEW = {
  type: 'object', additionalProperties: false,
  properties: {
    number: { type: ['string', 'null'] }, current: { type: 'boolean' },
    expiresOn: { type: ['string', 'null'] }, lapsed: { type: 'boolean' },
  },
  required: ['number', 'current', 'expiresOn', 'lapsed'],
} as const;

const NUMBER = { type: 'string', pattern: '^[0-9]{1,20}$' } as const;
const noStore = (reply: { header(k: string, v: string): unknown }) => reply.header('cache-control', 'private, no-store');

export function registerRegaRoutes(app: FastifyInstance, deps: RegaRouteDeps): void {
  const { signedIn } = guards(deps);
  const report = (message: string) => deps.report?.('rega', message);

  app.post('/api/v1/rega/ad-licence/check', {
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['number', 'propertyType'],
        properties: {
          number: NUMBER,
          propertyType: { type: 'string', minLength: 1, maxLength: 40 },
          cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
          // The advertisement being edited, so its own licence is not «in use» by itself.
          propertyId: { type: ['string', 'null'], pattern: UUID_PATTERN },
        },
      },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            status: { type: 'string', enum: ['valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'in_use'] },
            checkId: { type: 'string' }, expiresOn: { type: ['string', 'null'] },
          },
          required: ['status', 'checkId', 'expiresOn'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const rega = deps.rega; if (!rega) return fail(reply, 503, 'not_configured', { reason: 'rega' });
    const b = req.body as { number: string; propertyType: string; cityId?: number | null; propertyId?: string | null };
    const cityId = b.cityId ?? null;
    if (!(await withActor(r.tx, r.actor, (tx) => takeRegaCheck(tx, 'ad')))) {
      reply.header('retry-after', '3600'); return fail(reply, 429, 'too_many_attempts');
    }
    let asked;
    try { asked = await rega.adLicence({ number: b.number, propertyType: b.propertyType, cityId }); }
    catch (e) {
      // The error's NAME only: the provider's message is ours today, and a real client's could carry what REGA said.
      report(`REGA ad licence check failed: ${e instanceof Error ? e.name : 'an unexpected error'}`);
      await withActor(r.tx, r.actor, (tx) => recordRegaCheck(tx, {
        kind: 'ad', number: b.number, propertyType: b.propertyType, cityId, outcome: 'unavailable' }));
      return fail(reply, 503, 'provider_unavailable', { reason: 'rega' });
    }
    const out = await withActor(r.tx, r.actor, async (tx) => {
      const checkId = await recordRegaCheck(tx, {
        kind: 'ad', number: b.number, propertyType: b.propertyType, cityId, outcome: asked.answer, expiresOn: asked.expiresOn });
      let inUse = false;
      if (asked.answer === 'valid') {
        const { rows: [u] } = await tx.query('SELECT ad_licence_in_use($1, $2::uuid) AS v', [b.number, b.propertyId ?? null]);
        inUse = u?.v === true;
      }
      return { checkId, inUse };
    });
    noStore(reply);
    return reply.code(200).send({
      status: out.inUse ? 'in_use' : asked.answer, checkId: out.checkId,
      expiresOn: asked.answer === 'valid' ? asked.expiresOn : null,
    });
  });

  app.post('/api/v1/rega/fal/check', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['number'], properties: { number: NUMBER } },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            status: { type: 'string', enum: ['verified', 'not_found', 'expired'] },
            expiresOn: { type: ['string', 'null'] }, fal: FAL_VIEW,
          },
          required: ['status', 'expiresOn', 'fal'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const rega = deps.rega; if (!rega) return fail(reply, 503, 'not_configured', { reason: 'rega' });
    const { number } = req.body as { number: string };
    if (!(await withActor(r.tx, r.actor, (tx) => takeRegaCheck(tx, 'fal')))) {
      reply.header('retry-after', '3600'); return fail(reply, 429, 'too_many_attempts');
    }
    let asked;
    try { asked = await rega.fal({ number }); }
    catch (e) {
      report(`REGA FAL check failed: ${e instanceof Error ? e.name : 'an unexpected error'}`);
      await withActor(r.tx, r.actor, (tx) => recordRegaCheck(tx, { kind: 'fal', number, outcome: 'unavailable' }));
      return fail(reply, 503, 'provider_unavailable', { reason: 'rega' });
    }
    const fal: FalView = await withActor(r.tx, r.actor, async (tx) => {
      await recordRegaCheck(tx, { kind: 'fal', number, outcome: asked.answer, expiresOn: asked.expiresOn });
      return falOf(tx);
    });
    noStore(reply);
    return reply.code(200).send({
      status: asked.answer === 'valid' ? 'verified' : asked.answer,
      expiresOn: asked.answer === 'valid' ? asked.expiresOn : null, fal,
    });
  });

  app.get('/api/v1/rega/fal', {
    schema: { response: { 200: FAL_VIEW, ...errorResponses } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const fal = await withActor(r.tx, r.actor, (tx) => falOf(tx));
    noStore(reply);
    return reply.code(200).send(fal);
  });
}
