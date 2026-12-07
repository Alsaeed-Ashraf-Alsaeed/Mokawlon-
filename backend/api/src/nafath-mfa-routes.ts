// منصة مقاولون — نفاذ in the app over HTTP (migration 0483). All three are the signed-in caller's own:
//   POST /api/v1/nafath/mfa/start {nationalId}  -> {id, random, expiresAt, status}   the number to pick in تطبيق نفاذ
//   GET  /api/v1/nafath/mfa/current             -> {attempt: … | null}              a live attempt, to resume on
//   GET  /api/v1/nafath/mfa/:id                 -> {id, random, expiresAt, status}   asked every few seconds
// The national id goes one way: in, keyed (NAFATH_HMAC_KEY) and sealed (NID_ENC_KEY) for the status call, and
// erased when the attempt closes. No answer, error or log line carries it. Elm is asked with no database
// connection held. `status`: waiting · binding (approved, the badge follows in a moment) · verified · rejected ·
// expired · error · identity_taken · identity_mismatch.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { identityHmac } from '../../core/src/nafath.ts';
import {
  currentNafathMfa, failNafathMfa, nationalIdLooksValid, pollNafathMfa, recordNafathMfa, reserveNafathMfa, settleNafathMfa,
  type NafathMfaView,
} from '../../core/src/nafath-mfa.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { MfaProviderError, type NafathMfaProvider } from './nafath-mfa-provider.ts';
import { NAFATH_AAD } from './nafath-routes.ts';
import { openSecret, sealSecret } from './totp.ts';

export interface NafathMfaRouteDeps extends AuthRouteDeps {
  nafathMfa?: NafathMfaProvider | null;
  nafathHmacKey?: Buffer | null;
  nidKey?: Buffer | null;
}

export const NAFATH_MFA_VIEW = {
  type: 'object', additionalProperties: false,
  properties: {
    id: { type: 'string' }, random: { type: 'string' }, expiresAt: { type: 'string' },
    status: { type: 'string', enum: ['waiting', 'binding', 'verified', 'rejected', 'expired', 'error', 'identity_taken', 'identity_mismatch'] },
  },
  required: ['id', 'random', 'expiresAt', 'status'],
} as const;
const UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
const send = (reply: { code(n: number): { header(k: string, v: string): { send(b: unknown): unknown } } }, view: NafathMfaView) =>
  reply.code(200).header('cache-control', 'private, no-store').send(view);

export function registerNafathMfaRoutes(app: FastifyInstance, deps: NafathMfaRouteDeps): void {
  const { signedIn } = guards(deps);
  const ready = () => (deps.nafathMfa && deps.nafathHmacKey && deps.nidKey
    ? { provider: deps.nafathMfa, hmacKey: deps.nafathHmacKey, nidKey: deps.nidKey } : null);
  const report = (message: string) => deps.report?.('nafath', message);

  app.post('/api/v1/nafath/mfa/start', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['nationalId'],
        properties: { nationalId: { type: 'string', pattern: '^[1234569][0-9]{9}$' } } },
      response: { 200: NAFATH_MFA_VIEW, ...errorResponses },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const ok = ready(); if (!ok) return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    const { nationalId } = req.body as { nationalId: string };
    if (!nationalIdLooksValid(nationalId)) return fail(reply, 400, 'invalid_national_id');
    const hmac = identityHmac(ok.hmacKey, nationalId);
    const reserved = await withActor(r.tx, r.actor, (tx) => reserveNafathMfa(tx, hmac, ok.provider.meters));
    if ('refused' in reserved) {
      switch (reserved.refused) {
        case 'already_verified': return fail(reply, 409, 'already_verified');
        case 'identity_mismatch': return fail(reply, 409, 'identity_mismatch');
        default: reply.header('retry-after', '3600'); return fail(reply, 429, 'too_many_attempts');
      }
    }
    if ('resume' in reserved) return send(reply, reserved.resume);
    let asked;
    try { asked = await ok.provider.request({ requestId: reserved.id, nationalId }); }
    catch (e) {
      const problem = e instanceof MfaProviderError ? e.problem : 'unavailable';
      report(`نفاذ request failed: ${e instanceof MfaProviderError ? e.message : 'an unexpected error'}`);
      if (problem === 'pending') return fail(reply, 409, 'request_pending');
      if (problem === 'refused') return fail(reply, 400, 'nafath_refused');
      return fail(reply, 503, 'provider_unavailable');
    }
    const enc = sealSecret(ok.nidKey, NAFATH_AAD(r.actor.accountId), nationalId);
    const view = await withActor(r.tx, r.actor, (tx) => recordNafathMfa(tx, {
      id: reserved.id, provider: ok.provider.name, transId: asked.transId, random: asked.random, hmac, enc, ip: req.ip }));
    if (!ok.provider.answersAtOnce) return send(reply, view);
    // The server's mock has its word already (a tester id: the owner, 7 Dec 2026, «the test nafath sheets should not
    // apear for test codes»): asked now, the answer is the start's own, and no number is shown that nobody can pick.
    let elm;
    try { elm = await ok.provider.status({ nationalId, transId: asked.transId, random: asked.random }); }
    catch { return send(reply, view); }
    const settled = await withActor(r.tx, r.actor, (tx) => settleNafathMfa(tx, view.id, elm));
    return send(reply, settled ?? view);
  });

  app.get('/api/v1/nafath/mfa/current', {
    schema: { response: { 200: { type: 'object', additionalProperties: false, required: ['attempt'],
      properties: { attempt: { anyOf: [NAFATH_MFA_VIEW, { type: 'null' }] } } }, ...errorResponses } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    if (!ready()) return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    const attempt = await withActor(r.tx, r.actor, (tx) => currentNafathMfa(tx));
    return reply.code(200).header('cache-control', 'private, no-store').send({ attempt });
  });

  app.get('/api/v1/nafath/mfa/:id', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID } } },
      response: { 200: NAFATH_MFA_VIEW, 404: errorResponses[400], ...errorResponses },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const ok = ready(); if (!ok) return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    const { id } = req.params as { id: string };
    const polled = await withActor(r.tx, r.actor, (tx) => pollNafathMfa(tx, id));
    if (!polled) return fail(reply, 404, 'not_found');
    if (!polled.ask) return send(reply, polled.view);
    const nationalId = openSecret(ok.nidKey, NAFATH_AAD(r.actor.accountId), polled.ask.enc);
    if (nationalId === null || polled.ask.provider !== ok.provider.name) {
      // A seal this key cannot open, or an attempt another provider took: nothing can be asked about it.
      report(nationalId === null ? 'an open نفاذ attempt holds a seal NID_ENC_KEY does not open' : 'an open نفاذ attempt was taken by another provider');
      await withActor(r.tx, r.actor, (tx) => failNafathMfa(tx, id));
      const after = await withActor(r.tx, r.actor, (tx) => pollNafathMfa(tx, id));
      return send(reply, after?.view ?? { ...polled.view, status: 'error' });
    }
    let elm;
    try { elm = await ok.provider.status({ nationalId, transId: polled.ask.transId, random: polled.ask.random }); }
    catch (e) {
      // Elm not answering is not the person's failure: still waiting, asked again on the next poll; the sweep ends it in time.
      report(`نفاذ status failed: ${e instanceof MfaProviderError ? e.message : 'an unexpected error'}`);
      return send(reply, polled.view);
    }
    const view = await withActor(r.tx, r.actor, (tx) => settleNafathMfa(tx, id, elm));
    return send(reply, view ?? polled.view);
  });
}
