// منصة مقاولون — the owner's controls' engine, the build's (W-2f): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor Firestore with the page.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { MyPropertyEngine } from "./myPropertyEngine";

/** The build's engine for the owner's controls: the same module every time it is asked. */
export function loadMyPropertyEngine(): Promise<MyPropertyEngine> {
  return builtSignIn === "api"
    ? import("./apiMyPropertyEngine").then((m) => m.apiMyPropertyEngine)
    : import("./firebaseMyPropertyEngine").then((m) => m.firebaseMyPropertyEngine);
}
