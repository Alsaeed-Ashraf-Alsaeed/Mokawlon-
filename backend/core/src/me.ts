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
//   * THE PHOTO is not part of the patch, and it is now writable — through its own door.
//     `setPhoto` / `clearPhoto` below take the id of an upload the caller made and U2
//     confirmed (0233/0235), never a URL: the photo IS published, on the contractor page
//     and the directory, so a typed URL would be a tracking pixel or somebody else's
//     picture. `accounts.image_url` is a locked column, so this is not a rule the patch
//     path could break by forgetting it — the app role cannot write that column at all.
//
// ## What is stored and what is published
//
// The name, the about text and the city are published (directory, contractor page). The
// contact number, the WhatsApp number and the website are STORED here and published
// only once PROVED: the owner decided (YOUR-STEPS BE) that a typed number replaces the
// login number on the contractor page only after a code sent to it is entered back
// (`requestContactProof`, `verifyContactProof`, 0222). Changing a number unproves it. The
// website is stored and shown nowhere.

import { createHmac } from 'node:crypto';
import type { Tx } from './actor.ts';
import { projectPhotos } from './portfolio-photos.ts';
import { putJson, type DraftPhoto } from './photo-list.ts';
import { ratingSummaryColumns, ratingSummaryFrom, type RatingSummary } from './ratings.ts';

export interface MeTrade { id: number; label: string; primary: boolean }

