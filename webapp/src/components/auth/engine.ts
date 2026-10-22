// منصة مقاولون — the sign-in this build runs, for the phone-and-code form, loaded when the form asks for it.
//
// Chosen from builtSignIn, the browser's one reading of the build's mode (the literal that next.config inlines,
// W-1c), so the browser runs the sign-in the build was made for; the server refuses to start in another mode
// (`refuseSignInBuildMismatch`), so this choice and the server's agree.
//
// Each engine is reached by import() alone, never by an import. The bundler does not fold builtSignIn into the
// modules that read it: builtSignIn.ts's own export is folded to its value, but every read of it in the browser
// chunks is a test made when the code runs (`"api"===….builtSignIn`, measured in W-1f), so an import of both
// would ship both whichever branch the build takes. With import() both loaders ship, and only the build's engine
// is fetched, when the form first asks. An import of either engine, here or in anything a page reaches, puts it
// back in that page's chunks, and Firebase's auth SDK with the Firebase engine, in every build; the guard is
// engineOnDemand.test.ts, which walks everything Next loads with /login and /join — the page, the layouts, error
// boundaries, not-found pages and the rest of its conventions on the page's path from the root, and the client
// instrumentation file (codeScan's routeEntries, read from the directory) — by what loads with each file: its
// imports, its require()s and its import()s, every one but those inside a function the test declares on demand,
// loadSignInEngine here among them (codeScan's staticSpecifiers); and, for a build for the new backend, those too on
// their api side, the API engine this loader fetches there (W-1g-b).
//
// Until W-1g this module imported both: every build's /login downloaded both engines, Firebase's auth SDK and
// Firestore's (W-1d), and so did every page a signed-out visitor opened, because the header's «دخول» links to
// /login and Next prefetches /login's chunks once the link is in view (W-1f).
import type { SignInEngine } from "./signInEngine";
import { builtSignIn } from "@/lib/auth/builtSignIn";

/** The build's engine: the same module every time it is asked, since the browser keeps what it loaded once. */
export function loadSignInEngine(): Promise<SignInEngine> {
  return builtSignIn === "api"
    ? import("./apiEngine").then((m) => m.apiEngine)
    : import("./firebaseEngine").then((m) => m.firebaseEngine);
}
