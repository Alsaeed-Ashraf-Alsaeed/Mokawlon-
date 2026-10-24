// منصة مقاولون — which engine the inbox runs on (W-2y): the API's in a build for the new backend, Firebase's otherwise.
// By import() alone, so a build for the new backend downloads no Firestore with the inbox.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { NotificationEngine } from "./notificationEngine";

/** The build's engine for the inbox: the same module every time it is asked. */
export function loadNotificationEngine(): Promise<NotificationEngine> {
  return builtSignIn === "api"
    ? import("./apiNotificationEngine").then((m) => m.apiNotificationEngine)
    : import("./firebaseNotificationEngine").then((m) => m.firebaseNotificationEngine);
}
