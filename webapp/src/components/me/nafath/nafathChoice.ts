// منصة مقاولون — the engine the نفاذ button of NafathPanel runs on (W-3d): Firebase's, in a Firebase build, the one build
// that draws the panel. A build for the new backend draws NafathAccount and its Nafath sheet (the MFA routes, 21980554,
// ff096127) and never the panel, so it has no redirect engine to load: the redirect flow's T1 engine was reached by
// nothing on either build and is gone. By import() alone, on the Firebase side of the build's test, so a build for the
// new backend downloads no Firebase Functions with the panel.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { NafathEngine } from "./nafathEngine";

/** A build for the new backend has no engine for the panel it never draws: the panel says a start that did not happen. */
export const NO_REDIRECT_ENGINE = "no redirect engine on the new backend";

/** The build's engine for starting a verification: the same module every time it is asked. */
export function loadNafathEngine(): Promise<NafathEngine> {
  return builtSignIn === "api"
    ? Promise.reject(new Error(NO_REDIRECT_ENGINE))
    : import("./firebaseNafathEngine").then((m) => m.firebaseNafathEngine);
}
