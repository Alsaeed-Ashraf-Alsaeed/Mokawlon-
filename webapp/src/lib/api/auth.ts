// منصة مقاولون — signing in on the new backend from the browser: A1, A2, A3, refresh, and signing out, A5
// (`backend/api/src/auth-routes.ts`). A browser's tokens arrive as HttpOnly cookies, `mk_at` on `/` and
// `mk_rt` on `/api/v1/auth` only, so what comes back in a body is the account's id, whether the number is
// new, and a new number's signup ticket — never a token. Beside them comes `mk_in`, which a script can read and
// which says only that a sign-in is held: the header's mark (`@/lib/auth/signedInMark`).
//
// Each answer is checked for the shape the API promises before it is believed: a 200 that is not that
// shape (a proxy's page, a changed contract) is `internal`, never a sign-in.
import { sendOnce, type ApiError } from "./wire";
import { markMayHaveChanged, signInChangedHands } from "@/lib/auth/signedInMark";
import type { LegalVersions } from "@/lib/legalVersions";

export type Failed = { ok: false; status: number; error: ApiError };

/** A2's answer: signed in (the cookies are set), or a number with no account and the ticket A3 spends. */
export type Verified = { kind: "signed-in"; accountId: string } | { kind: "new"; signupToken: string };

/**
 * Sign-in's own requests go out once (`sendOnce`), never through the door's refresh (`./client`): a refresh is one of
 * them, and A2, A3 and A5 hold the lock it would wait for.
 */
const post = <T>(path: string, body: unknown, fetcher?: typeof fetch) => sendOnce<T>("POST", path, body, fetcher);

/**
 * A sign-in is being made: whose browser this is may change hands (`signInHands`), so what waits in a line of sends as the last account is not sent as this
 * one. Moved BEFORE the request, not after its answer is read: the new session's cookies are set the moment the API answers, and a queued send that starts in
 * the gap before the counter moved would go out under them with the old count (the round 18 review's R2-L4). A try that fails (a wrong code) has moved it
 * too: what waited for the last account does not wait for the next.
 */
const signInBegins = (): void => signInChangedHands();

const unexpected = (status: number): Failed => ({ ok: false, status, error: { code: "internal" } });
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/**
 * A1: send a code. The API answers the same for every well-formed number, so nothing here says whether it has an
 * account. Asking for one ends any resume this tab still waits on: the person is signing in by code now (`refresh`).
 */
export async function requestCode(phone: string, fetcher?: typeof fetch): Promise<{ ok: true } | Failed> {
  abandonRefresh();
  const r = await post<{ expiresInSeconds?: unknown }>("/auth/otp/request", { phone }, fetcher);
  if (!r.ok) return r;
  return typeof r.data?.expiresInSeconds === "number" ? { ok: true } : unexpected(r.status);
}

/** A2: check the code. Only now may the browser learn whether the number has an account. Under the lock (`refresh`). */
export async function verifyCode(phone: string, code: string, fetcher?: typeof fetch): Promise<{ ok: true; verified: Verified } | Failed> {
  signInBegins();
  const r = await underLock((bounded) => post<{ accountId?: unknown; isNew?: unknown; signupToken?: unknown }>(
    "/auth/otp/verify", { phone, code: code.trim() }, bounded), fetcher);
  if (!r.ok) return r;
  const d = r.data;
  if (d?.isNew === true && isId(d.signupToken)) return { ok: true, verified: { kind: "new", signupToken: d.signupToken } };
  if (d?.isNew === false && isId(d.accountId)) return { ok: true, verified: { kind: "signed-in", accountId: d.accountId } };
  return unexpected(r.status);
}

/**
 * A3: the new number's account, from its ticket, a name, a role and the acceptance of the terms and the privacy policy,
 * by the versions of the texts the person was shown (`consents`). Signed in when it answers. Under the lock
 * (`refresh`). A version that is no longer the published one is `conflict`/`legal_changed`: the API leaves the ticket
 * as it was, but the new text comes only with the page loaded again, and that starts the sign-up over.
 */
/**
 * FIREBASE-SMS: the ID token Firebase issued after its SMS check, for POST /auth/firebase — A2's answers exactly, the
 * number the token's own. No phone goes with it: the API reads none but the token's.
 */
