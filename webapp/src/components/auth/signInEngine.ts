// منصة مقاولون — what the phone-and-code form asks of whichever sign-in this build runs. The form
// (PhoneOtpFlow) owns the screens and the Arabic of its own fields; an engine owns the requests and the
// sentence for each refusal: Firebase's (`./firebaseEngine`, the Cloud Functions' codes) or the new
// backend's (`./apiEngine`, A1-A3). `./engine` picks one at build.

/** A step that is done, or a refusal already in the words the person reads. */
export type Step = { ok: true } | { ok: false; message: string };

export interface SignInEngine {
  /** Send a code to `phone`. */
  send(phone: string): Promise<Step>;
  /**
   * Check the code. Done: signed in. `wall`: the code was right and the number has no account, which is the
   * first moment this sign-in may say so; `ticket` is what `register` spends. Only the new backend answers it.
   */
  verify(phone: string, code: string): Promise<Step | { ok: "wall"; ticket: string }>;
  /**
   * Make the account a `wall` asked for, from its ticket, a name and a role, with the acceptance of the terms and the
   * privacy policy, which the form has asked for before calling this. Signed in when done.
   */
  register?(ticket: string, name: string, role: "customer" | "contractor"): Promise<Step>;
}