export interface MeContractor {
  isAvailable: boolean;
  hourlyRateMinor: number | null;
  hourlyRateText: string | null;
  contactPhone: string | null;
  /** Proved by a code sent to it (0222): only then is it shown on the contractor page. */
  contactPhoneProved: boolean;
  whatsappPhone: string | null;
  whatsappPhoneProved: boolean;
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
  /** 0484: the account's FAL is verified and current («مرخّص من فال»): asked once, not again until it ends. */
  falVerified: boolean;
  emailVerified: boolean;
  /** `app_is_moderator()`: stepped up on THIS sign-in — not whether the account is on the moderators list, which a
   *  listed moderator who has not stepped up is (moderatorStanding, 0346). While the owner's switch is open (0403,
   *  app_config `moderator_second_factor`) there is no step-up to take and a listed moderator on a live sign-in is true here. */
  isModerator: boolean;
  createdAt: string;
  /** Present when the account has a contractor profile, and null otherwise. */
  contractor: MeContractor | null;
  /**
   * S-R (owner, 12 Nov 2026): the profile's rating card — every kind the account received, combined (the average of the three, 14 Nov) and each on
   * its own, from the counters (`account_ratings`, 0402) in this same read. Every account has it, a customer's as a contractor's;
   * an account never rated has zeros and null averages. The card opens GET /api/v1/me/ratings, which answers the same summary.
   */
  ratings: RatingSummary;
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
const num = (v: unknown): number | null => (v == null ? null : Number(v));

/** B1. The caller's own account, or null when it has none (a row gone since sign-in). */
export async function readMe(tx: Tx): Promise<MeView | null> {
  const { rows: [a] } = await tx.query(
    `SELECT a.id, a.phone, a.name, a.slug, a.signed_up_as::text AS role, a.city_id, c.name_ar AS city_name,
            a.region_id, a.image_url, a.about_me, a.locale, a.verification_status::text AS verification_status,
            a.verified_at, a.nafath_verified_at IS NOT NULL AS nafath, account_fal_current(a.id) AS fal, a.email_verified_at IS NOT NULL AS email_verified,
            a.created_at, app_is_moderator() AS moderator,
            p.account_id IS NOT NULL AS has_profile, p.is_available, p.hourly_rate_minor, p.hourly_rate_text,
            p.contact_phone, p.contact_phone_proved_at IS NOT NULL AS contact_proved,
            p.whatsapp_phone, p.whatsapp_phone_proved_at IS NOT NULL AS whatsapp_proved, p.website, p.team_size, p.founded_year, p.travel_radius_km,
            p.min_project_value, p.max_project_value, p.services_freetext, p.rating_count, p.rating_avg,
            ${ratingSummaryColumns('r')}
       FROM accounts a
       LEFT JOIN cities c ON c.id = a.city_id
       LEFT JOIN contractor_profiles p ON p.account_id = a.id
       LEFT JOIN account_ratings r ON r.account_id = a.id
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
      contactPhoneProved: a.contact_proved === true,
      whatsappPhone: (a.whatsapp_phone as string | null) ?? null,
      whatsappPhoneProved: a.whatsapp_proved === true,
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
    falVerified: a.fal === true,
    emailVerified: a.email_verified === true,
    isModerator: a.moderator === true,
    createdAt: iso(a.created_at)!,
    contractor,
    ratings: ratingSummaryFrom(a),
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

/**
 * THE COLUMNS' REAL LIMITS, checked here so every caller gets `invalid` and not a
 * constraint error — the route's schema is one caller, the website's server code will be
 * another. Each is the tighter of the CHECK and the column's type: `team_size` is a
 * smallint, so 0030's CHECK of 100 000 was never reachable and 40 000 was a 500
 * (mokawlon-a0, 14). Held to the database by a test that saves each maximum.
 */
export const LIMITS = {
  text: { name: 120, aboutMe: 2000, hourlyRateText: 40, website: 300 },
  int: {
    hourlyRateMinor: [0, 10_000_000_000], teamSize: [0, 32_767], foundedYear: [1900, 2200],
    travelRadiusKm: [0, 2000], minProjectValue: [0, Number.MAX_SAFE_INTEGER], maxProjectValue: [0, Number.MAX_SAFE_INTEGER],
  },
} as const;

/**
 * A person's name, as both writers of `accounts.name` take it: B2 here, and A3's `register` (auth.ts), which took
 * any name its schema did not refuse until the W-1 round-2 review (Y3) — `!!!`, or a zero-width space alone.
 * Trimmed; with a letter or a digit in it, not only a length, because zero-width characters survive trim() and made
 * an invisible name in the directory (mokawlon-a0, 14); and at most LIMITS.text.name characters counted BY CODE
 * POINT, as the column's CHECK counts them (char_length) and as the routes' schemas do. `.length` counts UTF-16
 * units: B2 refused a name the column takes, one with emoji in it. Null when it is not a name.
 */
export function acceptedName(raw: string): string | null {
  const name = raw.trim();
  return /[\p{L}\p{N}]/u.test(name) && [...name].length <= LIMITS.text.name ? name : null;
}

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
    const name = acceptedName(patch.name);
    if (name === null) return { outcome: 'invalid', field: 'name' };
    patch = { ...patch, name };
  }
  if (patch.aboutMe !== undefined && patch.aboutMe.length > LIMITS.text.aboutMe) return { outcome: 'invalid', field: 'aboutMe' };
  for (const [field, column] of ACCOUNT_COLUMNS) if (patch[field] !== undefined) set(column, patch[field]);
  if (patch.cityId !== undefined) {
    if (patch.cityId === null) { set('city_id', null); set('region_id', null); } else {
      // Any city of the catalogue, a region's own entry included: it is the region's seat city, which both
      // apps' pickers offer and the old data holds (the owner, 22 October 2026).
      const { rows: [c] } = await tx.query('SELECT region_id FROM cities WHERE id = $1', [patch.cityId]);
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
    // Locked: the min/max pair below is checked against this row, and a concurrent patch
    // must not change the other half between the check and the write.
    const { rows: [p] } = await tx.query(
      'SELECT min_project_value, max_project_value FROM contractor_profiles WHERE account_id = app_account_id() FOR UPDATE');
    if (!p) return { outcome: 'not_a_contractor' };
    // The PAIR, against the row as it will be: `max` alone below a stored `min` was a 500
    // from the table's CHECK (mokawlon-a0, 14).
    const min = c.minProjectValue !== undefined ? c.minProjectValue : num(p.min_project_value);
    const max = c.maxProjectValue !== undefined ? c.maxProjectValue : num(p.max_project_value);
    if (min !== null && max !== null && max < min) {
      return { outcome: 'invalid', field: c.maxProjectValue !== undefined ? 'maxProjectValue' : 'minProjectValue' };
    }
    for (const [field, column] of PROFILE_COLUMNS) {
      if (c[field] === undefined) continue;
      let value: unknown = c[field];
      if (field in LIMITS.int && value !== null) {
        const [lo, hi] = LIMITS.int[field as keyof typeof LIMITS.int];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < lo || value > hi) return { outcome: 'invalid', field };
      }
      if (field in LIMITS.text && typeof value === 'string' && value.length > LIMITS.text[field as keyof typeof LIMITS.text]) {
        return { outcome: 'invalid', field };
      }
      if ((field === 'contactPhone' || field === 'whatsappPhone') && value !== null) {
        const { rows: [n] } = await tx.query('SELECT complaint_phone($1) AS p', [value]);
        if (typeof n?.p !== 'string' || !/^\+[0-9]{6,15}$/.test(n.p)) return { outcome: 'invalid', field };
        value = n.p;
      }
      if (field === 'website' && value !== null) {
        // Stored as PARSED, not as typed: the parser drops tabs and newlines and the check
        // passed on its result while the raw string was saved (mokawlon-a0, 14). `href`
        // also gives an internationalised host in its punycode form.
        const href = webAddress(String(value));
        if (href === null || href.length > LIMITS.text.website) return { outcome: 'invalid', field };
        value = href;
      }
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

/**
 * A contractor's website, as it will be stored: http or https, no credentials, and a host
 * of two or more non-empty labels (`http://./` has a dot and no name). Its parsed `href`,
 * or null.
 */
function webAddress(raw: string): string | null {
  try {
    const u = new URL(raw);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username !== '' || u.password !== '') return null;
    const labels = u.hostname.split('.');
    if (labels.length < 2 || labels.some((l) => l === '')) return null;
    return u.href;
  } catch {
    return null;
  }
}

export type ServicesOutcome =
  | { outcome: 'updated' } | { outcome: 'not_a_contractor' } | { outcome: 'unknown_trade' } | { outcome: 'trade_retired' };

/**
 * B3. Replaces the caller's trades with `tradeIds`, in that order; the first is the one
 * they lead with. At most twenty, each once — the route's schema holds both. A trade that
 * is not in the catalogue is refused, and the old list stays; so is one the app no longer
 * offers (0575, legal issue 19: «عامل»), even one the account holds: the app leaves it out.
 */
export async function setServices(tx: Tx, tradeIds: number[]): Promise<ServicesOutcome> {
  // Locked, so two saves of one account's list queue rather than both deleting and then
  // colliding on the primary key — a double-submit was a 500 (mokawlon-a0, 14).
  const { rows: [p] } = await tx.query('SELECT 1 AS ok FROM contractor_profiles WHERE account_id = app_account_id() FOR UPDATE');
  if (!p) return { outcome: 'not_a_contractor' };
  if (tradeIds.length) {
    const { rows: [k] } = await tx.query(
      'SELECT count(*)::int AS n, count(*) FILTER (WHERE retired)::int AS retired FROM trades WHERE id = ANY($1::smallint[])', [tradeIds]);
    if (Number(k?.n) !== tradeIds.length) return { outcome: 'unknown_trade' };
    if (Number(k?.retired) > 0) return { outcome: 'trade_retired' };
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

/**
 * Is the CALLER's session elevated right now? (batch 23, the first /admin guard.)
 *
 * `app_is_moderator()` takes no argument and answers about `app_session_id()` alone (0020):
 * live session, live elevation on its family, live `moderators` row. There is nothing to ask
 * it about anybody else, which is why the guard is one statement and not a query somebody
 * could widen.
 *
 * It lives in core rather than in the route because the partition rule says so, and the rule
 * was right: a route that runs its own SQL is a statement no core test covers — adding this
 * to `auth-routes.ts` moved that file into the "writes" set and pulled `totp.ts` over the
 * shared-by-two-readers line, which is how the rule announced it.
 */
export async function amModerator(tx: Tx): Promise<boolean> {
  const { rows: [r] } = await tx.query('SELECT app_is_moderator() AS v');
  return r?.v === true;
}

/**
 * Where the CALLER stands as a moderator, for a page that must tell «not for you» from «prove it is you» (the website's
 * /admin gate): `elevated`, amModerator's step-up; `listed`, on the moderators list and not revoked but not stepped up on
 * this sign-in (`app_is_listed_moderator()`, 0346); `none`, neither. One statement, both answers about the caller alone.
 * With the owner's switch open (0403) a listed moderator on a live sign-in is `elevated` from the start, and `listed` is not reached.
 *
 * The list was readable to the gate only as B1's `isModerator`, which is app_is_moderator() too, so the two questions
 * were one and a moderator who had not stepped up read as `none` (the site lane's reviewer, W-12 F0). Not a guard: what a
 * moderator may do is app_is_moderator()'s, on every door and policy.
 */
export async function moderatorStanding(tx: Tx): Promise<'none' | 'listed' | 'elevated'> {
  const { rows: [r] } = await tx.query('SELECT app_is_listed_moderator() AS listed, app_is_moderator() AS elevated');
  return r?.elevated === true ? 'elevated' : r?.listed === true ? 'listed' : 'none';
}

// ---------------------------------------------------------------------------------------
// The profile picture (B2's imageUrl, 0235)

export type PhotoOutcome = { outcome: 'done'; url: string } | { outcome: 'unknown' | 'not_ready' };

/**
 * B2. NOT A URL — the id of an upload the caller made, whose bytes the store confirmed were
 * what was signed (0233). A URL from a client is a URL to anywhere: another account's
 * picture, a pixel on somebody else's server that logs everyone who opens the directory, or
 * forty megabytes the phones pay for. `accounts.image_url` is a locked column, so this door
 * is the only writer of it and a handler bug cannot become one.
 *
 * The picture it replaces is DETACHED, and the worker sweeps detached uploads an hour later:
 * a replaced photo is a finished upload nobody references, which the abandoned-upload sweep
 * would never have looked at.
 */
export async function setPhoto(tx: Tx, uploadId: string): Promise<PhotoOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, url FROM account_photo_set($1)', [uploadId]);
  switch (r?.outcome) {
    case 'done': return { outcome: 'done', url: String(r.url) };
    case 'unknown': case 'not_ready': return { outcome: r.outcome };
    default: throw new Error(`account_photo_set answered '${String(r?.outcome)}'`);
  }
}

/** And taking it off: the same detach, so the object stops being served. */
export async function clearPhoto(tx: Tx): Promise<void> {
  const { rows: [r] } = await tx.query('SELECT account_photo_clear() AS outcome');
  if (r?.outcome !== 'done') throw new Error(`account_photo_clear answered '${String(r?.outcome)}'`);
}

// ---------------------------------------------------------------------------------------
// The portfolio: past work a contractor publishes (B4/B5, 0237)

export interface PortfolioItem {
  id: string;
  title: string;
  note: string;
  imageUrl: string;
  /** Every picture of the project in order, the cover first (0365); `[imageUrl]` for a one-picture project. */
  photos: string[];
  /**
   * The same pictures with the upload behind each, for the owner's edit (GALLERY-EDIT, 0368): an edit sends an
   * uploaded one back as `{uploadId}` and one with `uploadId` null — the migration's — as `{keep: url}`.
   */
  gallery: { uploadId: string | null; url: string }[];
  cityId: number | null;
  completedOn: string | null;
  projectValue: number | null;
  isHidden: boolean;
  addedAt: string;
}

/** The caller's own, hidden rows included — this is their list, not the public gallery. */
export async function readPortfolio(tx: Tx): Promise<PortfolioItem[]> {
  const { rows } = await tx.query(
    // A DAY, FORMATTED BY THE DATABASE. `date` arrives as a JS Date at LOCAL midnight, and
    // `toISOString()` then converts it to UTC — which in Riyadh (+03) moves it to the
    // previous day. Measured: a project finished on 2026-03-01 came back as 2026-02-28.
    // A date is a day, not an instant, so it never becomes a Date at all.
    `SELECT p.id, p.title, p.note, p.image_url, p.city_id,
            to_char(p.completed_on, 'YYYY-MM-DD') AS completed_on,
            p.project_value, p.is_hidden, p.created_at,
            -- One read of the pictures (REVIEW-GE F8): \`photos\` is this list's addresses, in its order.
            jsonb_build_array(jsonb_build_object('uploadId', p.upload_id, 'url', p.image_url))
              || coalesce((SELECT jsonb_agg(jsonb_build_object('uploadId', x.upload_id, 'url', x.image_url) ORDER BY x.ordinal)
                             FROM contractor_portfolio_photos x WHERE x.portfolio_id = p.id), '[]'::jsonb) AS gallery
       FROM contractor_portfolio p WHERE p.account_id = app_account_id()
      ORDER BY p.ordinal, p.id`);
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title ?? ''),
    note: String(r.note ?? ''),
    imageUrl: String(r.image_url),
    ...((gallery) => ({ photos: projectPhotos(gallery.map((g) => g.url), String(r.image_url)), gallery }))(
      (Array.isArray(r.gallery) ? r.gallery : []).map((g: { uploadId?: unknown; url?: unknown }) => ({
        uploadId: g.uploadId === null || g.uploadId === undefined ? null : String(g.uploadId),
        url: String(g.url),
      }))),
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    completedOn: r.completed_on === null || r.completed_on === undefined ? null : String(r.completed_on),
    projectValue: r.project_value === null || r.project_value === undefined ? null : Number(r.project_value),
    isHidden: r.is_hidden === true,
    addedAt: new Date(r.created_at as string).toISOString(),
  }));
}

