// منصة مقاولون — who signs visitors in, as the BUILD saw it: the one reading of the mode a browser can have.
//
// next.config.ts copies MOKAWLON_SIGN_IN into its `env` as MOKAWLON_BUILT_FOR_SIGN_IN, which Next replaces at
// build time in the server and the browser bundles alike, wherever the literal
// `process.env.MOKAWLON_BUILT_FOR_SIGN_IN` appears (and only there: a destructured or indexed read is not
// replaced). So a client component knows the mode without a request, and the static pages that render the
// header stay static. The server refuses to start in another mode (`refuseSignInBuildMismatch` in
// ./signInMode), so this reading and the server's agree whenever a server is up.
//
// Imports nothing: client components import it, and nothing of the server's may come with it.
export type SignIn = 'firebase' | 'api';

export const builtSignIn: SignIn = process.env.MOKAWLON_BUILT_FOR_SIGN_IN === 'api' ? 'api' : 'firebase';
