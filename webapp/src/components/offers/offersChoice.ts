// منصة مقاولون — the customer's offers' engine, the build's (W-2o): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the offers.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { OffersEngine } from "./offersEngine";

/** The build's engine for the offers: the same module every time it is asked. */
export function loadOffersEngine(): Promise<OffersEngine> {
  return builtSignIn === "api"
    ? import("./apiOffersEngine").then((m) => m.apiOffersEngine)
    : import("./firebaseOffersEngine").then((m) => m.firebaseOffersEngine);
}
