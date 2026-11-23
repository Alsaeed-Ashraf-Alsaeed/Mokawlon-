// منصة مقاولون — what the public funnel (/request-quote, QuoteRequestForm) asks of the sign-in the build runs (W-2l): who the
// session is, a code sent and checked, a new number's account, and the account made ready for a project to be filed under it.
// Since 0511 the funnel signs a visitor in and then draws the project form itself (the full brief, ONE send — `me/RequestForm`
// and its own request engine), so this engine writes no project: it is the sign-in's half alone. Firebase's engine makes the
// form's own calls; the new backend's asks the API. Chosen by quoteChoice.ts.
import type { Channel } from "@/components/auth/signInEngine";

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
  /** Whether this build can text the code: the form draws the app's picker only then (the new backend's). */
  sms?: boolean;
  /** Send a code to `phone`, by WhatsApp unless asked for SMS. */
  send(phone: string, channel?: Channel): Promise<QuoteStep>;
  /** The code checked: signed in, with the account; or, on the new backend, a new number's wall and its ticket. */
  verify(phone: string, code: string, channel?: Channel): Promise<({ ok: true } & QuoteAccount) | { ok: "wall"; ticket: string } | { ok: false; message: string }>;
  /** A new number's account, from its ticket and a name, with the texts' acceptance the form has asked for. */
  register(ticket: string, name: string): Promise<QuoteStep>;
  /**
   * The account a project is filed under, made when there is none: Firebase writes `users/{phone}` (a name, no city yet — the brief
   * is asked after the sign-in), the new backend's account was made at the wall (`register`), so it has nothing to write. A refusal
   * carries its sentence. The project itself is the project form's (its engine), never this one's.
   */
  makeAccount(who: { phone: string; name: string; hasAccount: boolean }): Promise<QuoteStep>;
}

/** The funnel's line for an account that could not be made. */
export const PUBLISH_FAILED = "تعذر نشر الطلب، برجاء المحاولة مرة أخرى";
