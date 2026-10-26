// منصة مقاولون — the sponsored-ad composer's engine, the build's (W-5b): chosen as `./myAdChoice` chooses the list's,
// from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads neither
// Firebase's engine nor Firestore with the composer.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { AdFormEngine } from "./adFormEngine";

/** The build's engine for the composer: the same module every time it is asked. */
export function loadAdFormEngine(): Promise<AdFormEngine> {
  return builtSignIn === "api"
    ? import("./apiAdFormEngine").then((m) => m.apiAdFormEngine)
    : import("./firebaseAdFormEngine").then((m) => m.firebaseAdFormEngine);
}
