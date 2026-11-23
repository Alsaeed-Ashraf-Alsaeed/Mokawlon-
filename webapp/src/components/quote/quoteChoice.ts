// منصة مقاولون — the public funnel's sign-in engine, the build's (W-2l): chosen as `@/components/auth/engine` chooses
// the sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor its SDKs with the form.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { QuoteEngine } from "./quoteEngine";

/** The build's engine for the flow: the same module every time it is asked. */
export function loadQuoteEngine(): Promise<QuoteEngine> {
  return builtSignIn === "api"
    ? import("./apiQuoteEngine").then((m) => m.apiQuoteEngine)
    : import("./firebaseQuoteEngine").then((m) => m.firebaseQuoteEngine);
}
