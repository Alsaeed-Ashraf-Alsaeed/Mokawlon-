// منصة مقاولون — the request-for-quote flow's engine, the build's (W-2l): chosen as `@/components/auth/engine` chooses
// the sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor its SDKs with the form.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { QuoteEngine } from "./quoteEngine";

/**
 * The fewest characters the details may have in this build. The new backend's D3 asks twenty (request-routes.ts,
 * DRAFT_BODY) and refuses fewer as «أحد الحقول غير صحيح» — after the number is proven and the account made, on a form
 * whose details step said «اختياري». Firebase's request takes none.
 */
export const DETAILS_FLOOR = builtSignIn === "api" ? 20 : 0;

/** Whether the details fall short of the floor, counted as D3's schema counts them: trimmed, by code point. */
export function detailsTooShort(details: string, floor: number = DETAILS_FLOOR): boolean {
  return [...details.trim()].length < floor;
}

/** The build's engine for the flow: the same module every time it is asked. */
export function loadQuoteEngine(): Promise<QuoteEngine> {
  return builtSignIn === "api"
    ? import("./apiQuoteEngine").then((m) => m.apiQuoteEngine)
    : import("./firebaseQuoteEngine").then((m) => m.firebaseQuoteEngine);
}
