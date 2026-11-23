// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { asVisitor } from "@/lib/auth/account";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";
import { myRequestOrTakedownById, replacementOf } from "../../../../backend/core/src/request-write.ts";

/** A project's id as the API takes one (core's UUID_PATTERN, checked before the query). */
const AN_ID = new RegExp(UUID_PATTERN);

/** Where an id the offers, accepted-offer and plan pages could not read went (the review's S1): the id of its replacement, or `takenDown` for a
 *  project a report's takedown hid that still stands (its read-only page is the project's own). */
export type MissedProject = { replacedBy: string } | { takenDown: true };

/**
 * What became of an id `myRequestById` read as none, asked on that MISS alone by the three pages that keep `myRequestById` (it reads no hidden
 * project, by design): the app's `fetchMineDetail` follows `error.replacedBy` to the replacement (requests_owner.dart), and since 0511 D10 reads a
 * standing takedown to its owner, whose page is read-only and has no offers. So a customer's own old link or notice opens the replacement's page,
 * or the takedown's read-only page, never a 404. Two key reads at most (core's myRequestOrTakedownById, then replacementOf), owner-only; null for
 * an id that is not the visitor's or not a project's.
 */
export async function missedProjectOf(id: string): Promise<MissedProject | null> {
  if (!AN_ID.test(id)) return null;
  const found = await asVisitor(async (tx): Promise<MissedProject | null> => {
    // A takedown that was replaced is not read here (core's NOT EXISTS replaces): it is the replacement's.
    if (await myRequestOrTakedownById(tx, id)) return { takenDown: true };
    const to = await replacementOf(tx, id);
    return to ? { replacedBy: to } : null;
  });
  return found?.value ?? null;
}