export interface PortfolioAdd {
  uploadIds: string[];
  title?: string;
  note?: string;
  cityId?: number | null;
  completedOn?: string | null;
  projectValue?: number | null;
}
export type PortfolioOutcome =
  | { outcome: 'added'; added: number }
  | { outcome: 'not_a_contractor' | 'too_many' | 'too_many_photos' | 'unknown_city' | 'unknown_photo'
      | 'already_used' | 'duplicate_photo' };

/**
 * B4. The pictures are UPLOAD IDS, checked the same way the profile photo is (0235), and
 * `trade_ids`/`city_id` are copied from the account by the database — a client that chose
 * them would be filing its work under trades it does not have, and the gallery's filters are
 * what that would turn into advertising space.
 */
export async function addPortfolio(tx: Tx, p: PortfolioAdd): Promise<PortfolioOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, added FROM portfolio_add($1::uuid[], $2, $3, $4::smallint, $5::date, $6::bigint)',
    [p.uploadIds, p.title ?? '', p.note ?? '', p.cityId ?? null, p.completedOn ?? null, p.projectValue ?? null]);
  switch (r?.outcome) {
    case 'added': return { outcome: 'added', added: Number(r.added) };
    case 'not_a_contractor': case 'too_many': case 'too_many_photos':
    case 'unknown_city': case 'unknown_photo': case 'already_used': case 'duplicate_photo':
      return { outcome: r.outcome };
    default: throw new Error(`portfolio_add answered '${String(r?.outcome)}'`);
  }
}

