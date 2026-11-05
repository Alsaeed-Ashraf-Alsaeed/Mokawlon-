// منصة مقاولون — which doors the complaints register runs on (SITE-INTAKE): the API's (Q1–Q6) in a build for the new
// backend, the Cloud Functions' otherwise. By import() alone, as the other engines are chosen, so a build downloads one.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ComplaintEngine } from "@/lib/complaints";

/** The build's engine for filing, tracking, answering and attaching: the same module every time it is asked. */
export function loadComplaintEngine(): Promise<ComplaintEngine> {
  return builtSignIn === "api"
    ? import("@/lib/api/complaints").then((m) => m.apiComplaintEngine)
    : import("@/lib/complaints").then((m) => m.firebaseComplaintEngine);
}

/** What a page says when the engine itself did not load (its chunk lost on a bad network): the register's `network`. */
export const ENGINE_UNREACHED = "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت";
