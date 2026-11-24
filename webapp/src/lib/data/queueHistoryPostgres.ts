// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

import { listingHistory } from "../../../../backend/core/src/listing-write.ts";
import { propertyHistory } from "../../../../backend/core/src/property-write.ts";
import { adHistory } from "../../../../backend/core/src/ad-write.ts";
import { requestHistory } from "../../../../backend/core/src/request-admin.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import type { Queryer } from "../../../../backend/core/src/properties.ts";
import { asVisitor } from "@/lib/auth/account";
import { advertSheet, historyRow, type HistoryRow, type HistoryTab, type HistoryTabOf, type QueueKind } from "@/lib/models/queueHistory";
import type { AdvertSheet, QueuedRow, RowNames } from "@/lib/models/queueTile";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";

export const HISTORY_PAGE = 50;

const READ: Record<QueueKind, (tx: Queryer, tab: HistoryTab, o: { cursor: string | null; limit: number }) => Promise<{ items: QueuedRow[]; nextCursor: string | null }>> = {
  listing: listingHistory, property: propertyHistory, ad: adHistory, request: requestHistory,
};

/**
 * What the catalogues name for a row: its city (and a property's and a project's district), and the trades an ad and a project are
 * filed under. The catalogues are the ones the pending queues read (kept in memory by the process, reloaded at most once a minute on a
 * miss): a name is a lookup, never a read of its own.
 */
async function namesOf(kind: QueueKind, r: QueuedRow): Promise<RowNames> {
  const place = (cityId: number | null, districtId: number | null) => places().cardPlaceNames({ cityId, districtId });
  switch (kind) {
    case "property": { const p = r as { cityId: number | null; districtId: number | null }; return { ...(await place(p.cityId, p.districtId)), trades: [] }; }
    case "listing": return { ...(await place((r as { cityId: number | null }).cityId, null)), trades: [] };
    case "ad": {
      const a = r as { cityId: number | null; tradeIds: number[] };
      return { ...(await place(a.cityId, null)), trades: await trades().tradeNames(a.tradeIds) };
    }
    case "request": {
      const q = r as { cityId: number | null; districtId: number | null; tradeIds: number[] };
      return { ...(await place(q.cityId, q.districtId)), trades: await trades().tradeNames(q.tradeIds) };
    }
  }
}

/**
 * G5: one page of a queue's history tab, as the moderator (core's xHistory, in-process), or null when no sign-in
 * reaches the database. A cursor the core did not mint (an edited address) is the tab's first page, said by `stale`.
 * «المكتملة» is a tab of the properties' and the goods' queues only, and the type says so (`HistoryTabOf`): core throws for it on
 * the others.
 *
 * Each row is the queue's own tile (the app's list tile) with its footer's facts, named by the catalogues. `view` is the id of the
 * advert the address asks to open (round 18, batch T): the page is read as it was, and that row alone is drawn whole, as the app
 * opens the advert from the queue's own row, with no read of its own — `sheet` is null where none was asked or the row is not on
 * the page (it changed since the list was read, and moved to the top).
 */
export async function queueHistoryPostgres<K extends QueueKind>(
  kind: K, tab: HistoryTabOf<K>, cursor: string | null, view: string | null = null,
): Promise<{ rows: HistoryRow[]; next: string | null; stale: boolean; sheet: AdvertSheet | null } | null> {
  const read = (c: string | null) => asVisitor((tx) => READ[kind](tx, tab as HistoryTab, { cursor: c, limit: HISTORY_PAGE }));
  let stale = false;
  let found;
  try {
    found = await read(cursor);
  } catch (err) {
    if (!(err instanceof BadCursorError) || cursor === null) throw err;
    stale = true;
    found = await read(null);
  }
  if (!found) return null;
  const named = await Promise.all(found.value.items.map(async (r) => ({ r, names: await namesOf(kind, r) })));
  const viewed = view === null ? undefined : named.find(({ r }) => r.id === view);
  return {
    rows: named.map(({ r, names }) => historyRow(kind, r, names)),
    next: found.value.nextCursor,
    stale,
    sheet: viewed ? advertSheet(kind, viewed.r, viewed.names) : null,
  };
}
