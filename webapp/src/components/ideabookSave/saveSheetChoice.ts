// منصة مقاولون — which engine the save sheet on a gallery photo runs on (W-4c): the API's in a build for the new
// backend, Firebase's otherwise. By import() alone, so a build for the new backend downloads no Firestore with it.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { SaveSheetEngine } from "./saveSheetEngine";

/** The build's engine for the save sheet: the same module every time it is asked. */
export function loadSaveSheetEngine(): Promise<SaveSheetEngine> {
  return builtSignIn === "api"
    ? import("./apiSaveSheetEngine").then((m) => m.apiSaveSheetEngine)
    : import("./firebaseSaveSheetEngine").then((m) => m.firebaseSaveSheetEngine);
}
