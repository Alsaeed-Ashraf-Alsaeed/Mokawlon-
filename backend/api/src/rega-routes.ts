// منصة مقاولون — «تحقق الآن» over HTTP (migration 0484; the owner, 18 Nov 2026, first-hand). The signed-in caller's own:
//   POST /api/v1/rega/ad-licence/check {number, propertyType, cityId?, propertyId?}
//        -> {status: valid|not_found|expired|city_mismatch|type_mismatch|not_holder|in_use, checkId, expiresOn}
//   POST /api/v1/rega/fal/check {number} -> {status: verified|not_found|expired|not_holder, expiresOn, fal}
//   GET  /api/v1/rega/fal                -> {number, current, expiresOn, lapsed}
// REGA is asked with no database connection held. REGA down is 503 `provider_unavailable`, and the form cannot send
// (the owner: REGA down = publishing blocked). Every answer REGA gives is recorded and tells the person (the door's).
// `in_use` is a valid licence already on another advertisement still standing: recorded as valid, refused at send.
// THE HOLDER (0559, legal issue 7; the owner, 8 Dec 2026: «can we compare the ids? the nafath id and the rega id?»): a valid
// licence counts only when REGA's holder, by ID number, is the asker. The holder's ID is keyed the way Nafath's identity is
// (NAFATH_HMAC_KEY) and compared with the asker's own (`rega_holder_is_me`): someone else's is `not_holder`, recorded and
// told like any answer; an asker with no Nafath identity is 403 `nafath_required`, nothing recorded; a valid answer naming
// no holder is REGA not answering (503, recorded `unavailable`); no key on this server is 503 `not_configured` `nafath`.
// A licence in a COMPANY's name is accepted without a comparison, FOR NOW (the owner, 8 Dec 2026: «if the ad shows a company
// licence accept always for now … we will check it later»; «if the ad licence is a user check if a company override this
// check»): it is valid like any valid answer, «in use» included, Nafath or not. The mock's valid answers name the asker
// (rega-provider.ts), so they are not compared, except 06 (someone else) and 07 (a company).
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { identityHmac } from '../../core/src/nafath.ts';
import { falOf, holderIsMe, recordRegaCheck, takeRegaCheck, type FalView, type RegaOutcome } from '../../core/src/rega.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { Holder, RegaProvider } from './rega-provider.ts';

export interface RegaRouteDeps extends AuthRouteDeps {
  rega?: RegaProvider | null;
  /** `NAFATH_HMAC_KEY` (0559): keys REGA's holder ID as Nafath's identity is keyed. Null: a holder cannot be compared. */
  nafathHmacKey?: Buffer | null;
}

/** The three ways a valid answer names its holder (rega-provider.ts's `Holder`): exactly one of them, or none is read. */
const HOLDER_KINDS = ['asker', 'id', 'establishment'] as const;

/**
 * 0559: what REGA's answer asks of the asker's identity. Null: nothing (not valid; the mock's «whoever is asking»; or a
 * company's licence, accepted for now); a key: a person's, to compare; `no_holder`: a valid answer that names nobody, more
 * than one, or an empty number (REGA's answer is unusable); `no_key`: this server cannot key it.
 */
function holderKey(asked: { answer: string; holder?: Holder }, key: Buffer | null | undefined): Buffer | null | 'no_holder' | 'no_key' {
  if (asked.answer !== 'valid') return null;
  const h: Record<string, unknown> | null = typeof asked.holder === 'object' && asked.holder !== null ? asked.holder : null;
  const named = h === null ? [] : HOLDER_KINDS.filter((k) => k in h);
  if (h === null || named.length !== 1) return 'no_holder';
  const kind = named[0];
  if (kind === 'asker') return h.asker === true ? null : 'no_holder';
  const value = typeof h[kind] === 'string' ? (h[kind] as string).trim() : '';
  if (value === '') return 'no_holder';
  // A company's licence: accepted without a comparison, for now (the owner, 8 Dec 2026; see the header).
  if (kind === 'establishment') return null;
  if (!key) return 'no_key';
  return identityHmac(key, value);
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
            status: { type: 'string', enum: ['valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'not_holder', 'in_use'] },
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
    const held = holderKey(asked, deps.nafathHmacKey);
    if (held === 'no_holder') {
      report('REGA ad licence check: a valid answer named no holder');
      await withActor(r.tx, r.actor, (tx) => recordRegaCheck(tx, {
        kind: 'ad', number: b.number, propertyType: b.propertyType, cityId, outcome: 'unavailable' }));
      return fail(reply, 503, 'provider_unavailable', { reason: 'rega' });
    }
    if (held === 'no_key') {
      report('NAFATH_HMAC_KEY is not set: a licence holder cannot be compared');
      return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    }
    const out = await withActor(r.tx, r.actor, async (tx) => {
      let outcome: RegaOutcome = asked.answer;
      if (held !== null) {
        const mine = await holderIsMe(tx, held);
        if (mine === null) return null;
        if (!mine) outcome = 'not_holder';
      }
      const checkId = await recordRegaCheck(tx, {
        kind: 'ad', number: b.number, propertyType: b.propertyType, cityId, outcome, expiresOn: asked.expiresOn });
      let inUse = false;
      if (outcome === 'valid') {
        const { rows: [u] } = await tx.query('SELECT ad_licence_in_use($1, $2::uuid) AS v', [b.number, b.propertyId ?? null]);
        inUse = u?.v === true;
      }
      return { checkId, inUse, outcome };
    });
    if (out === null) return fail(reply, 403, 'forbidden', { reason: 'nafath_required' });
    noStore(reply);
    return reply.code(200).send({
      status: out.inUse ? 'in_use' : out.outcome, checkId: out.checkId,
      expiresOn: out.outcome === 'valid' ? asked.expiresOn : null,
    });
  });

  app.post('/api/v1/rega/fal/check', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['number'], properties: { number: NUMBER } },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            status: { type: 'string', enum: ['verified', 'not_found', 'expired', 'not_holder'] },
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
    const held = holderKey(asked, deps.nafathHmacKey);
    if (held === 'no_holder') {
      report('REGA FAL check: a valid answer named no holder');
      await withActor(r.tx, r.actor, (tx) => recordRegaCheck(tx, { kind: 'fal', number, outcome: 'unavailable' }));
      return fail(reply, 503, 'provider_unavailable', { reason: 'rega' });
    }
    if (held === 'no_key') {
      report('NAFATH_HMAC_KEY is not set: a licence holder cannot be compared');
      return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    }
    const out = await withActor(r.tx, r.actor, async (tx) => {
      let outcome: RegaOutcome = asked.answer;
      if (held !== null) {
        const mine = await holderIsMe(tx, held);
        if (mine === null) return null;
        if (!mine) outcome = 'not_holder';
      }
      await recordRegaCheck(tx, { kind: 'fal', number, outcome, expiresOn: asked.expiresOn });
      return { outcome, fal: await falOf(tx) };
    });
    if (out === null) return fail(reply, 403, 'forbidden', { reason: 'nafath_required' });
    noStore(reply);
    return reply.code(200).send({
      status: out.outcome === 'valid' ? 'verified' : out.outcome,
      expiresOn: out.outcome === 'valid' ? asked.expiresOn : null, fal: out.fal,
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
