// منصة مقاولون — enrols a moderator's authenticator, by hand, from a machine holding the keys.
//
// The Postgres counterpart of `backend/tools/enrol-moderator.mjs`, and out of band for the
// same reason that one gives: the second factor is worth something only because it is
// not reachable through the thing it protects. An in-app "set up 2FA" screen would be
// reachable by whoever just took over the moderator's number — they would enrol their
// own authenticator. So there is no route for this, and the database function the app
// could call (`moderator_enrol`) is not wired to one.
//
//   DATABASE_URL=<the OWNER url> TOTP_KEK=<the key the API holds> \
//     node backend/api/src/enrol-moderator.ts +9665XXXXXXXX [--replace]
//
// It prints the secret and an `otpauth://` URI ONCE. Scan it into any TOTP app, then sign
// in and enter the six digits (A7). The database keeps only the secret sealed with
// `TOTP_KEK` for this moderator (`totp.ts`); nothing can read it back.
//
// The account must already be on the moderators list — who is a moderator is a separate
// decision, taken by adding the row. `--replace` issues a new secret for one already
// enrolled, and ends any elevation the old one made, since a replaced factor is usually
// a lost or exposed one. Moderator secrets are not migrated from Firebase: each moderator
// enrols again here.

import pg from 'pg';
import { generateSecret, provisioningUri, readKek, sealSecret } from './totp.ts';

interface Db { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

export type Enrolled = { ok: true; secret: string; uri: string } | { ok: false; reason: string };

export async function enrolModerator(db: Db, kek: Buffer, phone: string, replace = false): Promise<Enrolled> {
  // The app role cannot write the secret (0020); anything but the owner is a wrong URL.
  const who = String((await db.query('SELECT current_user AS u')).rows[0]?.u);
  if (who !== 'mokawlon_owner') return { ok: false, reason: `connected as ${who}; enrolment needs the owner url` };
  if (!/^\+[0-9]{8,15}$/.test(phone)) return { ok: false, reason: 'the number is written +9665XXXXXXXX' };
  const { rows: [m] } = await db.query(
    `SELECT a.id, mo.account_id IS NOT NULL AS listed, mo.revoked_at IS NOT NULL AS revoked, mo.enrolled_at IS NOT NULL AS enrolled
       FROM accounts a LEFT JOIN moderators mo ON mo.account_id = a.id WHERE a.phone = $1`, [phone]);
  if (!m) return { ok: false, reason: 'no account has that number' };
  if (!m.listed || m.revoked) return { ok: false, reason: 'that account is not a moderator: add it to the list first' };
  if (m.enrolled && !replace) return { ok: false, reason: 'already enrolled: run again with --replace to issue a new secret' };
  const id = String(m.id);
  const secret = generateSecret();
  await db.query('BEGIN');
  try {
    await db.query(
      'UPDATE moderators SET totp_secret_enc = $2, enrolled_at = now(), totp_last_step = NULL WHERE account_id = $1',
      [id, sealSecret(kek, id, secret)]);
    await db.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [id]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
  return { ok: true, secret, uri: provisioningUri(secret, phone) };
}

if (import.meta.main) {
  const [phone, flag] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  const kek = readKek(process.env.TOTP_KEK);
  if (!url) { console.error('DATABASE_URL is required: this never guesses a database'); process.exit(2); }
  if (!kek) { console.error('TOTP_KEK is required: 32 bytes of base64, the key the API holds'); process.exit(2); }
  if (!phone || (flag !== undefined && flag !== '--replace')) {
    console.error('usage: node backend/api/src/enrol-moderator.ts +9665XXXXXXXX [--replace]'); process.exit(2);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const out = await enrolModerator(client, kek, phone, flag === '--replace');
    if (!out.ok) { console.error(out.reason); process.exitCode = 1; } else {
      console.log(`secret: ${out.secret}\n${out.uri}\nShown once. Scan it now, then sign in and enter the six digits.`);
    }
  } finally {
    await client.end();
  }
}
