// منصة مقاولون — the verification queue on the new backend (W-12g): core's P4, pending, oldest first, a page of fifty,
// read in process as the signed-in visitor in a transaction of its own after the gate's (see `queueCountsPostgres`).
import "server-only";

import { BadCursorError, verificationQueue } from "../../../../backend/core/src/verification-admin.ts";
import { asVisitor } from "@/lib/auth/account";
import { verificationRow, type VerificationRowApi } from "@/lib/models/verificationQueueApi";

export const VERIFICATION_PAGE = 50;

/** A page of the queue after `cursor` — the first page for a cursor P4 did not mint — or null with no sign-in. */
export async function verificationQueuePostgres(
  cursor: string | null,
): Promise<{ rows: VerificationRowApi[]; next: string | null } | null> {
  const found = await asVisitor(async (tx) => {
    const read = (after: string | null) => verificationQueue(tx, { status: "pending", cursor: after, limit: VERIFICATION_PAGE });
    let page;
    try {
      page = await read(cursor);
    } catch (e) {
      if (!(e instanceof BadCursorError)) throw e;
      page = await read(null);
    }
    return { rows: page.items.map(verificationRow), next: page.nextCursor };
  });
  return found ? found.value : null;
}
