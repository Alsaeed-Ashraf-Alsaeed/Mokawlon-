// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/** The home page's trust strip, from whichever database public pages read (10). */
import { publicReader } from "@/lib/postgres/reader";
import { siteStats as firestoreStats } from "./contractors";
import { heldStripStats, stripStatsFor, type StripStats } from "./siteStatsPostgres";

// Built once per process, so the hold is shared by every render.
const postgresStats = heldStripStats(publicReader);

export function stripStats(): Promise<StripStats | null> {
  return stripStatsFor(process.env, postgresStats, firestoreStats);
}
