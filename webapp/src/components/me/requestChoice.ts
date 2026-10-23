// منصة مقاولون — the project composer's engine, the build's (W-2k): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the composer.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { RequestEngine } from "./requestEngine";

/** The build's engine for the composer: the same module every time it is asked. */
export function loadRequestEngine(): Promise<RequestEngine> {
  return builtSignIn === "api"
    ? import("./apiRequestEngine").then((m) => m.apiRequestEngine)
    : import("./firebaseRequestEngine").then((m) => m.firebaseRequestEngine);
}
