// منصة مقاولون — a quote's negotiation rounds, as every reader answers them (D11's and D12's
// `thread`, D18's `rounds`; H5-1d). Its own module because both quote modules read it, and
// `application-read.ts` already imports from `application-write.ts` at load — the reverse import
// would be a cycle whose first victim is `QUOTE_COLUMNS`, built from `PROPOSED_STAGES_SQL` at load.
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Queryer } from './properties.ts';

export interface QuoteRound {
  ordinal: number;
  byId: string;
  byRole: 'customer' | 'contractor';
  kind: 'counter' | 'accepted' | 'declined';
  price: number;
  durationDays: number;
  note: string;
  at: string;
}

const roundOf = (x: Record<string, unknown>): QuoteRound => ({
  ordinal: Number(x.ordinal), byId: String(x.by_id),
  byRole: String(x.by_role) as QuoteRound['byRole'], kind: String(x.kind) as QuoteRound['kind'],
  // `pg` returns numeric as a string; every number here goes through Number.
  price: Number(x.price ?? 0), durationDays: Number(x.duration_days ?? 0),
  note: String(x.note ?? ''), at: new Date(x.at as string).toISOString(),
});

/** The rounds of every quote in [ids], in order, in ONE query — a page's negotiations, not a
 *  query per row. At most eight rounds a quote (`rounds_full`, 0262). */
export async function threadsOf(tx: Queryer, ids: string[]): Promise<Map<string, QuoteRound[]>> {
  const out = new Map<string, QuoteRound[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT application_id, ordinal, by_id, by_role::text AS by_role, kind::text AS kind,
            price, duration_days, note, at
       FROM negotiation_rounds
      WHERE application_id = ANY($1::uuid[]) ORDER BY application_id, ordinal`, [ids]);
  for (const x of rows) out.get(String(x.application_id))?.push(roundOf(x));
  return out;
}
