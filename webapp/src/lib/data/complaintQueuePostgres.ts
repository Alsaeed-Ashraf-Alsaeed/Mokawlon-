// منصة مقاولون — the complaints register on the new backend (W-12h): core's Q7 — the open half, the closed half or the
// whole, newest registered first, a page of fifty — read in process as the signed-in visitor in a transaction of its
// own after the gate's (see `queueCountsPostgres`). A case's file is Q8's, read from the browser when it is opened.
import "server-only";

import { BadCursorError, complaintQueue } from "../../../../backend/core/src/complaints-admin.ts";
import { asVisitor } from "@/lib/auth/account";
import { complaintRow, viewOpen, type ComplaintRowApi, type ComplaintView } from "@/lib/models/complaintQueueApi";

export const COMPLAINT_PAGE = 50;

/** A page of the view after `cursor` — the first page for a cursor Q7 did not mint — or null with no sign-in. */
export async function complaintQueuePostgres(
  view: ComplaintView, cursor: string | null,
): Promise<{ rows: ComplaintRowApi[]; next: string | null } | null> {
  const found = await asVisitor(async (tx) => {
    const read = (after: string | null) => complaintQueue(tx, { open: viewOpen(view), cursor: after, limit: COMPLAINT_PAGE });
    let page;
    try {
      page = await read(cursor);
    } catch (e) {
      if (!(e instanceof BadCursorError)) throw e;
      page = await read(null);
    }
    return { rows: page.items.map(complaintRow), next: page.nextCursor };
  });
  return found ? found.value : null;
}
