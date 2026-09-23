// منصة مقاولون — نفاذ over HTTP: T1 start, T2 callback. Batch 50, migration 0293.
//
// T1 is the signed-in caller's: a transaction of their own, an address to send the browser to.
// T2 is the provider's browser coming back with `state` and `code` and no sign-in: the state
// is claimed through the door (consumed first), the code exchanged with the provider, the
// identity keyed and sealed, the transaction settled, and the browser sent to the return page
// with ONE word in the query — never the reason's detail, never the identity. The binding is
// the worker's (`nafath.assert`), so `?nafath=ok` means "verified by the provider; the badge
// follows in seconds": the page reads `nafathVerified` from B1.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { claimNafath, identityHmac, settleNafath, startNafath } from '../../core/src/nafath.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { NafathProvider } from './nafath-provider.ts';
import { sealSecret } from './totp.ts';

export interface NafathRouteDeps extends AuthRouteDeps {
  nafath?: NafathProvider | null;
  /** `NAFATH_HMAC_KEY`: keys the identity's hash. Null: T1 is 503. */
  nafathHmacKey?: Buffer | null;
  /** `NID_ENC_KEY`: seals the identity for the register. Null: T1 is 503. */
  nidKey?: Buffer | null;
}
/** The sealed id's associated data: this account's. */
export const NAFATH_AAD = (accountId: string) => `nafath:${accountId}`;
const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerNafathRoutes(app: FastifyInstance, deps: NafathRouteDeps): void {
  const { signedIn } = guards(deps);
  const anon = { role: 'anon' as const };

  // T1 — start.
  app.post('/api/v1/nafath/start', {
    schema: { response: { 200: { type: 'object', properties: { authorizeUrl: { type: 'string' } }, required: ['authorizeUrl'] }, ...errorResponses, 429: ERROR_ONLY } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const provider = deps.nafath;
    if (!provider || !deps.nafathHmacKey || !deps.nidKey) return fail(reply, 503, 'not_configured', { reason: 'nafath' });
    const out = await withActor(r.tx, r.actor, (tx) => startNafath(tx, provider.name, req.ip));
    if (out === 'rate_limited') { reply.header('retry-after', '3600'); return fail(reply, 429, 'too_many_attempts'); }
    return reply.code(200).send({ authorizeUrl: provider.authorizeUrl(out) });
  });

  // T2 — the callback. Public; one word back, whatever happened.
  app.get('/api/v1/nafath/callback', {
    schema: { querystring: { type: 'object', properties: { state: { type: 'string', maxLength: 200 }, code: { type: 'string', maxLength: 2000 } } }, response: { 302: { type: 'null' }, ...errorResponses } },
  }, async (req, reply) => {
    const provider = deps.nafath;
    const back = (outcome: string) => { const url = new URL(provider?.returnUrl ?? 'https://mokawlon.com/me/nafath'); url.searchParams.set('nafath', outcome); return reply.code(302).header('location', url.toString()).header('cache-control', 'private, no-store').send(); };
    if (!provider || !deps.nafathHmacKey || !deps.nidKey || !deps.tx) return back('not_configured');
    const { state, code } = (req.query ?? {}) as { state?: string; code?: string };
    if (!state || state.length < 16) return back('bad_request');
    const tx = deps.tx;
    const claimed = await withActor(tx, anon, (t) => claimNafath(t, state));
    if (claimed.problem) return back(claimed.problem);
    let claims;
    try { claims = await provider.exchange({ code: code ?? '', nonce: claimed.nonce, accountId: claimed.accountId }); }
    catch { await withActor(tx, anon, (t) => settleNafath(t, state, 'error')); return back('error'); }
    if (claims === null) { await withActor(tx, anon, (t) => settleNafath(t, state, 'bad_code')); return back('bad_code'); }
    if (!/^\d{10}$/.test(claims.nationalId)) { await withActor(tx, anon, (t) => settleNafath(t, state, 'no_identity')); return back('no_identity'); }
    const hmac = identityHmac(deps.nafathHmacKey, claims.nationalId);
    const enc = sealSecret(deps.nidKey, NAFATH_AAD(claimed.accountId), claims.nationalId);
    await withActor(tx, anon, (t) => settleNafath(t, state, 'ok', { hmac, enc, name: claims.fullNameAr }));
    return back('ok');
  });
}
