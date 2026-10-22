// منصة مقاولون — the signup this build runs, for the signup form (/join). Chosen as `./engine` chooses the
// sign-in, from builtSignIn, the browser's one reading of the build's mode (W-1c), so the form runs the sign-in the
// build was made for; in a module of its own, so the sign-in form does not import the signup's engines, nor the
// signup form the sign-in's.
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { apiSignupEngine } from "./apiSignupEngine";
import { firebaseSignupEngine } from "./firebaseSignupEngine";
import type { SignupEngine } from "./signupEngine";

export const signupEngine: SignupEngine = builtSignIn === "api" ? apiSignupEngine : firebaseSignupEngine;
