// منصة مقاولون — the signed-in account's own row: read it, change it, name its trades (B1-B3).
//
// Every statement here runs inside `withActor` as the caller, whose sign-in it has already
// checked (0221), and reads or writes through the own-row policies: `accounts_own`,
// `contractor_profiles_own`, `contractor_trades_own`. No statement takes an account id
// from its input — the WHERE is `app_account_id()`, so the only row it can reach is the
// caller's (plan §3, "identity from the token only").
//
// ## What `/me` shows, and what it leaves out
//
// The caller's own phone is shown: it is theirs, and `/me` is read only by them. Two
// things are left out on purpose:
//   * EMAIL — the app role may write it and may not read it back (0180): it is hidden from
//     every other reader of an account row, and a read path for one's own needs its own
//     door. Nothing verifies an email yet, so nothing shows one.
//   * THE PHOTO is shown but not writable here: until uploads exist (U1/U2) there is no
//     image this service has checked, and a URL typed into a profile is published on a
//     public page — a tracking pixel or somebody else's picture.

import type { Tx } from './actor.ts';

export interface MeTrade { id: number; label: string; primary: boolean }

export interface MeContractor {
  isAvailable: boolean;
  hourlyRateMinor: number | null;
  hourlyRateText: string | null;
  contactPhone: string | null;
  whatsappPhone: string | null;
  website: string | null;
  teamSize: number | null;
  foundedYear: number | null;
  travelRadiusKm: number | null;
  minProjectValue: number | null;
  maxProjectValue: number | null;
  servicesFreetext: string[];
  ratingCount: number;
  ratingAvg: number | null;
  trades: MeTrade[];
}

