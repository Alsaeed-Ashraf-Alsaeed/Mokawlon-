// منصة مقاولون — the moderators' hub on the new backend (W-12a2): core's seven bounded counts (queue-counts.ts), read in
// process as the signed-in visitor, in a transaction of its own after the gate's — as the API's admin guard and its
// handler are two, so a STABLE app_is_moderator() never shares a snapshot with an elevation revoked between them.
import "server-only";

import { queueCounts, type QueueCounts } from "../../../../backend/core/src/queue-counts.ts";
import { asVisitor } from "@/lib/auth/account";

/** The seven counts, or null when no sign-in reaches the database (it ended after the gate read it). */
export async function queueCountsPostgres(): Promise<QueueCounts | null> {
  const found = await asVisitor((tx) => queueCounts(tx));
  return found ? found.value : null;
}
