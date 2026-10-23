// منصة مقاولون — the block list's engine, the build's (W-2e): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the page.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { BlockedEngine } from "./blockedEngine";

/** The build's block-list engine: the same module every time it is asked. */
export function loadBlockedEngine(): Promise<BlockedEngine> {
  return builtSignIn === "api"
    ? import("./apiBlockedEngine").then((m) => m.apiBlockedEngine)
    : import("./firebaseBlockedEngine").then((m) => m.firebaseBlockedEngine);
}
