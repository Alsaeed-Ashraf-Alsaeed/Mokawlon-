// منصة مقاولون — the market composer's engine, the build's (W-13a): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the composer.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ListingEngine } from "./listingEngine";

/** The build's engine for the composer: the same module every time it is asked. */
export function loadListingEngine(): Promise<ListingEngine> {
  return builtSignIn === "api"
    ? import("./apiListingEngine").then((m) => m.apiListingEngine)
    : import("./firebaseListingEngine").then((m) => m.firebaseListingEngine);
}
