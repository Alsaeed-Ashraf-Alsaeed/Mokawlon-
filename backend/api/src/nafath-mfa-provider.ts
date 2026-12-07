// منصة مقاولون — نفاذ in the app: the provider of the number flow, as a seam (migration 0483).
//
// `rabet` is Elm's "Nafath App" API (backend/api/vendor/nafath/nafath-app.openapi.json):
//   POST {base}/api/v1/mfa/request?local=ar&requestId=<our attempt id>  {nationalId, service} -> {transId, random}
//   POST {base}/api/v1/mfa/request/status  {nationalId, transId, random} -> {status: WAITING|EXPIRED|REJECTED|COMPLETED}
// with the app's id and key in headers. The key is the server's environment only (the owner puts it there),
// never the repository, the log, or an error's text.
//
// `mock` drives the same code path with no Elm, and exists ONLY when NAFATH_ALLOW_MOCK is 1, true or yes
// (the redirect mock's rule, for its reason: a mock reachable in production would mint the badge). It keeps no
// state: the time of the request is carried in its transId, so a restart of the API loses nothing. It knows only the
// TESTER IDS (the owner, 2 Dec 2026, first-hand: a fixed number whose last two digits pick the answer, and a number
// changed anywhere else does not work): 40000000XX, ten digits. A leading 4 is one Elm's pattern admits and carries no
// check digit (`nationalIdLooksValid`), so all hundred pass the form, and none is a citizen's (1…) or a resident's (2…).
//   10…99 -> COMPLETED after 8 s, each a different person (one identity, one account: a second account on the same
//            id is told it is taken) · 01 -> REJECTED after 4 s · 02 -> WAITING until the number's time is up, then
//            EXPIRED · 03 -> Elm does not answer (unavailable) · 00, 04…09 and every other id -> Elm refuses it.
// The server runs it AT ONCE (the owner, 7 Dec 2026: «the test nafath sheets should not apear for test codes»): every
// answer above is ready the moment the request is made, and the start route asks it then (`answersAtOnce`), so a tester
// id comes back approved, refused or expired from «إرسال الطلب إلى نفاذ» itself and the app never shows a number
// nobody can pick. The delays stay for the tests that walk the polls a real Elm needs (`mockMfaProvider()`).
// Its tries are higher than real Nafath's (the owner, 4 Dec 2026: «2-raise it»): NAFATH_MOCK_METERS, 20 an hour and
// 60 a day per account, 30 an hour and 200 a day per identity, where Rabet's are 5 and 20, 3 and 10. The identity
// meter counts across accounts, and the failure ids (01, 02, 03) are shared by every tester. The mock carries them as
// `meters`; the Rabet provider carries none, so real Nafath keeps its own (core/src/nafath-mfa.ts, NAFATH_REAL_METERS).
import { randomInt, randomUUID } from 'node:crypto';
import { NAFATH_MOCK_METERS, type NafathMeters } from '../../core/src/nafath-mfa.ts';

export type MfaElmStatus = 'WAITING' | 'REJECTED' | 'EXPIRED' | 'COMPLETED';

/** Why Elm could not take or answer a request: a word the route maps, never Elm's text. */
export type MfaProblem = 'unavailable' | 'pending' | 'refused';
export class MfaProviderError extends Error {
  readonly problem: MfaProblem;
  constructor(problem: MfaProblem, detail: string) { super(detail); this.problem = problem; this.name = 'MfaProviderError'; }
}

export interface NafathMfaProvider {
  readonly name: 'mock-mfa' | 'rabet';
  /** The tries a fresh request is held to. None: real Nafath's (NAFATH_REAL_METERS). Only the mock sets them. */
  readonly meters?: NafathMeters;
  /** Its word is ready the moment a request is made, so the start route asks it then. Only the server's mock sets it. */
  readonly answersAtOnce?: true;
  request(a: { requestId: string; nationalId: string }): Promise<{ transId: string; random: string }>;
  status(a: { nationalId: string; transId: string; random: string }): Promise<MfaElmStatus>;
}

