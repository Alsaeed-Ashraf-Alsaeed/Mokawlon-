// منصة مقاولون — /login's automatic resume on the new backend, and its two bounds (the W-1 round-2 review's Y1, Y2).
//
// /login asks refresh() for the next pair and, given a sign-in to resume, goes back where it was going with no
// action from the person. A page that cannot verify its reader sends them to /login. Each half is right alone, but
// they test different things: the page checks mk_at with the website's copy of the public key, the refresh asks the
// API about the session. Wherever the two disagree (the website holding another key than the one the API signs
// with, after a rotation that reached the API first; an mk_at another script wrote for the page's path), the person
// bounced between them, measured at hundreds of round trips in ten seconds, each one a new sessions row.
//
// So the automatic half is bounded: at most one automatic resume a minute in a tab, whatever the destination, so a
// loop that changes its destination is held too; after that, /login shows the form, which always works. The mark is
// the tab's own (sessionStorage). Where it cannot be read or written, /login does not resume on its own at all.
//
// And the wait is bounded: the form shows after RESUME_WAIT_MS whatever the refresh is doing, and a late success
// still sends the person back, unless they have asked for a code meanwhile. The resume never aborts the request: the
// API rotates mk_rt on every refresh and forgives the old one only within thirty seconds (0020), so an answer the
// browser never took would leave it holding a token the API reads as reuse, which ends the whole sign-in. Two things
// do give it up (`@/lib/api/auth`, refresh): the person asking for a code, because its answer must not land on top of
// the sign-in by code (the W-1 round-3 review's X1), and its own bound, because every sign-in waits for it. That cost
// then falls on a sign-in the person is replacing, or on one slower than the bound: fifteen seconds while another
// request waits for the lock, a minute while none does (W-1h).

/** The shortest time between two automatic resumes in one tab. */
export const RESUME_EVERY_MS = 60_000;

/** How long /login waits for the refresh before it shows the form anyway. */
export const RESUME_WAIT_MS = 5_000;

/** Where the tab notes its last automatic resume (sessionStorage). */
export const RESUME_MARK = "mokawlon.login.resumedAt";

type Marks = Pick<Storage, "getItem" | "setItem">;

/** The tab's sessionStorage, or null where there is none to have (no window, or storage refused). */
export function tabStorage(): Marks | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Whether /login may resume on its own now; when it may, the tab notes that it did. Not when the tab resumed less
 * than RESUME_EVERY_MS ago (either side of now, so a clock set back does not unbound it), and not when the mark
 * cannot be read or written.
 */
export function claimAutomaticResume(marks: Marks | null, now: number): boolean {
  if (!marks) return false;
  try {
    const last = Number(marks.getItem(RESUME_MARK));
    if (Number.isFinite(last) && last > 0 && Math.abs(now - last) < RESUME_EVERY_MS) return false;
    marks.setItem(RESUME_MARK, String(now));
    return true;
  } catch {
    return false;
  }
}

/**
 * One automatic resume. Asks `refresh`; with a sign-in to resume, `resumed`. The form (`showForm`, once) when it
 * refuses, when it fails, or when `waitMs` pass first, after which a success still calls `resumed`. Returns the
 * stop, for an effect's cleanup: nothing is called after it.
 */
export function resumeSignIn(
  refresh: () => Promise<{ ok: boolean }>,
  resumed: () => void,
  showForm: () => void,
  waitMs: number = RESUME_WAIT_MS,
): () => void {
  let live = true;
  let shown = false;
  const form = () => {
    if (live && !shown) {
      shown = true;
      showForm();
    }
  };
  const wait = setTimeout(form, waitMs);
  refresh().then(
    (r) => {
      if (!live) return;
      clearTimeout(wait);
      if (r.ok) resumed();
      else form();
    },
    () => {
      if (!live) return;
      clearTimeout(wait);
      form();
    },
  );
  return () => {
    live = false;
    clearTimeout(wait);
  };
}
