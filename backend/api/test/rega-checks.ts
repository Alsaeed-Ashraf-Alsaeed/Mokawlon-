// منصة مقاولون — test helpers for 0484: a REGA check recorded the way the API records it, through `rega_check_record`
// as the signed-in person, so a property draft can name it. Not a test file: imported by the property tests.
import type pg from 'pg';

// A licence is one advertisement's (A5: «مستخدم في إعلان آخر»), across every owner, so each draft needs its own number.
// Ten digits starting 73, from a per-process random base and a counter: two runs on one database do not meet.
let next = Math.floor(Math.random() * 90_000) * 1000;
export const freshLicence = (): string => `73${String(++next).padStart(8, '0')}`;

type Q = Pick<pg.Client, 'query'>;

/** One «تحقق الآن» REGA answered for `accountId`, made in its own transaction on the owner's connection. */
async function record(db: Q, accountId: string, kind: 'ad' | 'fal', number: string, type: string | null,
  cityId: number | null, outcome: string, days: number | null): Promise<string> {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [accountId]);
    const { rows: [r] } = await db.query(
      `SELECT rega_check_record($1, $2, $3, $4::smallint, $5,
                                CASE WHEN $6::int IS NULL THEN NULL
                                     ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $6::int END) AS id`,
      [kind, number, type, cityId, outcome, days]);
    await db.query('COMMIT');
    return String(r.id);
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

/** A valid ad licence check for this type and city, and the two fields a draft carries for it. */
export async function adCheck(db: Q, accountId: string,
  a: { number?: string; propertyType?: string; cityId?: number | null; days?: number } = {},
): Promise<{ adLicenseNumber: string; adLicenceCheckId: string }> {
  const number = a.number ?? freshLicence();
  const id = await record(db, accountId, 'ad', number, a.propertyType ?? 'villa', a.cityId ?? null, 'valid', a.days ?? 365);
  return { adLicenseNumber: number, adLicenceCheckId: id };
}

/** A valid FAL for the account: it becomes the account's, as `POST /rega/fal/check` makes it. */
export async function falCheck(db: Q, accountId: string, days = 365, number = '1100002222'): Promise<void> {
  await record(db, accountId, 'fal', number, null, null, 'valid', days);
}

/** An ad check REGA answered with something other than valid (its id, for a draft to name and be refused). */
export async function refusedAdCheck(db: Q, accountId: string, outcome: string, number = freshLicence()): Promise<string> {
  return record(db, accountId, 'ad', number, 'villa', null, outcome, null);
}
