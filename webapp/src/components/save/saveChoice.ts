// منصة مقاولون — which engine the save toggle runs on (W-2u): the API's in a build for the new backend, Firebase's
// otherwise. By import() alone, so a build for the new backend downloads no Firestore with the toggle.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { SaveEngine } from "./saveEngine";

/** The build's engine for the save toggle: the same module every time it is asked. */
export function loadSaveEngine(): Promise<SaveEngine> {
  return builtSignIn === "api"
    ? import("./apiSaveEngine").then((m) => m.apiSaveEngine)
    : import("./firebaseSaveEngine").then((m) => m.firebaseSaveEngine);
}