export async function verifyFirebase(idToken: string, fetcher?: typeof fetch): Promise<{ ok: true; verified: Verified } | Failed> {
  signInBegins();
  const r = await underLock((bounded) => post<{ accountId?: unknown; isNew?: unknown; signupToken?: unknown }>(
    "/auth/firebase", { idToken }, bounded), fetcher);
  if (!r.ok) return r;
  const d = r.data;
  if (d?.isNew === true && isId(d.signupToken)) return { ok: true, verified: { kind: "new", signupToken: d.signupToken } };
  if (d?.isNew === false && isId(d.accountId)) return { ok: true, verified: { kind: "signed-in", accountId: d.accountId } };
  return unexpected(r.status);
}

export async function register(
  signupToken: string, name: string, role: "customer" | "contractor", consents: LegalVersions, fetcher?: typeof fetch,
): Promise<{ ok: true; accountId: string } | Failed> {
  signInBegins();
  const r = await underLock((bounded) => post<{ accountId?: unknown }>(
    "/auth/register", { signupToken, name: name.trim(), role, consents: { terms: consents.terms, privacy: consents.privacy } }, bounded), fetcher);
  if (!r.ok) return r;
  return isId(r.data?.accountId) ? { ok: true, accountId: r.data.accountId } : unexpected(r.status);
}

type Refreshed = { ok: true; accountId: string } | Failed;

/** The refresh this tab has asked for and not yet heard back from, which every caller meanwhile shares. */
let inFlight: Promise<Refreshed> | null = null;

/** How this tab gives that refresh up: `abandonRefresh`, or its own bound. */
let giveUp: AbortController | null = null;

/** The Web Lock every tab of this site takes to refresh, so tabs refresh one after another, and to sign in by code. */
export const REFRESH_LOCK = "mokawlon-refresh";

/**
 * How long a request holds that lock before it gives up for another that waits for it: every refresh and sign-in in
 * every tab waits behind the holder. One that nothing waits behind keeps it, up to LOCK_HOLD_MAX_MS (W-1h).
 */
export const LOCK_HOLD_MS = 15_000;

/** The longest any request holds the lock, waited for or not: neither fetch nor the API gives up on its own. */
export const LOCK_HOLD_MAX_MS = 60_000;

/** How often a holder past LOCK_HOLD_MS asks again whether another request now waits for the lock. */
export const LOCK_CHECK_MS = 1_000;

/** A refresh given up reads as no answer, as a request that never got one does (`sendOnce`). */
const GAVE_UP: Failed = { ok: false, status: 0, error: { code: "network" } };

/**
 * The next pair of cookies from `mk_rt`, which the browser sends to `/api/v1/auth` only. A sign-in /login
 * can resume without a code; a refusal (`token_invalid`, `session_revoked`) means there is none to resume.
 *
 * ONE AT A TIME. The API rotates `mk_rt` on every refresh (0020's session_rotate), and forgives the same
 * one presented twice only narrowly: within thirty seconds, as a sibling, at most three, and never on a
 * sign-in with a live moderator elevation ("a moderator refreshes single-flight"). Anything else is reuse,
 * which revokes the whole sign-in. React runs an effect twice in development, and two tabs open at once
 * both resume. So the calls in a tab
 * share one request, and the tabs take turns on one Web Lock: the next tab's request carries the cookie
 * the last one's answer set. A browser without Web Locks still gets the first.
 *
 * AND NEVER ON TOP OF A SIGN-IN. The browser applies a refresh's Set-Cookie whenever its answer arrives, whether or
 * not anything still waits for it, so an answer that came after a sign-in by code put the tab back on the account
 * it was leaving (the W-1 round-3 review's X1: the new account at seven seconds, the old one at forty-four). So A2
 * and A3 take the same lock, and a refresh already under way in any tab answers before they are sent. Every refresh
 * and sign-in then waits on the lock's holder, so each holder bounds its hold (`underLock`): a request with no
 * answer after LOCK_HOLD_MS is aborted if another request waits for the lock, and after LOCK_HOLD_MAX_MS if none
 * does. And a tab that asks for a code gives its own refresh up at once (`abandonRefresh`). Aborted before its
 * answer's headers, a refresh sets no cookie; after them, it set them under the lock, before any sign-in's. Either
 * way it reads as no answer, so nothing resumes on it. The cost is the one `@/lib/auth/resume` names: the API may
 * have rotated `mk_rt` already, and the one the browser kept is reuse after thirty seconds. It falls on a sign-in
 * the person is replacing, on one slower than LOCK_HOLD_MS while another request waits, and on one slower than
 * LOCK_HOLD_MAX_MS. A sign-in aborted by the bound reads as no answer too, and its form says so; if the API had
 * taken the code meanwhile, the code is spent, and the person asks for another. Until W-1h every holder gave up at
 * LOCK_HOLD_MS, waited for or not, and the W-1 round-5 review measured what that cost a single tab on a slow
 * network: a refresh answered at twenty seconds ended the sign-in, a code check spent the code, and an account step
 * made the account and left the browser outside it.
 *
 * A REFUSAL ENDS THE SIGN-IN IN PLACE. The API's 401 clears `mk_at`, `mk_rt` and the mark with no navigation, and the
 * gates that drew this page's signed-in widgets by the mark are told (`markMayHaveChanged`), so they draw a signed-out
 * visitor's instead: the offer form's «سجّل الدخول وقدّم عرضك» rather than nothing (the W-2x review's note 3). A refusal
 * is told as an end, with its code, and the page says the app's sentence for that code under the header
 * (`@/components/auth/SignInEnded`; the W-2z review's F3), unless the refresh was asked quietly: «خروج»'s own.
 */
