// منصة مقاولون — the payment plan's engine, the build's (W-2p): chosen as `@/components/auth/engine` chooses the
// sign-in's, from builtSignIn, and reached the same way, by import() alone, so a build for the new backend downloads
// neither Firebase's engine nor its SDKs with the plan.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { PlanEngine } from "./planEngine";

/** The build's engine for the plan: the same module every time it is asked. */
export function loadPlanEngine(): Promise<PlanEngine> {
  return builtSignIn === "api"
    ? import("./apiPlanEngine").then((m) => m.apiPlanEngine)
    : import("./firebasePlanEngine").then((m) => m.firebasePlanEngine);
}
