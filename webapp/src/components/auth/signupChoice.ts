// منصة مقاولون — the signup this build runs, for the signup form (/join), loaded when the form asks for it. Chosen
// as `./engine` chooses the sign-in, from builtSignIn, the browser's one reading of the build's mode (W-1c), and
// reached the same way, by import() alone, for the same reason (see there): an import of the Firebase engine would
// put Firestore and Firebase's auth SDK in /join's chunks in every build. In a module of its own, so the sign-in
// form does not load the signup's engines, nor the signup form the sign-in's.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { SignupEngine } from "./signupEngine";

/** The build's signup engine: the same module every time it is asked. */
export function loadSignupEngine(): Promise<SignupEngine> {
  return builtSignIn === "api"
    ? import("./apiSignupEngine").then((m) => m.apiSignupEngine)
    : import("./firebaseSignupEngine").then((m) => m.firebaseSignupEngine);
}
