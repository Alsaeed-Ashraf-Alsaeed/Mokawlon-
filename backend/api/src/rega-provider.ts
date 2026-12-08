// منصة مقاولون — the publisher's licences checked at REGA (الهيئة العامة للعقار), as a seam (migration 0484).
//
// The owner, 18 Nov 2026, first-hand: «تحقق الآن» on the ad licence of every offer and on a broker's FAL licence, REGA
// down = publishing blocked, and a mock until the platform is registered with REGA. The real client is written the day
// REGA's interface and keys arrive; until then `REGA_PROVIDER=rega` answers «not configured» (503), which blocks
// publishing, as the owner asked of REGA being down.
//
// `mock` exists ONLY with REGA_ALLOW_MOCK=1|true|yes (Nafath's rule, for its reason: a mock reachable in production
// would mint the badge). It keeps no state. It knows only the TESTER NUMBERS (the owner, 2 Dec 2026, first-hand: each
// check a fixed number whose last two digits pick the answer, and a number changed anywhere else does not work):
// ten digits, a fixed eight-digit prefix per kind, then two digits. Every other number is not found, so a real
// licence typed into a staging phone never comes back verified.
//   ad licence  70000000XX   10…99 -> valid for a year, its city and type the ad's own (each a different licence: one
//                            standing ad per licence, so a second ad on the same number answers «in use») ·
//                            01 -> expired · 02 -> valid until tomorrow (to see the ad retired when it lapses) ·
//                            03 -> REGA does not answer (publishing blocked) · 04 -> the city does not match ·
//                            05 -> the type does not match · 06 -> valid, but issued to someone else ·
//                            07 -> valid, issued to a company (accepted, not compared) · 00, 08, 09 -> not found
//   FAL         80000000XX   10…99 -> valid for a year · 01 -> expired · 02 -> valid for 10 days (to see the reminders
//                            and the lapse) · 03 -> REGA does not answer · 06 -> valid, but issued to someone else ·
//                            07 -> valid, issued to a company (accepted, not compared) · 00, 04, 05, 08, 09 -> not found
//
// THE HOLDER (0559, legal issue 7; the owner, 8 Dec 2026: «can we compare the ids? the nafath id and the rega id?»). A valid
// answer names who the licence is issued to: `holder`. A PERSON is `{ id }`, their ID number as REGA gives it (a national ID
// or an iqama): the route keys it the way Nafath's is keyed and compares it with the asker's own Nafath identity; another's
// is `not_holder`. A COMPANY (an establishment or a company: REGA's licence in its name, under its unified number) is
// `{ establishment }`, and is ACCEPTED WITHOUT A COMPARISON, FOR NOW: the owner, 8 Dec 2026, first-hand: «if the ad shows a
// company licence accept always for now but document this we will check it later», and «if the ad licence is a user check
// if a company override this check». Nobody's Nafath ID is a company's number, so a comparison would refuse every company's
// licence; who may post one is a question for REGA (legal issue 7, ISSUES.md), and the day it is answered this is where the
// rule changes. The real client MUST give REGA's holder on every valid answer, and say which of the two it is from what
// REGA says, never from the digits alone (an old commercial registration number starts with 1 like a national ID): an
// answer naming neither, or both, or an empty number, is treated as REGA not answering. The mock knows no identities, so
// its valid answers name `ASKER`, «whoever is asking» (today's behaviour, with or without Nafath), except 06, whose holder
// is the ID `0000000006`, and 07, whose holder is the company `0000000007`: no Saudi ID or unified number starts with 0,
// so neither is anybody's, and 06's comparison runs for real.

export type AdAnswer = 'valid' | 'not_found' | 'expired' | 'city_mismatch' | 'type_mismatch';
export type FalAnswer = 'valid' | 'not_found' | 'expired';

/** Who a valid licence is issued to: a person, by REGA's holder ID number (`id`); a company, by its unified number
 *  (`establishment`, accepted for now, see the header); or, the mock only, «whoever is asking» ([ASKER]). Exactly one of
 *  the three. Absent on every other answer. Data, not a symbol: the route reads it with no import of this module's code. */
export type Holder = { readonly id: string } | { readonly establishment: string } | { readonly asker: true };
/** The mock's holder: «whoever is asking». Only the mock gives it; a real answer names REGA's holder ID. */
export const ASKER: Holder = Object.freeze({ asker: true });
/** The mock's holder for tester code 06: a valid licence issued to someone else (no Saudi ID starts with 0). */
export const SOMEONE_ELSE: Holder = Object.freeze({ id: '0000000006' });
/** The mock's holder for tester code 07: a valid licence issued to a company (no unified number starts with 0). */
export const A_COMPANY: Holder = Object.freeze({ establishment: '0000000007' });

/** REGA could not be asked or did not answer: the route's 503, never REGA's own text. */
export class RegaUnavailableError extends Error {
  constructor(detail: string) { super(detail); this.name = 'RegaUnavailableError'; }
}

export interface RegaProvider {
  readonly name: 'mock-rega' | 'rega';
  /** The ad licence, compared with the advertisement's property type and city. `expiresOn` is `YYYY-MM-DD`; `holder` is a
   *  valid answer's own (see the header). */
  adLicence(a: { number: string; propertyType: string; cityId: number | null }): Promise<{ answer: AdAnswer; expiresOn: string | null; holder?: Holder }>;
  fal(a: { number: string }): Promise<{ answer: FalAnswer; expiresOn: string | null; holder?: Holder }>;
}

/** The tester numbers' prefixes, one per kind (see the header). */
const AD_PREFIX = '70000000', FAL_PREFIX = '80000000';
/** The two digits after the kind's prefix, or null when the number is not one of that kind's tester numbers. */
function testerCode(number: string, prefix: string): number | null {
  const m = /^(\d{8})(\d{2})$/.exec(number);
  return m && m[1] === prefix ? Number(m[2]) : null;
}
/** Riyadh's date `days` from now, as REGA would write an end date. */
function riyadhDayFrom(now: number, days: number): string {
  const d = new Date(now + 3 * 3600_000 + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function mockRegaProvider(now: () => number = Date.now): RegaProvider {
  const notFound = { answer: 'not_found', expiresOn: null } as const;
  return {
    name: 'mock-rega',
    async adLicence({ number }) {
      const code = testerCode(number, AD_PREFIX);
      if (code === null) return notFound;
      if (code >= 10) return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: ASKER };
      switch (code) {
        case 1: return { answer: 'expired', expiresOn: null };
        case 2: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 1), holder: ASKER };
        case 3: throw new RegaUnavailableError('the mock answers as REGA down');
        case 4: return { answer: 'city_mismatch', expiresOn: null };
        case 5: return { answer: 'type_mismatch', expiresOn: null };
        case 6: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: SOMEONE_ELSE };
        case 7: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: A_COMPANY };
        default: return notFound;
      }
    },
    async fal({ number }) {
      const code = testerCode(number, FAL_PREFIX);
      if (code === null) return notFound;
      if (code >= 10) return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: ASKER };
      switch (code) {
        case 1: return { answer: 'expired', expiresOn: null };
        case 2: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 10), holder: ASKER };
        case 3: throw new RegaUnavailableError('the mock answers as REGA down');
        case 6: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: SOMEONE_ELSE };
        case 7: return { answer: 'valid', expiresOn: riyadhDayFrom(now(), 365), holder: A_COMPANY };
        default: return notFound;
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