export type PortfolioPhotosOutcome =
  | { outcome: 'set'; photos: number }
  | { outcome: 'unknown' | 'too_many_photos' | 'duplicate_photo' | 'unknown_photo' | 'already_used'
      | 'photo_has_upload' | 'photo_gone' };

/**
 * B6 (GALLERY-EDIT, 0368). A published project's pictures, replaced by one ordered list: the first the cover, each an
 * upload of the caller's or — for the migration's picture, which has none — its address kept (0302's rule). What the
 * list no longer names is let go in the same call. A project that is not the caller's is `unknown`, as in B5.
 */
export async function setPortfolioPhotos(tx: Tx, id: string, list: DraftPhoto[]): Promise<PortfolioPhotosOutcome> {
  if (list.length === 0) throw new Error('a project keeps at least its cover; B5 removes one');
  const { rows: [r] } = await tx.query('SELECT outcome, photos FROM portfolio_photos_put($1, $2::jsonb)', [id, putJson(list)]);
  switch (r?.outcome) {
    case 'set': return { outcome: 'set', photos: Number(r.photos) };
    case 'unknown': case 'too_many_photos': case 'duplicate_photo': case 'unknown_photo': case 'already_used':
    case 'photo_has_upload': case 'photo_gone':
      return { outcome: r.outcome };
    default: throw new Error(`portfolio_photos_put answered '${String(r?.outcome)}'`);
  }
}

