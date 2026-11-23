// منصة مقاولون — what the public funnel (/request-quote, QuoteRequestForm) asks of the build's session: who the session is, what the account behind
// a proven number is, and the account made ready for a project to be filed under it. The sign-in itself is `PhoneOtpFlow`'s (the site's one
// sign-in, with the app's wall words, its role fixed to customer): the number's code, a new number's account, the texts' acceptance. Since 0511 the
// funnel draws the project form after the sign-in, and that form's own engine sends the project, so this engine writes none. Firebase's engine makes
// the form's own calls; the new backend's asks the API. Chosen by quoteChoice.ts.

/** A step that is done, or a refusal already in the words the person reads. */
export type QuoteStep = { ok: true } | { ok: false; message: string };

/** What the flow knows of the account behind a number once it is proven. */
export interface QuoteAccount {
  /** The name on file, or "" for none. */
  name: string;
  /** Whether an account is there to file the request under. */
  exists: boolean;
  /** Whether the flow must ask for a name before it publishes. */
  needsName: boolean;
}

export interface QuoteEngine {
  /**
   * The number this browser can write as, seeded from the session cookie the page read: Firebase corrects it from its
   * own client session; the new backend's session is the cookie, verified on the server. Answers the unsubscribe.
   */
  watchSession(sessionPhone: string | null, set: (phone: string | null) => void): () => void;
  /** The account of a visitor already signed in. */
  account(phone: string): Promise<QuoteAccount>;
  /**
   * The account a project is filed under, made when there is none: Firebase writes `users/{phone}` (a name, no city yet — the brief
   * is asked after the sign-in), the new backend's account was made at the wall (`register`), so it has nothing to write. A refusal
   * carries its sentence. The project itself is the project form's (its engine), never this one's.
   */
  makeAccount(who: { phone: string; name: string; hasAccount: boolean }): Promise<QuoteStep>;
}