export function refresh(fetcher?: typeof fetch, quiet = false): Promise<Refreshed> {
  if (inFlight) return inFlight;
  const stop = new AbortController();
  giveUp = stop;
  inFlight = underLock(async (bounded): Promise<Refreshed> => {
    const r = await post<{ accountId?: unknown }>("/auth/refresh", {}, bounded);
    if (stop.signal.aborted) return GAVE_UP;
    if (!r.ok) return r;
    return isId(r.data?.accountId) ? { ok: true, accountId: r.data.accountId } : unexpected(r.status);
  }, fetcher, stop)
    .catch((e: unknown) => {
      // Given up while it waited for the lock: the request was withdrawn and never sent.
      if (stop.signal.aborted) return GAVE_UP;
      throw e;
    })
    .then((out) => {
      if (!out.ok && out.status === 401) markMayHaveChanged(quiet ? undefined : out.error.code);
      return out;
    })
    .finally(() => {
      inFlight = null;
      if (giveUp === stop) giveUp = null;
    });
  return inFlight;
}

/**
 * Gives up this tab's refresh, waiting for the lock or under way: a sign-in by code has begun, so nothing is left to
 * resume, and its answer must not land after the code's. What that costs is said at `refresh`.
 */
export function abandonRefresh(): void {
  giveUp?.abort();
}

/**
 * The refusals of the access token after which a request is asked once more, after one refresh — A5 here, and every
 * request through the door (`./client`): the app's set, ApiClient's
 * _tryRefresh (mobile-app/lib/data/api/api_client.dart), held to it by a test that reads both (the W-1 round-7
 * review's F1). `token_expired` is the clock; `token_invalid` the verifier's catch-all, a signature from a key the API
 * no longer lists included; `unauthenticated` no `mk_at` at all. The refresh is the authority: it recovers a live
 * sign-in and ends a dead one. Without `token_invalid`, a key rotation left «خروج» refused and doing nothing for as
 * long as the old `mk_at` lived, fifteen minutes.
 */
export const REFRESH_FIRST = ["token_expired", "token_invalid", "unauthenticated"] as const;

/**
 * The refusal with which the API says a signed-in request's SESSION is over — the app's other set, ApiClient's
 * _sessionOver (mobile-app/lib/data/api/api_client.dart), held to it by a test that reads both (the W-2z review's F1):
 * `session_revoked`, the database's one answer for a sign-in ended elsewhere, suspended, deleted or caught reused.
 * The app ends the session at once and asks an optional sign-in again unsigned. The door does the same through its
 * own path (`./client`): one refresh, which the API refuses for an ended session, clearing the sign-in's cookies and
 * telling the page's readers of the mark, and then the request once more. Not in REFRESH_FIRST, which is the app's
 * other set and held to it.
 */
