// منصة مقاولون — a contractor's old address, asked through the caller's meter (legal issue 31e, migration 0582).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Dec 2026: «31-fix them all». A contractor's page on the old site was `/contractor/+9665…`, and following
// such an address answers whether a phone number is a contractor's and whose page it is. 0582 makes the database answer
// it only through `slug_resolve_worker`, which charges the caller first (30 an hour, 100 a day) and refuses by the
// constraint `rate_limited` before it looks: `slug_resolve` itself now refuses the `worker` entity. This file is the one
// way core asks it, used by every door that reaches such an address — `resolveContractor` (the contractor page, its
// reviews and photos, in the API and in the site's own server code) and `resolveTarget` (H12, a notification's target).
import { isIPv4, isIPv6 } from 'node:net';
import { type Queryer } from './contractors.ts';

/** The caller asked for more old contractor addresses than the meter allows; the route answers 429. */
export class LegacyAddressLimited extends Error {
  constructor() {
    super('too many old contractor addresses asked by one caller');
    this.name = 'LegacyAddressLimited';
  }
}

/** An IPv6 address as its eight groups, each without leading zeros: `::` expanded, a zone dropped, a dotted tail folded. */
function groups6(address: string): string[] {
  let a = address.split('%')[0].toLowerCase();
  const dotted = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (dotted) {
    const [p, q, r, s] = dotted.slice(2).map(Number);
    a = `${dotted[1]}${((p << 8) | q).toString(16)}:${((r << 8) | s).toString(16)}`;
  }
  const [head, tail] = a.split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? [] : (tail ? tail.split(':') : []);
  const all = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return all.map((g) => parseInt(g || '0', 16).toString(16));
}

/**
 * Who is charged: the address the request came from, as the API sees it (`req.ip`, which honours TRUST_PROXY).
 *
 * An IPv4 address is itself, and one written inside IPv6 (`::ffff:203.0.113.7`) is the same caller. An IPv6 address is
 * its /64: one home or phone line is handed a whole /64 and can write any address in it, so a meter keyed on the full
 * address would give one caller 2^64 meters. A caller with no address — the site's in-process calls, until they pass the
 * visitor's — is 'unnamed', one meter shared by all of them: a door that names nobody is metered, never free. Anything
 * else (not an address at all) is charged as written, cut to the length the database keeps.
 */
export function callerKey(ip: string | null | undefined): string {
  const s = (ip ?? '').trim();
  if (s === '') return 'unnamed';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(s);
  if (mapped && isIPv4(mapped[1])) return mapped[1];
  if (isIPv4(s)) return s;
  if (isIPv6(s.split('%')[0])) return `${groups6(s).slice(0, 4).join(':')}::/64`;
  return s.slice(0, 80);
}

/**
 * The account a contractor's old address went to, or null; charged to `caller` FIRST, so a refused caller learns
 * nothing about the address. Throws `LegacyAddressLimited` when the caller's meter is spent.
 *
 * Asked on a pool, never inside a caller's transaction: a refusal is raised in the database, and a raise there would
 * abort whatever else that transaction was doing.
 */
export async function resolveLegacyWorker(db: Queryer, address: string, caller: string | null | undefined): Promise<string | null> {
  try {
    const { rows } = await db.query('SELECT slug_resolve_worker($1, $2) AS id', [address, callerKey(caller)]);
    const id = rows[0]?.id;
    return id === null || id === undefined ? null : String(id);
  } catch (err) {
    if ((err as { constraint?: unknown } | null)?.constraint === 'rate_limited') throw new LegacyAddressLimited();
    throw err;
  }
}
