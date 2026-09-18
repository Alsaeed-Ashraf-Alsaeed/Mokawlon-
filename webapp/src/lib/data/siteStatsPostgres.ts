// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The home page's trust strip from Postgres (10): core's C5, in the shape the page reads.
 *
 * «منطقة ومدينة» is the REGION count, as the Firestore strip's literal 13 was (C5's header:
 * the catalogue holds 13 regions, and 13 was typed in). Here it is counted: the regions that
 * hold at least one live contractor. «مقاول مسجّل» is the live directory, not every contractor
 * document, so it leaves out a suspended, deleted or canary account.
 *
 * It asks core for the directory's figures alone (`directoryStats`), not the whole of C5,
 * whose other two counts, live listings and properties, the strip does not show
 * (`mokawlon-47`, 10 audit). Held five minutes per process, as the city indexes are: it reads
 * the directory in full (mokawlon-47: 60,717 buffers, 263 ms at 10,000 contractors as the
 * app role) and the strip is on the most visited page. A failed read is not held, and the
 * page renders without the strip.
 */
import { directoryStats } from "../../../../backend/core/src/contractor-stats.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { makeHeld } from "./held";

export interface StripStats { contractors: number; cities: number }

export async function stripStatsFromPostgres(db: Queryer): Promise<StripStats> {
  const s = await directoryStats(db);
  return { contractors: s.contractors, cities: s.regions };
}

export const STATS_TTL_MS = 5 * 60_000;

/** The Postgres strip as the site serves it: read through `reader`, held, not kept on failure. */
export function heldStripStats(
  reader: () => Promise<Queryer>, now: () => number = Date.now, ttlMs = STATS_TTL_MS,
): () => Promise<StripStats> {
  return makeHeld(async () => stripStatsFromPostgres(await reader()), ttlMs, now);
}

/** Which strip a page gets: the held Postgres one in postgres mode, Firestore's otherwise. */
export function stripStatsFor(
  env: Record<string, string | undefined>,
  postgres: () => Promise<StripStats>,
  firestore: () => Promise<StripStats | null>,
): Promise<StripStats | null> {
  if (publicReadsFrom(env) !== "postgres") return firestore();
  // Decoration: a failure renders the page without the strip, as the Firestore half does.
  return postgres().catch((err) => { console.error("siteStats failed", err); return null; });
}
