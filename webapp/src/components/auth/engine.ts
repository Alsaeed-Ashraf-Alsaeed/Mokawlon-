// منصة مقاولون — the sign-in this build runs, for the phone-and-code form.
//
// Chosen from builtSignIn, the browser's one reading of the build's mode (the literal that next.config inlines,
// W-1c), so the browser runs the sign-in the build was made for; the server refuses to start in another mode
// (`refuseSignInBuildMismatch`), so this choice and the server's agree. Read through the import, not spelled
// again here: Turbopack folds builtSignIn's constant across modules, so a Firebase build that reads it this way
// downloads the same scripts as one that wrote the literal here (measured off the wire by the W-1 round-2 review,
// Y5), and loading the engines on demand, when it comes, needs import(), for which this reading is enough.
//
// Both engines SHIP in an api build, and so does Firebase's auth SDK. Measured on production builds (W-1d): the
// api build's /login downloads the Firebase engine's code in the same chunk as the API engine's, and every page
// downloads Firebase's auth SDK through the header's account menu. Leaving Firebase off a page in api mode is
// W-1f's, with the header, measured the same way.
import { apiEngine } from "./apiEngine";
import { firebaseEngine } from "./firebaseEngine";
import type { SignInEngine } from "./signInEngine";
import { builtSignIn } from "@/lib/auth/builtSignIn";

export const signInEngine: SignInEngine = builtSignIn === "api" ? apiEngine : firebaseEngine;