export interface MeView {
  id: string;
  phone: string | null;
  name: string;
  slug: string | null;
  role: 'customer' | 'contractor';
  city: { id: number; name: string } | null;
  regionId: number | null;
  imageUrl: string;
  aboutMe: string;
  locale: string;
  verificationStatus: string;
  verifiedAt: string | null;
  nafathVerified: boolean;
  emailVerified: boolean;
  isModerator: boolean;
  createdAt: string;
  /** Present when the account has a contractor profile, and null otherwise. */
  contractor: MeContractor | null;
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
const num = (v: unknown): number | null => (v == null ? null : Number(v));

/** B1. The caller's own account, or null when it has none (a row gone since sign-in). */
export async function readMe(tx: Tx): Promise<MeView | null> {
  const { rows: [a] } = await tx.query(
    `SELECT a.id, a.phone, a.name, a.slug, a.signed_up_as::text AS role, a.city_id, c.name_ar AS city_name,
            a.region_id, a.image_url, a.about_me, a.locale, a.verification_status::text AS verification_status,
            a.verified_at, a.nafath_verified_at IS NOT NULL AS nafath, a.email_verified_at IS NOT NULL AS email_verified,
            a.created_at, app_is_moderator() AS moderator,
            p.account_id IS NOT NULL AS has_profile, p.is_available, p.hourly_rate_minor, p.hourly_rate_text,
            p.contact_phone, p.whatsapp_phone, p.website, p.team_size, p.founded_year, p.travel_radius_km,
            p.min_project_value, p.max_project_value, p.services_freetext, p.rating_count, p.rating_avg
       FROM accounts a
       LEFT JOIN cities c ON c.id = a.city_id
       LEFT JOIN contractor_profiles p ON p.account_id = a.id
      WHERE a.id = app_account_id()`);
  if (!a) return null;
  let contractor: MeContractor | null = null;
  if (a.has_profile === true) {
    const { rows: trades } = await tx.query(
      `SELECT t.id, t.label, ct.is_primary FROM contractor_trades ct JOIN trades t ON t.id = ct.trade_id
        WHERE ct.account_id = app_account_id() ORDER BY ct.ordinal`);
    contractor = {
      isAvailable: a.is_available === true,
      hourlyRateMinor: num(a.hourly_rate_minor),
      hourlyRateText: (a.hourly_rate_text as string | null) ?? null,
      contactPhone: (a.contact_phone as string | null) ?? null,
      whatsappPhone: (a.whatsapp_phone as string | null) ?? null,
      website: (a.website as string | null) ?? null,
      teamSize: num(a.team_size),
      foundedYear: num(a.founded_year),
      travelRadiusKm: num(a.travel_radius_km),
      minProjectValue: num(a.min_project_value),
      maxProjectValue: num(a.max_project_value),
      servicesFreetext: (a.services_freetext as string[] | null) ?? [],
      ratingCount: Number(a.rating_count ?? 0),
      ratingAvg: num(a.rating_avg),
      trades: trades.map((t) => ({ id: Number(t.id), label: String(t.label), primary: t.is_primary === true })),
    };
  }
  return {
    id: String(a.id),
    phone: (a.phone as string | null) ?? null,
    name: String(a.name ?? ''),
    slug: (a.slug as string | null) ?? null,
    role: a.role === 'contractor' ? 'contractor' : 'customer',
    city: a.city_id == null ? null : { id: Number(a.city_id), name: String(a.city_name ?? '') },
    regionId: num(a.region_id),
    imageUrl: String(a.image_url ?? ''),
    aboutMe: String(a.about_me ?? ''),
    locale: String(a.locale ?? 'ar'),
    verificationStatus: String(a.verification_status),
    verifiedAt: iso(a.verified_at),
    nafathVerified: a.nafath === true,
    emailVerified: a.email_verified === true,
    isModerator: a.moderator === true,
    createdAt: iso(a.created_at)!,
    contractor,
  };
}

/** What B2 may change. Absent is "leave it"; `null` clears where clearing means something. */
export interface ProfilePatch {
  name?: string;
  cityId?: number | null;
  aboutMe?: string;
  locale?: 'ar' | 'en';
  contractor?: {
    isAvailable?: boolean;
    hourlyRateMinor?: number | null;
    hourlyRateText?: string | null;
    contactPhone?: string | null;
    whatsappPhone?: string | null;
    website?: string | null;
    teamSize?: number | null;
    foundedYear?: number | null;
    travelRadiusKm?: number | null;
    minProjectValue?: number | null;
    maxProjectValue?: number | null;
  };
}

export type PatchOutcome =
  | { outcome: 'updated' }
  | { outcome: 'invalid'; field: string }
  | { outcome: 'not_a_contractor' };

/** Account columns B2 writes, by the patch field that names each. */
const ACCOUNT_COLUMNS: [keyof ProfilePatch, string][] = [['name', 'name'], ['aboutMe', 'about_me'], ['locale', 'locale']];
const PROFILE_COLUMNS: [keyof NonNullable<ProfilePatch['contractor']>, string][] = [
  ['isAvailable', 'is_available'], ['hourlyRateMinor', 'hourly_rate_minor'], ['hourlyRateText', 'hourly_rate_text'],
  ['contactPhone', 'contact_phone'], ['whatsappPhone', 'whatsapp_phone'], ['website', 'website'],
  ['teamSize', 'team_size'], ['foundedYear', 'founded_year'], ['travelRadiusKm', 'travel_radius_km'],
  ['minProjectValue', 'min_project_value'], ['maxProjectValue', 'max_project_value'],
];

/**
 * B2. Changes the caller's own profile. The column lists above are the whole of what it
 * writes: a field not named there cannot reach a column, whatever the request carried.
 * A phone is kept as the database keys phones (`complaint_phone`); a number that is not
 * one is refused by field, as is a city that is not one (a region, or no such id).
 *
 * EVERYTHING IS CHECKED BEFORE ANYTHING IS WRITTEN, so a refusal leaves the row as it was
 * whoever the caller is and whether or not it rolls back — the first version wrote the
 * account half and then refused the contractor half, safe only because the one route
 * happened to throw.
 */
export async function updateMe(tx: Tx, patch: ProfilePatch): Promise<PatchOutcome> {
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown) => { params.push(value); sets.push(`${column} = $${params.length}`); };

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name === '') return { outcome: 'invalid', field: 'name' };
    patch = { ...patch, name };
  }
  for (const [field, column] of ACCOUNT_COLUMNS) if (patch[field] !== undefined) set(column, patch[field]);
  if (patch.cityId !== undefined) {
    if (patch.cityId === null) { set('city_id', null); set('region_id', null); } else {
      const { rows: [c] } = await tx.query('SELECT region_id FROM cities WHERE id = $1 AND NOT is_region', [patch.cityId]);
      if (!c) return { outcome: 'invalid', field: 'cityId' };
      set('city_id', patch.cityId); set('region_id', c.region_id);
      // A chosen city replaces a typed place the loader kept (a CHECK allows one or the other).
      sets.push('location_raw = NULL');
    }
  }

  const c = patch.contractor;
  const psets: string[] = [];
  const pparams: unknown[] = [];
  if (c !== undefined) {
    const { rows: [p] } = await tx.query('SELECT 1 AS ok FROM contractor_profiles WHERE account_id = app_account_id()');
    if (!p) return { outcome: 'not_a_contractor' };
    for (const [field, column] of PROFILE_COLUMNS) {
      if (c[field] === undefined) continue;
      let value: unknown = c[field];
      if ((field === 'contactPhone' || field === 'whatsappPhone') && value !== null) {
        const { rows: [n] } = await tx.query('SELECT complaint_phone($1) AS p', [value]);
        if (typeof n?.p !== 'string' || !/^\+[0-9]{6,15}$/.test(n.p)) return { outcome: 'invalid', field };
        value = n.p;
      }
      if (field === 'website' && value !== null && !isWebAddress(String(value))) return { outcome: 'invalid', field };
      pparams.push(value); psets.push(`${column} = $${pparams.length}`);
    }
  }

  // Only now, with every field accepted: the writes.
  if (sets.length) await tx.query(`UPDATE accounts SET ${sets.join(', ')} WHERE id = app_account_id()`, params);
  if (psets.length) {
    await tx.query(`UPDATE contractor_profiles SET ${psets.join(', ')} WHERE account_id = app_account_id()`, pparams);
  }
  return { outcome: 'updated' };
}

