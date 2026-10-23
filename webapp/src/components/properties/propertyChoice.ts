// منصة مقاولون — the property composer's engine, the build's (W-2i): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the composer.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { PropertyEngine } from "./propertyEngine";

/** The build's engine for the composer: the same module every time it is asked. */
export function loadPropertyEngine(): Promise<PropertyEngine> {
  return builtSignIn === "api"
    ? import("./apiPropertyEngine").then((m) => m.apiPropertyEngine)
    : import("./firebasePropertyEngine").then((m) => m.firebasePropertyEngine);
}
