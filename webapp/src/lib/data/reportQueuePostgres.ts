// منصة مقاولون — the reports queue on the new backend (W-12b): core's O2, one tab's status, newest filed first, a page of
// fifty, read in process as the signed-in visitor in a transaction of its own after the gate's (see `queueCountsPostgres`).
import "server-only";

import { BadCursorError, reportQueue } from "../../../../backend/core/src/reports-admin.ts";
import { asVisitor } from "@/lib/auth/account";
import { reportRow, type ReportRowApi, type ReportTab } from "@/lib/models/reportQueueApi";

export const REPORT_PAGE = 50;

/** A page of `tab` after `cursor` — the first page for a cursor O2 did not mint — or null with no sign-in. */
export async function reportQueuePostgres(
  tab: ReportTab, cursor: string | null,
): Promise<{ rows: ReportRowApi[]; next: string | null } | null> {
  const found = await asVisitor(async (tx) => {
    const read = (after: string | null) => reportQueue(tx, { status: tab, cursor: after, limit: REPORT_PAGE });
    let page;
    try {
      page = await read(cursor);
    } catch (e) {
      if (!(e instanceof BadCursorError)) throw e;
      page = await read(null);
    }
    const now = new Date();
    return { rows: page.items.map((r) => reportRow(r, now)), next: page.nextCursor };
  });
  return found ? found.value : null;
}