const STATUSES = new Set<MfaElmStatus>(['WAITING', 'REJECTED', 'EXPIRED', 'COMPLETED']);
/** Elm's answer to a request, held to its shape before it reaches a row (0483's nafath_mfa_shape). */
export function readMfaRequest(body: unknown): { transId: string; random: string } | null {
  const b = (body ?? {}) as { transId?: unknown; random?: unknown };
  const random = typeof b.random === 'number' ? String(b.random).padStart(2, '0') : b.random;
  if (typeof b.transId !== 'string' || b.transId.length < 1 || b.transId.length > 100) return null;
  if (typeof random !== 'string' || !/^\d{2}$/.test(random)) return null;
  return { transId: b.transId, random };
}

export interface RabetConfig { base: string; appId: string; appKey: string; service: string; timeoutMs?: number }

export function rabetMfaProvider(cfg: RabetConfig, fetchImpl: typeof fetch = fetch): NafathMfaProvider {
  const base = cfg.base.replace(/\/+$/, '');
  const headers = {
    'content-type': 'application/json', accept: 'application/json',
    'APP-ID': cfg.appId, 'APP-KEY': cfg.appKey, app_id: cfg.appId, app_key: cfg.appKey,
  };
  const post = async (path: string, body: unknown): Promise<Response> => {
    try {
      return await fetchImpl(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(cfg.timeoutMs ?? 10_000) });
    } catch (e) {
      throw new MfaProviderError('unavailable', `Elm was not reached (${(e as Error)?.name ?? 'error'})`);
    }
  };
  // The status code only: Elm's body may echo what was sent, the national id among it.
  const refusedBy = (res: Response, what: string): never => {
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
      throw new MfaProviderError('unavailable', `Elm's ${what} answered ${res.status}`);
    }
    if (res.status === 409) throw new MfaProviderError('pending', `Elm's ${what} answered 409`);
    throw new MfaProviderError('refused', `Elm's ${what} answered ${res.status}`);
  };
  return {
    name: 'rabet',
    async request({ requestId, nationalId }) {
      const res = await post(`/api/v1/mfa/request?${new URLSearchParams({ local: 'ar', requestId })}`, { nationalId, service: cfg.service });
      if (!res.ok) {
        // Elm keeps ONE live request per person: its 400 for that names it, and nothing else of the body is kept.
        if (res.status === 400) {
          const text = await res.text().catch(() => '');
          if (/active|exist|pending|already|قائم|موجود/i.test(text)) throw new MfaProviderError('pending', "Elm's request answered 400 (a request is live)");
        }
        refusedBy(res, 'request');
      }
      const out = readMfaRequest(await res.json().catch(() => null));
      if (!out) throw new MfaProviderError('unavailable', "Elm's request answered a shape it does not document");
      return out;
    },
    async status({ nationalId, transId, random }) {
      const res = await post('/api/v1/mfa/request/status', { nationalId, transId, random });
      if (!res.ok) refusedBy(res, 'status');
      const s = ((await res.json().catch(() => null)) ?? {}) as { status?: unknown };
      if (typeof s.status !== 'string' || !STATUSES.has(s.status as MfaElmStatus)) {
        throw new MfaProviderError('unavailable', "Elm's status answered a word it does not document");
      }
      return s.status as MfaElmStatus;
    },
  };
}

export interface MockMfaTimes {
  completeAfterMs?: number; rejectAfterMs?: number; expireAfterMs?: number; now?: () => number;
  /** Every answer at 0 ms, and `answersAtOnce`: the mock the server runs (the header). The times above are then ignored. */
  atOnce?: boolean;
}

