// منصة مقاولون — which engine the نفاذ button runs on (W-3d): the API's in a build for the new backend, Firebase's
// otherwise. By import() alone, so a build for the new backend downloads no Firebase Functions with the panel.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { NafathEngine } from "./nafathEngine";

/** The build's engine for starting a verification: the same module every time it is asked. */
export function loadNafathEngine(): Promise<NafathEngine> {
  return builtSignIn === "api"
    ? import("./apiNafathEngine").then((m) => m.apiNafathEngine)
    : import("./firebaseNafathEngine").then((m) => m.firebaseNafathEngine);
}
