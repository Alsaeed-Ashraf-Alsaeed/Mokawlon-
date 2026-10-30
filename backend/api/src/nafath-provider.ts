// منصة مقاولون — the نفاذ provider, as a seam. Batch 50.
//
// `oidc` is the real thing: an authorization-code request to the issuer, the code exchanged at
// the token endpoint with the client secret, the claims read from the userinfo endpoint. `mock`
// drives the same code path end to end with no provider — the authorize URL is a page on our
// own site, the "code" is the nonce, the identity is derived from the account so that one
// account always asserts one id and two accounts never share one — and it exists ONLY when
// `NAFATH_ALLOW_MOCK` is 1, true or yes at deploy time (MOCK_OPT_IN, below: stricter than the
// Cloud Function's rule, which takes any value; 0020's reason: a mock reachable in production
// would mint the flag REGA Article 8/2 hangs on). No provider: T1 is
// 503 `not_configured`, and a callback finds nothing to claim against.
import { createHash } from 'node:crypto';

export interface NafathClaims { nationalId: string; fullNameAr: string }
export interface NafathProvider {
  readonly name: 'mock' | 'oidc';
  authorizeUrl(args: { state: string; nonce: string }): string;
  /** The identity the provider vouches for, or null when the code is not one it issued. Throws on a provider failure. */
  exchange(args: { code: string; nonce: string; accountId: string }): Promise<NafathClaims | null>;
  /** Where the browser is sent back with the outcome. */
  readonly returnUrl: string;
}

const NATIONAL_ID = /^\d{10}$/;
const first = (claims: Record<string, unknown>, names: readonly string[]): string => {
  for (const n of names) { const v = claims[n]; if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number' && Number.isFinite(v)) return String(v); }
  return '';
};
/** The claim names the Cloud Function accepted, in its order. */
export const NATIONAL_ID_CLAIMS = ['nationalId', 'national_id', 'nin', 'sub', 'id'] as const;
export const NAME_CLAIMS = ['fullNameAr', 'full_name_ar', 'name', 'given_name'] as const;
export function mapClaims(claims: Record<string, unknown>): NafathClaims | null {
  const nationalId = first(claims, NATIONAL_ID_CLAIMS);
  if (!NATIONAL_ID.test(nationalId)) return null;
  return { nationalId, fullNameAr: first(claims, NAME_CLAIMS) };
}

export function mockProvider(returnUrl: string): NafathProvider {
  const base = returnUrl.replace(/\/me\/nafath$/, '');
  return {
    name: 'mock', returnUrl,
    authorizeUrl: ({ state, nonce }) => `${base}/nafath/mock?${new URLSearchParams({ state, nonce })}`,
    async exchange({ code, nonce, accountId }) {
      if (code !== nonce) return null;
      // One account, one id; two accounts, two ids: nine digits of the account's hash.
      const digits = BigInt('0x' + createHash('sha256').update(accountId).digest('hex').slice(0, 15)).toString().padStart(9, '0').slice(-9);
      return { nationalId: `1${digits}`, fullNameAr: '' };
    },
  };
}

export interface OidcConfig {
  issuer: string; authorizePath: string; tokenPath: string; userinfoPath: string;
  clientId: string; clientSecret: string; redirectUri: string; scopes: string[]; returnUrl: string;
}
const join = (base: string, path: string) => `${base.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;

export function oidcProvider(cfg: OidcConfig, fetchImpl: typeof fetch = fetch): NafathProvider {
  return {
    name: 'oidc', returnUrl: cfg.returnUrl,
    authorizeUrl: ({ state, nonce }) => `${join(cfg.issuer, cfg.authorizePath)}?${new URLSearchParams({
      response_type: 'code', client_id: cfg.clientId, redirect_uri: cfg.redirectUri, scope: cfg.scopes.join(' '), state, nonce, ui_locales: 'ar' })}`,
    async exchange({ code }) {
      const token = await fetchImpl(join(cfg.issuer, cfg.tokenPath), {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, client_id: cfg.clientId, client_secret: cfg.clientSecret }),
      });
      if (token.status === 400 || token.status === 401) return null;   // not a code this issuer minted
      if (!token.ok) throw new Error(`token endpoint answered ${token.status}`);
      const t = await token.json() as { access_token?: string };
      if (!t.access_token) return null;
      const info = await fetchImpl(join(cfg.issuer, cfg.userinfoPath), { headers: { authorization: `Bearer ${t.access_token}`, accept: 'application/json' } });
      if (!info.ok) throw new Error(`userinfo answered ${info.status}`);
      return mapClaims(await info.json() as Record<string, unknown>);
    },
  };
}

/** The spellings that turn the mock ON. Anything else — absent, '', '0', 'false', 'no' — is OFF. */
const MOCK_OPT_IN = new Set(['1', 'true', 'yes']);

/**
 * The provider the environment names, or null with the reason it is unavailable. A mock
 * comes with a `notice`: a standing condition the log and /health name, so that "we are
 * running a mock" is something an operator can SEE rather than infer from a silence that
 * looks the same for a real provider.
 *
 * The opt-in is a VALUE check, not a presence check (50 fix, mokawlon-c8): `!env.X` let
 * `NAFATH_ALLOW_MOCK=false` and `=0` — the two things an operator writes to turn it off —
 * enable the mock, which mints the strongest trust signal the platform has.
 */
export function providerFromEnv(env: Record<string, string | undefined>): { provider: NafathProvider | null; reason?: string; notice?: string } {
  const which = env.NAFATH_PROVIDER ?? 'none';
  const returnUrl = env.NAFATH_RETURN_URL || 'https://mokawlon.com/me/nafath';
  if (which === 'none') return { provider: null, reason: 'NAFATH_PROVIDER is not set: نفاذ is unavailable' };
  if (which === 'mock') {
    const optIn = String(env.NAFATH_ALLOW_MOCK ?? '').trim().toLowerCase();
    if (!MOCK_OPT_IN.has(optIn)) {
      return { provider: null, reason: `NAFATH_PROVIDER=mock with NAFATH_ALLOW_MOCK=${JSON.stringify(env.NAFATH_ALLOW_MOCK ?? '')}: refused — only 1|true|yes turns the mock on (a mock reachable in production would mint the flag)` };
    }
    return { provider: mockProvider(returnUrl), notice: 'نفاذ is the MOCK provider (NAFATH_ALLOW_MOCK): every handshake is minted by this process — a staging-only condition, never production' };
  }
  if (which === 'oidc') {
    const need = ['NAFATH_ISSUER', 'NAFATH_CLIENT_ID', 'NAFATH_CLIENT_SECRET', 'NAFATH_REDIRECT_URI'] as const;
    const missing = need.filter((k) => !env[k]);
    if (missing.length) return { provider: null, reason: `NAFATH_PROVIDER=oidc without ${missing.join(', ')}` };
    return { provider: oidcProvider({
      issuer: env.NAFATH_ISSUER!, authorizePath: env.NAFATH_AUTHORIZE_PATH || '/oauth2/authorize', tokenPath: env.NAFATH_TOKEN_PATH || '/oauth2/token',
      userinfoPath: env.NAFATH_USERINFO_PATH || '/oauth2/userinfo', clientId: env.NAFATH_CLIENT_ID!, clientSecret: env.NAFATH_CLIENT_SECRET!,
      redirectUri: env.NAFATH_REDIRECT_URI!, scopes: (env.NAFATH_SCOPES || 'openid profile national_id').split(/\s+/).filter(Boolean), returnUrl }) };
  }
  return { provider: null, reason: `NAFATH_PROVIDER=${which} is not a provider this build has` };
}
