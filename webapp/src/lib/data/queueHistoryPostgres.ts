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
import { historyRow, type HistoryRow, type HistoryTab, type HistoryTabOf, type QueueKind } from "@/lib/models/queueHistory";

export const HISTORY_PAGE = 50;

type Row = { id: string; status: string; reviewNote: string; title?: string; details?: string; lat?: number | null; lng?: number | null; offerGroup?: string; dealStatus?: string; licenceLapsed?: boolean };
const READ: Record<QueueKind, (tx: Queryer, tab: HistoryTab, o: { cursor: string | null; limit: number }) => Promise<{ items: Row[]; nextCursor: string | null }>> = {
  listing: listingHistory, property: propertyHistory, ad: adHistory, request: requestHistory,
};

/**
 * G5: one page of a queue's history tab, as the moderator (core's xHistory, in-process), or null when no sign-in
 * reaches the database. A cursor the core did not mint (an edited address) is the tab's first page, said by `stale`.
 * «المكتملة» is a tab of the properties' and the goods' queues only, and the type says so (`HistoryTabOf`): core throws for it on
 * the others.
 */
export async function queueHistoryPostgres<K extends QueueKind>(
  kind: K, tab: HistoryTabOf<K>, cursor: string | null,
): Promise<{ rows: HistoryRow[]; next: string | null; stale: boolean } | null> {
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
  return { rows: found.value.items.map((r) => historyRow(kind, r)), next: found.value.nextCursor, stale };
}
