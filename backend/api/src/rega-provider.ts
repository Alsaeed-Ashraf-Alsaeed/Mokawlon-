// منصة مقاولون — the publisher's licences checked at REGA (الهيئة العامة للعقار), as a seam (migration 0484).
//
// The owner, 18 Nov 2026, first-hand: «تحقق الآن» on the ad licence of every offer and on a broker's FAL licence, REGA
// down = publishing blocked, and a mock until the platform is registered with REGA. The real client is written the day
// REGA's interface and keys arrive; until then `REGA_PROVIDER=rega` answers «not configured» (503), which blocks
// publishing, as the owner asked of REGA being down.
//
// `mock` exists ONLY with REGA_ALLOW_MOCK=1|true|yes (Nafath's rule, for its reason: a mock reachable in production
// would mint the badge). It keeps no state. Its answers are chosen by the number, so every branch can be driven from
// a phone. A number is ten digits; anything else is not found.
//   ad licence  ends in 0 -> not found · 9 -> expired · 8 -> the city does not match · 7 -> the type does not match ·
//               anything else -> valid for a year, its city and type the ad's own
//   FAL         ends in 0 -> not found · 9 -> expired · 1 -> valid for 10 days (to see the reminders and the lapse) ·
//               anything else -> valid for a year

export type AdAnswer = 'valid' | 'not_found' | 'expired' | 'city_mismatch' | 'type_mismatch';
export type FalAnswer = 'valid' | 'not_found' | 'expired';

/** REGA could not be asked or did not answer: the route's 503, never REGA's own text. */
export class RegaUnavailableError extends Error {
  constructor(detail: string) { super(detail); this.name = 'RegaUnavailableError'; }
}

export interface RegaProvider {
  readonly name: 'mock-rega' | 'rega';
  /** The ad licence, compared with the advertisement's property type and city. `expiresOn` is `YYYY-MM-DD`. */
  adLicence(a: { number: string; propertyType: string; cityId: number | null }): Promise<{ answer: AdAnswer; expiresOn: string | null }>;
  fal(a: { number: string }): Promise<{ answer: FalAnswer; expiresOn: string | null }>;
}

const TEN_DIGITS = /^\d{10}$/;
/** Riyadh's date `days` from now, as REGA would write an end date. */
function riyadhDayFrom(now: number, days: number): string {
  const d = new Date(now + 3 * 3600_000 + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function mockRegaProvider(now: () => number = Date.now): RegaProvider {
  return {
    name: 'mock-rega',
    async adLicence({ number }) {
      if (!TEN_DIGITS.test(number)) return { answer: 'not_found', expiresOn: null };
      switch (number.at(-1)) {
        case '0': return { answer: 'not_found', expiresOn: null };
        case '9': return { answer: 'expired', expiresOn: null };
        case '8': return { answer: 'city_mismatch', expiresOn: null };
        case '7': return { answer: 'type_mismatch', expiresOn: null };
        default: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365) };
      }
    },
    async fal({ number }) {
      if (!TEN_DIGITS.test(number)) return { answer: 'not_found', expiresOn: null };
      switch (number.at(-1)) {
        case '0': return { answer: 'not_found', expiresOn: null };
        case '9': return { answer: 'expired', expiresOn: null };
        case '1': return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 10) };
        default: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365) };
      }
    },
  };
}

const MOCK_OPT_IN = new Set(['1', 'true', 'yes']);

/** The provider the environment names (REGA_PROVIDER: none | mock | rega), or null with the reason. */
export function regaProviderFromEnv(env: Record<string, string | undefined>): { provider: RegaProvider | null; reason?: string; notice?: string } {
  const which = env.REGA_PROVIDER ?? 'none';
  if (which === 'none') return { provider: null, reason: 'REGA_PROVIDER is not set: licences cannot be checked, so property adverts cannot be sent' };
  if (which === 'mock') {
    const optIn = String(env.REGA_ALLOW_MOCK ?? '').trim().toLowerCase();
    if (!MOCK_OPT_IN.has(optIn)) {
      return { provider: null, reason: `REGA_PROVIDER=mock with REGA_ALLOW_MOCK=${JSON.stringify(env.REGA_ALLOW_MOCK ?? '')}: refused — only 1|true|yes turns the mock on` };
    }
    return { provider: mockRegaProvider(), notice: 'REGA is the MOCK (REGA_ALLOW_MOCK): every licence is answered by this process — a staging-only condition, never production' };
  }
  if (which === 'rega') return { provider: null, reason: 'REGA_PROVIDER=rega: the REGA client is not written yet (it waits for the platform\'s registration and keys)' };
  return { provider: null, reason: `REGA_PROVIDER=${JSON.stringify(which)} is not one of none, mock, rega` };
}