/** B5. The row goes and its picture is let go, for the worker to remove an hour later. */
export async function removePortfolio(tx: Tx, id: string): Promise<'removed' | 'unknown'> {
  const { rows: [r] } = await tx.query('SELECT portfolio_remove($1) AS outcome', [id]);
  if (r?.outcome !== 'removed' && r?.outcome !== 'unknown') {
    throw new Error(`portfolio_remove answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

// ---------------------------------------------------------------------------------------
// Proving a typed number (owner decision BE, 0222)
// ---------------------------------------------------------------------------------------

export type ContactKind = 'contact' | 'whatsapp';

/**
 * The stored form of a proof code: HMAC under the sign-in pepper, bound to the contractor
 * and the kind, so a code for one cannot be replayed as the other's. The number is not in
 * it — the database holds the number the code went to, and refuses if it has changed.
 */
export const proofHash = (pepper: Buffer, accountId: string, kind: ContactKind, code: string): Buffer =>
  createHmac('sha256', pepper).update(`contact-proof:${accountId}:${kind}:${code}`).digest();

export type ProofRequest =
  | { outcome: 'sent'; phone: string }
  | { outcome: 'cooldown'; retryAfterSeconds: number }
  | { outcome: 'not_a_contractor' | 'no_number' | 'already_proved' | 'daily_limit' };

/**
 * Charges the meters and stores a code's hash for the caller's own `kind` number. The CODE
 * is the caller's to send: this answers the number to send it to, and only on 'sent'.
 */
export async function requestContactProof(tx: Tx, kind: ContactKind, codeHash: Buffer): Promise<ProofRequest> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, phone, retry_after FROM contact_proof_issue($1, $2)', [kind, codeHash]);
  switch (r?.outcome) {
    case 'sent': return { outcome: 'sent', phone: String(r.phone) };
    case 'cooldown': return { outcome: 'cooldown', retryAfterSeconds: Number(r.retry_after ?? 60) };
    case 'not_a_contractor': case 'no_number': case 'already_proved': case 'daily_limit':
      return { outcome: r.outcome };
    default: throw new Error(`contact_proof_issue answered '${String(r?.outcome)}'`);
  }
}

export type ProofCheck =
  | { outcome: 'proved' }
  | { outcome: 'wrong_code'; attemptsRemaining: number }
  | { outcome: 'no_pending_code' | 'expired' | 'too_many_attempts' };

/** Checks a code. A wrong one is counted and COMMITS: it is an outcome, never a throw. */
export async function verifyContactProof(tx: Tx, kind: ContactKind, codeHash: Buffer): Promise<ProofCheck> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, attempts_remaining FROM contact_proof_verify($1, $2)', [kind, codeHash]);
  switch (r?.outcome) {
    case 'ok': return { outcome: 'proved' };
    case 'wrong_code': return { outcome: 'wrong_code', attemptsRemaining: Number(r.attempts_remaining ?? 0) };
    case 'no_pending_code': case 'expired': case 'too_many_attempts': return { outcome: r.outcome };
    default: throw new Error(`contact_proof_verify answered '${String(r?.outcome)}'`);
  }
}

// ---------------------------------------------------------------------------------------
// B6 — delete the account, with a code (owner decisions of 17 September and BG)
// ---------------------------------------------------------------------------------------
//
// A SOFT delete that erases nothing (0210): the account is marked deleted, its open
// requests close, every sign-in ends, its push tokens and any moderator standing retire.
// And since BG (0224) it needs a fresh code sent to the account's OWN login number: a
// signed-in token alone — a stolen one, an unlocked phone, a mis-tap — ends nothing. The
// app role cannot call `account_delete` at all any more; only the confirm function can.
//
// Afterwards the number cannot sign in or register again: the account keeps it (11 Sep).

/** A deletion code's stored form: HMAC under the sign-in pepper, bound to the account. */
export const deleteCodeHash = (pepper: Buffer, accountId: string, code: string): Buffer =>
  createHmac('sha256', pepper).update(`account-delete:${accountId}:${code}`).digest();

export type DeleteCodeRequest =
  | { outcome: 'sent'; phone: string }
  | { outcome: 'cooldown'; retryAfterSeconds: number }
  | { outcome: 'daily_limit' | 'no_number' };

/** Stores a deletion code's hash and answers the account's own number to send it to. */
/**
 * The caller's own login number, or null: what the contact proof asks to know whether the caller is a tester account
 * (me-routes.ts, `issueCode`). The account's own row, under its own policy; nothing else is read.
 */
export async function myLoginPhone(tx: Tx): Promise<string | null> {
  const { rows: [r] } = await tx.query('SELECT phone FROM accounts WHERE id = app_account_id()');
  return typeof r?.phone === 'string' ? r.phone : null;
}
export async function requestDeleteCode(tx: Tx, codeHash: Buffer): Promise<DeleteCodeRequest> {
  const { rows: [r] } = await tx.query('SELECT outcome, phone, retry_after FROM account_delete_code_issue($1)', [codeHash]);
  switch (r?.outcome) {
    case 'sent': return { outcome: 'sent', phone: String(r.phone) };
    case 'cooldown': return { outcome: 'cooldown', retryAfterSeconds: Number(r.retry_after ?? 60) };
    case 'daily_limit': case 'no_number': return { outcome: r.outcome };
    default: throw new Error(`account_delete_code_issue answered '${String(r?.outcome)}'`);
  }
}

export type DeleteOutcome =
  | { outcome: 'deleted' }
  | { outcome: 'wrong_code'; attemptsRemaining: number }
  | { outcome: 'no_pending_code' | 'expired' | 'too_many_attempts' };

/** B6. Checks the code and, if right, deletes the account in the same transaction. A wrong code is counted and COMMITS. */
export async function deleteMe(tx: Tx, codeHash: Buffer): Promise<DeleteOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, attempts_remaining FROM account_delete_confirm($1)', [codeHash]);
  switch (r?.outcome) {
    case 'deleted': return { outcome: 'deleted' };
    case 'wrong_code': return { outcome: 'wrong_code', attemptsRemaining: Number(r.attempts_remaining ?? 0) };
    case 'no_pending_code': case 'expired': case 'too_many_attempts': return { outcome: r.outcome };
    default: throw new Error(`account_delete_confirm answered '${String(r?.outcome)}'`);
  }
}

// ---------------------------------------------------------------------------------------
// Legal issue 28-a, batch B (0578) — a person changes the number they sign in with
// ---------------------------------------------------------------------------------------
//
// Two codes, one to the current number and one to the new, and the change lands only with both: the current one proves the
// account is the person's, the new one that the number is. The number left never signs in again (0578's header).

/** A number change's code, stored as an HMAC under the sign-in pepper, bound to the account and to its side. */
export const phoneChangeHash = (pepper: Buffer, accountId: string, side: 'old' | 'new', code: string): Buffer =>
  createHmac('sha256', pepper).update(`phone-change:${side}:${accountId}:${code}`).digest();

export type PhoneChangeRequest =
  | { outcome: 'sent'; oldPhone: string; newPhone: string }
  | { outcome: 'cooldown'; retryAfterSeconds: number }
  | { outcome: 'daily_limit' | 'no_number' | 'same_number' };

/** Stores the two codes' hashes and answers the two numbers to send them to: the account's own, and the new one. */
export async function requestPhoneChange(tx: Tx, newPhone: string, oldHash: Buffer, newHash: Buffer): Promise<PhoneChangeRequest> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, old_phone, new_phone, retry_after FROM phone_change_issue($1, $2, $3)', [newPhone, oldHash, newHash]);
  switch (r?.outcome) {
    case 'sent': return { outcome: 'sent', oldPhone: String(r.old_phone), newPhone: String(r.new_phone) };
    case 'cooldown': return { outcome: 'cooldown', retryAfterSeconds: Number(r.retry_after ?? 60) };
    case 'daily_limit': case 'no_number': case 'same_number': return { outcome: r.outcome };
    default: throw new Error(`phone_change_issue answered '${String(r?.outcome)}'`);
  }
}

export type PhoneChangeOutcome =
  | { outcome: 'changed' }
  | { outcome: 'wrong_code'; attemptsRemaining: number }
  | { outcome: 'no_pending_code' | 'expired' | 'too_many_attempts' | 'phone_taken' };

/** Checks both codes and, if both are right, changes the number in the same transaction. A wrong pair is counted and COMMITS. */
export async function confirmPhoneChange(tx: Tx, oldHash: Buffer, newHash: Buffer): Promise<PhoneChangeOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, attempts_remaining FROM phone_change_confirm($1, $2)', [oldHash, newHash]);
  switch (r?.outcome) {
    case 'changed': return { outcome: 'changed' };
    case 'wrong_code': return { outcome: 'wrong_code', attemptsRemaining: Number(r.attempts_remaining ?? 0) };
    case 'no_pending_code': case 'expired': case 'too_many_attempts': case 'phone_taken': return { outcome: r.outcome };
    default: throw new Error(`phone_change_confirm answered '${String(r?.outcome)}'`);
  }
}

export type DataCopyOutcome =
  | { outcome: 'ok'; copy: Record<string, unknown> }
  | { outcome: 'too_soon'; retryAfterSeconds: number };

/**
 * Legal issue 28-a (0577): a copy of the caller's own data, as the data law gives a person the right to take one. The
 * database builds it, decides what is the caller's, and records the request in the same transaction; one copy in ten
 * minutes, and a second ask inside them answers `too_soon` and records nothing.
 */
export async function myDataCopy(tx: Tx): Promise<DataCopyOutcome> {
  const { rows: [r] } = await tx.query('SELECT account_data_copy() AS r');
  const o = r?.r as { outcome?: unknown; copy?: unknown; retry_after_seconds?: unknown } | undefined;
  switch (o?.outcome) {
    case 'ok': return { outcome: 'ok', copy: o.copy as Record<string, unknown> };
    case 'too_soon': return { outcome: 'too_soon', retryAfterSeconds: Number(o.retry_after_seconds ?? 600) };
    default: throw new Error(`account_data_copy answered '${String(o?.outcome)}'`);
  }
}

// ---------------------------------------------------------------------------------------
// U1, U2 — uploading a file
// ---------------------------------------------------------------------------------------

export type UploadKind = 'public_image' | 'verification_doc' | 'chat_image';

/**
 * A photo's two smaller sizes (0295): the app's ladder (`image_variants.dart`), by the app's own
 * suffixes. The full size is the base key itself.
 */
export const RUNGS = [{ name: 'medium', suffix: '_m' }, { name: 'small', suffix: '_s' }] as const;
export type RungName = (typeof RUNGS)[number]['name'];
export type RungBytes = Record<RungName, number>;

/**
 * A size's key beside its base: the suffix before the last extension — `ImageVariants.pathFor`'s
 * rule, character for character (a dot inside a directory, or at the very start, is not an
 * extension). One rule on both sides, held by the same cases.
 */
export function rungKey(key: string, suffix: string): string {
  const separator = key.lastIndexOf('/');
  const dot = key.lastIndexOf('.');
  if (dot <= separator || dot <= 0) return key + suffix;
  return key.slice(0, dot) + suffix + key.slice(dot);
}

/** `publicKey` is null for the three private kinds: they are served where they were signed. */
export interface UploadKeys {
  objectKey: string;
  publicKey: string | null;
  /** What the signature promised, so a caller can refuse BEFORE it moves anything (0233). */
  bytes: number;
  contentType: string;
  /** The smaller sizes' signed bytes, or null for an object signed alone (0295). */
  rungs: RungBytes | null;
}

export type SignOutcome =
  | { outcome: 'signed'; id: string; objectKey: string }
  | { outcome: 'unsupported_type' | 'unsupported_rungs' | 'too_large' | 'daily_limit' };

/**
 * U1. The DATABASE mints the key (0230): a client that chose its own could write over
 * somebody else's object, or put a file where the public bucket serves it. What comes back
 * is the id to complete with and the key to sign a PUT for — never a URL to anywhere else.
 */
export async function signUpload(
  tx: Tx, kind: UploadKind, contentType: string, bytes: number, rungs: RungBytes | null = null,
): Promise<SignOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, id, object_key FROM upload_sign($1::upload_kind, $2, $3, $4, $5)',
    [kind, contentType, bytes, rungs?.medium ?? null, rungs?.small ?? null]);
  switch (r?.outcome) {
    case 'signed': return { outcome: 'signed', id: String(r.id), objectKey: String(r.object_key) };
    case 'unsupported_type': case 'unsupported_rungs': case 'too_large': case 'daily_limit': return { outcome: r.outcome };
    default: throw new Error(`upload_sign answered '${String(r?.outcome)}'`);
  }
}

export type CompleteOutcome =
  | { outcome: 'done'; url: string | null }
  | { outcome: 'unknown' | 'mismatch' };

/**
 * Where the caller's own bytes are now, and — for a public image — where they go (0233).
 *
 * METERED (0234): U2 asks the store twice on the miss path, so asking is charged, three
 * hundred a day. The charge is taken before the row is looked up, so `unknown` costs what an
 * answer costs. The meter counts COMPLETIONS, not store operations: since 0295 a photo with its
 * sizes costs up to six heads and three moves per completion, so three hundred completions
 * bound the store at a few thousand operations a day (c8, 59a audit).
 */
export async function uploadKeys(tx: Tx, id: string): Promise<UploadKeys | 'unknown' | 'daily_limit'> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, object_key, public_key, bytes, content_type, medium_bytes, small_bytes FROM upload_completing($1)', [id]);
  if (r?.outcome === 'daily_limit' || r?.outcome === 'unknown') return r.outcome;
  if (r?.outcome !== 'ok') throw new Error(`upload_completing answered '${String(r?.outcome)}'`);
  const sized = r.medium_bytes !== null && r.medium_bytes !== undefined;
  const keys: UploadKeys = {
    objectKey: String(r.object_key),
    publicKey: r.public_key === null || r.public_key === undefined ? null : String(r.public_key),
    bytes: Number(r.bytes),
    contentType: String(r.content_type),
    rungs: sized ? { medium: Number(r.medium_bytes), small: Number(r.small_bytes) } : null,
  };
  // EVERY NUMBER FINITE, adjacent to where it is read (mokawlon-a0, 19b): a SELECT that omits
  // a column this maps makes `Number(undefined)` NaN, every comparison below false, and every
  // upload refused — silently, and only in the arm a test with weak assertions never checks.
  if (!Number.isFinite(keys.bytes)) throw new Error('upload_completing did not answer a size');
  if (keys.rungs && !(Number.isFinite(keys.rungs.medium) && Number.isFinite(keys.rungs.small))) {
    throw new Error('upload_completing did not answer the sizes of a photo signed with them');
  }
  return keys;
}

/**
 * U2. `bytes` and `contentType` are what the STORE reported for the object, never what the
 * client said: the signature promised a size and a type, and this is where that promise is
 * kept. `publicUrl` is recorded only for a public image; the private kinds are served by a
 * signed GET to whoever may see them.
 *
 * For a public image this is the PROMOTION (0233): the caller says the bytes have been moved
 * to the public address, and the row follows them.
 */
export async function completeUpload(
  tx: Tx, id: string, bytes: number, contentType: string, publicUrl: string | null,
  rungs: RungBytes | null = null,
): Promise<CompleteOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, url FROM upload_complete($1, $2, $3, $4, $5, $6)',
    [id, bytes, contentType, publicUrl, rungs?.medium ?? null, rungs?.small ?? null]);
  switch (r?.outcome) {
    case 'done': return { outcome: 'done', url: r.url === null || r.url === undefined ? null : String(r.url) };
    case 'unknown': case 'mismatch': return { outcome: r.outcome };
    default: throw new Error(`upload_complete answered '${String(r?.outcome)}'`);
  }
}
