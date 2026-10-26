// منصة مقاولون — the publisher's controls' engine, the build's (W-5a): chosen as `./myListingChoice` chooses the
// seller's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the page.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { MyAdEngine } from "./myAdEngine";

/** The build's engine for the publisher's controls: the same module every time it is asked. */
export function loadMyAdEngine(): Promise<MyAdEngine> {
  return builtSignIn === "api"
    ? import("./apiMyAdEngine").then((m) => m.apiMyAdEngine)
    : import("./firebaseMyAdEngine").then((m) => m.firebaseMyAdEngine);
}
