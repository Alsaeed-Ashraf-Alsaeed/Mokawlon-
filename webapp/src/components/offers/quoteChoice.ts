// منصة مقاولون — which engine a contractor's own quote runs on (W-2s): the API's in a build for the new backend, Firebase's
// otherwise. By import() alone, so a build for the new backend downloads no Firestore with the offer form.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { QuoteEngine } from "./quoteEngine";

/** The build's engine for a contractor's own quote: the same module every time it is asked. */
export function loadQuoteEngine(): Promise<QuoteEngine> {
  return builtSignIn === "api"
    ? import("./apiQuoteEngine").then((m) => m.apiQuoteEngine)
    : import("./firebaseQuoteEngine").then((m) => m.firebaseQuoteEngine);
}
