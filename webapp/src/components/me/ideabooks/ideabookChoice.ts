// منصة مقاولون — which engine the owner's controls on a دفتر أفكار use (W-4b), loaded only when a control is pressed.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { IdeabookEngine } from "./ideabookEngine";

/** The build's engine for the owner's controls: the same module every time it is asked. */
export function loadIdeabookEngine(): Promise<IdeabookEngine> {
  return builtSignIn === "api"
    ? import("./apiIdeabookEngine").then((m) => m.apiIdeabookEngine)
    : import("./firebaseIdeabookEngine").then((m) => m.firebaseIdeabookEngine);
}
