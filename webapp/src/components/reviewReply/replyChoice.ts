// منصة مقاولون — which engine the reply under a review runs on (W-6b): the API's in a build for the new backend,
// Firebase's otherwise. By import() alone, so a build for the new backend downloads no Firestore with it.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ReplyEngine } from "./replyEngine";

/** The build's engine for the reply: the same module every time it is asked. */
export function loadReplyEngine(): Promise<ReplyEngine> {
  return builtSignIn === "api"
    ? import("./apiReplyEngine").then((m) => m.apiReplyEngine)
    : import("./firebaseReplyEngine").then((m) => m.firebaseReplyEngine);
}