export const SESSION_OVER = ["session_revoked"] as const;

/**
 * A5: ends this sign-in, and the API clears the browser's cookies, the header's mark with them. Under the lock, after
 * giving up this tab's refresh, as a sign-in by code is: a refresh's answer that landed after the sign-out would sign
 * the person straight back in (`refresh`). A5 needs a live `mk_at`, which lasts fifteen minutes while the mark lasts
 * as long as `mk_rt`; so with none, a lapsed one, or one the API cannot verify (REFRESH_FIRST, the app's set) the
 * sign-in is refreshed and A5 asked once more, as the app does. A sign-in that had already ended is signed out: the API's refusal cleared its
 * cookies (`session_revoked` from A5, any 401 from the refresh). Anything else, no answer included, leaves the person
 * signed in: the cookies are HttpOnly, so nothing here can drop them, and the button is theirs to press again.
 */
export async function logout(fetcher?: typeof fetch): Promise<{ ok: true } | Failed> {
  abandonRefresh();
  const ask = () => underLock((bounded) => post<unknown>("/auth/logout", {}, bounded), fetcher);
  let r = await ask();
  if (!r.ok && r.status === 401 && (REFRESH_FIRST as readonly string[]).includes(r.error.code)) {
    // Quiet: the person is signing out, so an end the refusal reports is theirs, not one to tell them of (the app's
    // teardown joins the page's sign-out for the same reason, 58b).
    const renewed = await refresh(fetcher, true);
    if (!renewed.ok) return renewed.status === 401 ? { ok: true } : renewed;
    r = await ask();
  }
  if (!r.ok && r.status === 401 && r.error.code === "session_revoked") return { ok: true };
  return r.ok ? { ok: true } : r;
}

/**
 * Whether another request waits for the lock. A browser that cannot say is read as yes, so its holder gives up at
 * LOCK_HOLD_MS, as every holder did before W-1h.
 */
async function othersWait(locks: LockManager): Promise<boolean> {
  try {
    const { pending } = await locks.query();
    return (pending ?? []).some((lock) => lock.name === REFRESH_LOCK);
  } catch {
    return true;
  }
}

/**
 * `send` under the site's Web Lock, handed a fetch whose hold on the lock is bounded, timed from the moment it holds
 * it: every request that takes the lock bounds its own hold, because neither fetch nor the API gives up on its own
 * and everything else waits behind it. From LOCK_HOLD_MS it gives the lock up as soon as another request waits for
 * it, asking every LOCK_CHECK_MS; with none waiting it keeps it to LOCK_HOLD_MAX_MS, so a single tab on a slow
 * network is not cut off at fifteen seconds (the W-1 round-5 review's (d)). `stop` gives it up sooner: still
 * waiting, the request is withdrawn (it rejects, and `send` never runs); under way, it is aborted. A browser without
 * Web Locks sends at once; no request can wait behind it, so only LOCK_HOLD_MAX_MS bounds it.
 */
async function underLock<T>(
  send: (bounded: typeof fetch) => Promise<T>, fetcher: typeof fetch = fetch, stop = new AbortController(),
): Promise<T> {
  const bounded = ((input: RequestInfo | URL, init?: RequestInit) => fetcher(input, { ...init, signal: stop.signal })) as typeof fetch;
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  const work = async (): Promise<T> => {
    let done = false;
    let check: ReturnType<typeof setTimeout> | undefined;
    const cap = setTimeout(() => stop.abort(), LOCK_HOLD_MAX_MS);
    const ask = async (held: LockManager) => {
      const wanted = await othersWait(held);
      if (done) return;
      if (wanted) stop.abort();
      else check = setTimeout(() => void ask(held), LOCK_CHECK_MS);
    };
    if (locks) check = setTimeout(() => void ask(locks), LOCK_HOLD_MS);
    try {
      return await send(bounded);
    } finally {
      done = true;
      clearTimeout(cap);
      clearTimeout(check);
    }
  };
  // Awaited: request() is typed as a promise of the callback's own promise, and settles as that one does.
  return locks ? await locks.request(REFRESH_LOCK, { signal: stop.signal }, work) : work();
}
