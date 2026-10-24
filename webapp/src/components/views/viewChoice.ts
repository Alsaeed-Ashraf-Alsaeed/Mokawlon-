// منصة مقاولون — which engine the view counters run on (W-2x): the API's in a build for the new backend, Firebase's
// otherwise. By import() alone, so a build for the new backend downloads no Firestore with a counter.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ViewEngine } from "./viewEngine";

/** The build's engine for the view counters: the same module every time it is asked. */
export function loadViewEngine(): Promise<ViewEngine> {
  return builtSignIn === "api"
    ? import("./apiViewEngine").then((m) => m.apiViewEngine)
    : import("./firebaseViewEngine").then((m) => m.firebaseViewEngine);
}
