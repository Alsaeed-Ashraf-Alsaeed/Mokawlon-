// منصة مقاولون — who may open /admin, by the build's sign-in (W-12a): the one gate every moderation page reads.
import "server-only";

import { amModerator, readMe } from "../../../../backend/core/src/me.ts";
import { asVisitor } from "./account";
import { isModerator } from "./moderators";
import { currentSession } from "./server";
import { signInFrom } from "./signInMode";

/**
 * Where a visitor stands at /admin. `firebase` and `api` both mean "a moderator, stepped up": the first carries the
 * phone Firebase's reads are keyed by; the second reads the new backend, queue by queue as each is wired.
 */
export type AdminGate =
  | { state: "signedOut" }
  | { state: "notAllowed" }
  | { state: "needsElevation" }
  | { state: "firebase"; phone: string }
  | { state: "api" };

/**
 * The gate. On a build for the new backend, as the API's `elevated` guard asks: one transaction as the signed-in
 * visitor (`asVisitor`), the account's own moderator flag (readMe, B1's `isModerator`) to tell "not for you" from
 * "prove it is you", and `app_is_moderator()` (core's amModerator, 0020) for the step-up — live session, live
 * elevation, live `moderators` row, read on every request, so a moderator stepped down is out at once. On Firebase,
 * the session cookie's phone, MODERATOR_PHONES, and the cookie's `modUntil`, as every page asked before.
 */
export async function adminGate(): Promise<AdminGate> {
  if (signInFrom(process.env) === "api") {
    const found = await asVisitor(async (tx) => ({
      moderator: (await readMe(tx))?.isModerator === true,
      elevated: await amModerator(tx),
    }));
    if (!found) return { state: "signedOut" };
    if (!found.value.moderator) return { state: "notAllowed" };
    if (!found.value.elevated) return { state: "needsElevation" };
    return { state: "api" };
  }
  const { phone, elevated } = await currentSession();
  if (!phone) return { state: "signedOut" };
  if (!isModerator(phone)) return { state: "notAllowed" };
  if (!elevated) return { state: "needsElevation" };
  return { state: "firebase", phone };
}
