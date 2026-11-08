// منصة مقاولون — what the request-for-quote flow (/request-quote, QuoteRequestForm) asks of the sign-in the build runs
// (W-2l): who the session is, a code sent and checked, a new number's account, the warning about a like project, and
// the request written. Firebase's engine makes the form's own calls; the new backend's asks the API. Chosen by
// quoteChoice.ts.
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

/** The four questions' answers, and the photos picked, in display order, waiting for a proven number. */
export interface QuoteFields {
  services: string[];
  city: string;
  details: string;
  isUrgent: boolean;
  budgetMin: number;
  budgetMax: number;
  photos: File[];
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
  /** Whether an open project of the number's has these details: a warning, never a block. */
  similarOpen(details: string, phone: string): Promise<boolean>;
  /**
   * The photos sent and the request written; answers where its full brief is asked for, or null where the build has no
   * such page yet, and whether it waits for a moderator before any contractor sees it. A refusal carries its sentence;
   * a failure with none is one the form words by where it happened, as it always has.
   */
  publish(fields: QuoteFields, who: { phone: string; name: string; hasAccount: boolean }): Promise<{ ok: true; enrich: string | null; pending: boolean } | { ok: false; message?: string }>;
}

/** The form's line for a request that could not be written. */
export const PUBLISH_FAILED = "تعذر نشر الطلب، برجاء المحاولة مرة أخرى";