/** The mock's transId: a uuid whose first 48 bits are the request's time in ms, as a uuidv7's are. */
const stamp = (ms: number) => ms.toString(16).padStart(12, '0');
/** What the mock does with an id (see the header): the two digits after the tester prefix pick it. */
type MockFate = 'complete' | 'reject' | 'expire' | 'down' | 'refuse';
function mockFate(nationalId: string): MockFate {
  const m = /^40000000(\d{2})$/.exec(nationalId);
  if (!m) return 'refuse';
  const code = Number(m[1]);
  if (code >= 10) return 'complete';
  return code === 1 ? 'reject' : code === 2 ? 'expire' : code === 3 ? 'down' : 'refuse';
}
export function mockMfaProvider(times: MockMfaTimes = {}): NafathMfaProvider {
  const now = times.now ?? Date.now;
  const atOnce = times.atOnce === true;
  const complete = atOnce ? 0 : times.completeAfterMs ?? 8_000, reject = atOnce ? 0 : times.rejectAfterMs ?? 4_000,
    expire = atOnce ? 0 : times.expireAfterMs ?? 180_000;
  const failFor = (fate: MockFate) => {
    if (fate === 'down') throw new MfaProviderError('unavailable', 'the mock answers as Elm down');
    if (fate === 'refuse') throw new MfaProviderError('refused', 'the mock knows only the tester ids');
  };
  return {
    name: 'mock-mfa',
    meters: NAFATH_MOCK_METERS,
    ...(atOnce ? { answersAtOnce: true as const } : {}),
    async request({ nationalId }) {
      failFor(mockFate(nationalId));
      const u = randomUUID().replace(/-/g, '');
      const hex = stamp(now()) + u.slice(12);
      return { transId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`, random: String(randomInt(10, 100)) };
    },
    async status({ nationalId, transId }) {
      const fate = mockFate(nationalId);
      if (fate === 'down') failFor(fate);
      const at = parseInt(transId.replace(/-/g, '').slice(0, 12), 16);
      // An id it refuses has no request at Elm, as a transId it never minted has none.
      if (fate === 'refuse' || !Number.isFinite(at)) return 'EXPIRED';
      const age = now() - at;
      if (fate === 'reject') return age >= reject ? 'REJECTED' : 'WAITING';
      if (fate === 'expire') return age >= expire ? 'EXPIRED' : 'WAITING';
      return age >= complete ? 'COMPLETED' : 'WAITING';
    },
  };
}

const MOCK_OPT_IN = new Set(['1', 'true', 'yes']);

/**
 * The number-flow provider the environment names (NAFATH_MFA: none | mock | rabet), or null with the reason.
 * A mock comes with a `notice`, as the redirect mock does, so /health and the log name it.
 */
export function mfaProviderFromEnv(env: Record<string, string | undefined>): { provider: NafathMfaProvider | null; reason?: string; notice?: string } {
  const which = env.NAFATH_MFA ?? 'none';
  if (which === 'none') return { provider: null, reason: 'NAFATH_MFA is not set: نفاذ in the app is unavailable' };
  if (which === 'mock') {
    const optIn = String(env.NAFATH_ALLOW_MOCK ?? '').trim().toLowerCase();
    if (!MOCK_OPT_IN.has(optIn)) {
      return { provider: null, reason: `NAFATH_MFA=mock with NAFATH_ALLOW_MOCK=${JSON.stringify(env.NAFATH_ALLOW_MOCK ?? '')}: refused — only 1|true|yes turns the mock on` };
    }
    return { provider: mockMfaProvider({ atOnce: true }), notice: 'نفاذ in the app is the MOCK (NAFATH_ALLOW_MOCK): every number is answered by this process — a staging-only condition, never production' };
  }
  if (which === 'rabet') {
    const need = ['NAFATH_RABET_BASE', 'NAFATH_RABET_APP_ID', 'NAFATH_RABET_APP_KEY', 'NAFATH_SERVICE'] as const;
    const missing = need.filter((k) => !env[k]);
    if (missing.length) return { provider: null, reason: `NAFATH_MFA=rabet without ${missing.join(', ')}` };
    if (!/^https:\/\//.test(env.NAFATH_RABET_BASE!)) return { provider: null, reason: 'NAFATH_RABET_BASE is not an https address' };
    return { provider: rabetMfaProvider({ base: env.NAFATH_RABET_BASE!, appId: env.NAFATH_RABET_APP_ID!, appKey: env.NAFATH_RABET_APP_KEY!, service: env.NAFATH_SERVICE! }) };
  }
  return { provider: null, reason: `NAFATH_MFA=${which} is not a provider this build has` };
}
