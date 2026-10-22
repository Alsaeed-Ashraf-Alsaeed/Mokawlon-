// منصة مقاولون — the sign-in this build runs, for the phone-and-code form.
//
// Chosen from builtSignIn, the browser's one reading of the build's mode (the literal that next.config inlines,
// W-1c), so the browser runs the sign-in the build was made for; the server refuses to start in another mode
// (`refuseSignInBuildMismatch`), so this choice and the server's agree. Read through the import, not spelled
// again here: a Firebase build that reads it this way downloads the same scripts as one that wrote the literal
// here (measured off the wire by the W-1 round-2 review, Y5). Not because the bundler folds it across modules,
// as that review read it: builtSignIn.ts's own export is folded to its value, but every read of it in the
// browser chunks, this module's included, is a test made when the code runs (`"api"===….builtSignIn`, measured
// in W-1f). Loading the engines on demand, when it comes, needs import(), for which this reading is enough.
//
// Both engines SHIP in an api build, and so do Firebase's auth SDK and Firestore's, because this module imports
// both: the api build's /login downloads the Firebase engine's code in the same chunk as the API engine's, and the
// SDKs with it (W-1d). So does every page a signed-out visitor opens, before any click: not through the header's code, which
// imports Firebase only for a Firebase build's sign-out, but through its «دخول», a link to /login, whose chunks
// Next prefetches once the link is in view. Measured on production builds (W-1f): with route prefetches refused,
// / and /contractors download none, and neither does a visitor signed in on the new backend, whose header links
// to /me. Leaving Firebase off /login, and so off every page, in an api build is W-1g's: the engines loaded on
// demand.
import { apiEngine } from "./apiEngine";
import { firebaseEngine } from "./firebaseEngine";
import type { SignInEngine } from "./signInEngine";
import { builtSignIn } from "@/lib/auth/builtSignIn";

export const signInEngine: SignInEngine = builtSignIn === "api" ? apiEngine : firebaseEngine;
