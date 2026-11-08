// منصة مقاولون — what the signup form (/join) asks of whichever sign-in this build runs. The form (SignupForm)
// owns the screens, the fields and their checks; an engine owns the requests and the sentence for each refusal:
// Firebase's (`./firebaseSignupEngine`: the Cloud Functions' code, the session, the `users` document) or the new
// backend's (`./apiSignupEngine`: A1-A3, then the profile's city and trades). `./engine` picks one at build.
import type { Channel, Step } from "./signInEngine";

/** What the form collected, in its own words: the city as its picker spells it, the trades by their labels. */
export interface SignupProfile {
  kind: "customer" | "contractor";
  isCompany: boolean;
  name: string;
  city: string;
  /** A company's commercial register number, as typed. */
  serial: string;
  services: string[];
}

/** Signed in. `notice`, when there is one, is a sentence the person reads before going on. */
export type SignupDone = { ok: true; notice?: string };

export interface SignupEngine {
  /** Whether this signup can text the code: the form draws the app's picker only then (the new backend's). */
  sms?: boolean;
  /** Send a code to `phone`, by WhatsApp unless asked for SMS. */
  send(phone: string, channel?: Channel): Promise<Step>;
  /** The form is about to send a code: work `finish` will need may start now. */
  prepare?(): void;
  /**
   * Check the code, then sign in: a number that already has an account is signed in to it, and nothing is
   * created; a new one gets its account, made from `profile`.
   */
  finish(phone: string, code: string, profile: SignupProfile, channel?: Channel): Promise<SignupDone | { ok: false; message: string }>;
}
