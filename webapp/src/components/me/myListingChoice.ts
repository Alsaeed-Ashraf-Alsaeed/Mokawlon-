// منصة مقاولون — the seller's controls' engine, the build's (W-2g): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the page.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { MyListingEngine } from "./myListingEngine";

/** The build's engine for the seller's controls: the same module every time it is asked. */
export function loadMyListingEngine(): Promise<MyListingEngine> {
  return builtSignIn === "api"
    ? import("./apiMyListingEngine").then((m) => m.apiMyListingEngine)
    : import("./firebaseMyListingEngine").then((m) => m.firebaseMyListingEngine);
}
