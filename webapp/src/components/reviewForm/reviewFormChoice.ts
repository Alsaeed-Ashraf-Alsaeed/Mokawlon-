// منصة مقاولون — which engine the review form on a contractor's page runs on (W-6a): the API's in a build for the new
// backend, Firebase's otherwise. By import() alone, so a build for the new backend downloads no Firestore with it.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ReviewFormEngine } from "./reviewFormEngine";

/** The build's engine for the review form: the same module every time it is asked. */
export function loadReviewFormEngine(): Promise<ReviewFormEngine> {
  return builtSignIn === "api"
    ? import("./apiReviewFormEngine").then((m) => m.apiReviewFormEngine)
    : import("./firebaseReviewFormEngine").then((m) => m.firebaseReviewFormEngine);
}
