// منصة مقاولون — the profile's save this build runs, loaded when the editor saves: chosen as the sign-in's engine is
// (`@/components/auth/engine`), from builtSignIn, and reached the same way, by import() alone, so a build for the new
// backend never downloads the Firebase engine, nor Firestore with it (W-2b).
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ProfileEngine } from "./profileEngine";

/** The build's profile engine: the same module every time it is asked. */
export function loadProfileEngine(): Promise<ProfileEngine> {
  return builtSignIn === "api"
    ? import("./apiProfileEngine").then((m) => m.apiProfileEngine)
    : import("./firebaseProfileEngine").then((m) => m.firebaseProfileEngine);
}