/** A contractor's website is published on their page: http or https, with a host, nothing else. */
function isWebAddress(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && u.username === '' && u.password === '';
  } catch {
    return false;
  }
}

export type ServicesOutcome = { outcome: 'updated' } | { outcome: 'not_a_contractor' } | { outcome: 'unknown_trade' };

/**
 * B3. Replaces the caller's trades with `tradeIds`, in that order; the first is the one
 * they lead with. At most twenty, each once — the route's schema holds both. A trade that
 * is not in the catalogue is refused, and the old list stays.
 */
export async function setServices(tx: Tx, tradeIds: number[]): Promise<ServicesOutcome> {
  const { rows: [p] } = await tx.query('SELECT 1 AS ok FROM contractor_profiles WHERE account_id = app_account_id()');
  if (!p) return { outcome: 'not_a_contractor' };
  if (tradeIds.length) {
    const { rows: [k] } = await tx.query('SELECT count(*)::int AS n FROM trades WHERE id = ANY($1::smallint[])', [tradeIds]);
    if (Number(k?.n) !== tradeIds.length) return { outcome: 'unknown_trade' };
  }
  await tx.query('DELETE FROM contractor_trades WHERE account_id = app_account_id()');
  if (tradeIds.length) {
    await tx.query(
      `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
       SELECT app_account_id(), t.id, t.n::smallint, t.n = 1
         FROM unnest($1::smallint[]) WITH ORDINALITY AS t(id, n)`, [tradeIds]);
  }
  return { outcome: 'updated' };
}
