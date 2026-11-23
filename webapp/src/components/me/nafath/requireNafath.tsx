// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * NOBODY PUBLISHES ANYTHING OR CONTACTS ANYONE WITHOUT NAFATH — the site's half of the app's `requireNafath`
 * (mobile-app/lib/ui/widgets/nafath/nafath_guard.dart, c4013f8db; the owner, 20 Nov 2026, first-hand: «no one can publish
 * a project or a good or contacting anyone without nafath verficatIon», «so to publish a good or a project or to message
 * anyone you have to verify through nafath first», «1- yes anythng should require nafath»).
 *
 * Asked FIRST at every door that publishes or contacts, before anything is written, with one line:
 * `if (!(await requireNafath())) return;`
 *  - a project, a good, a property advert or a sponsored ad sent, edited (an edit sends it back to review), reopened,
 *    switched back on, taken back from sold or closed, or renewed;
 *  - a chat opened (by an account, by an advert, by a hire), a message or a photo sent;
 *  - a quote filed or filed again, a price answered (accepted, declined or countered), a site visit proposed or
 *    confirmed, a quote accepted (the hire opens the chat), a contractor invited.
 * Never of what takes something down or turns something away: a close, a switch-off, a pause, a withdrawal, a quote
 * turned down, a visit declined.
 *
 * The server refuses the same writes (migration 0498: `403 forbidden {reason: nafath_required}`, said in the app's words by
 * `apiMessage`); this asks before the write, so the person verifies on the spot and the door goes on, nothing typed lost.
 *
 * True when the door may go on: the account is verified, or the platform does not ask (the switch, GET /config/nafath), or
 * the sheet just verified it. False when the sheet was closed unverified: the door then does nothing, and its page stays as
 * it was. A guest, and a Firebase build, go on: a guest's door asks for the sign-in first, and Firebase has no gate.
 *
 * Where the app reads the account it holds in memory, the site asks GET /me at each ask (the browser holds no account,
 * and a sign-out here does not reload the page, so a remembered «verified» could answer for the next account). The switch
 * is read at each ask too, and only for an account not verified, never from the browser's cache (the route allows five
 * minutes): a switch turned on while the page is open is met here, not at the server's refusal. A read that fails goes on,
 * as the app's off: the server's own refusal is then said in words. Read cost: one GET per press of a door for a verified
 * account, two for one not verified; a guest none.
 *
 * The sheet is the site's NafathSheet on its national id's step, saying why it opened (NAFATH_FIRST_LINE), over the page
 * in a root of its own, so a door needs no provider and no markup: it is loaded only when an ask needs it. A second press
 * while an ask is out answers false at once: the first press goes on, the second does not write twice.
 */
import type { Root } from "react-dom/client";
import { apiGet, apiRequest } from "@/lib/api/client";
import { builtSignIn, type SignIn } from "@/lib/auth/builtSignIn";
import { GATE_OFF, gateFrom, markNafathCookie, NAFATH_FIRST_LINE, type NafathGate } from "@/lib/nafath";

/** What an ask found: go on, or the sheet first, worded by the gate. */
export type NafathGateAnswer = { kind: "go" } | { kind: "ask"; gate: NafathGate };

const GO: NafathGateAnswer = { kind: "go" };

/** Past the browser's HTTP cache: the account and the switch as the server holds them now. */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

export interface NafathGateReads {
  signIn?: SignIn;
  fetcher?: typeof fetch;
  /** Told when the account was found verified, for the header's dot (markNafathCookie). */
  mark?: (verified: boolean) => void;
}

/**
 * Whether the door goes on or the sheet comes first (requireNafath's first half). The account first (GET /me), then the
 * switch (GET /config/nafath), each only when the one before leaves the question open.
 */
export async function nafathGateAnswer({ signIn = builtSignIn, fetcher = fresh, mark = markNafathCookie }: NafathGateReads = {}): Promise<NafathGateAnswer> {
  if (signIn !== "api") return GO;
  try {
    // Signed only: a guest's press sends nothing (the client reads the sign-in's mark) and goes on to its door's sign-in.
    const me = await apiRequest<{ nafathVerified?: unknown }>("GET", "/me", undefined, fetcher, { signedOnly: true });
    if (!me.ok) return GO;
    if (me.data?.nafathVerified === true) {
      mark(true);
      return GO;
    }
  } catch {
    return GO;
  }
  let gate: NafathGate = GATE_OFF;
  try {
    const got = await apiGet<unknown>("/config/nafath", fetcher);
    if (got.ok) gate = gateFrom(got.data);
  } catch {
    // Off, as a switch that cannot be read is.
  }
  return gate.requiredForPublishers ? { kind: "ask", gate } : GO;
}

/** How the sheet is shown: over the page, answering whether the account came out verified. */
export type ShowNafathSheet = (gate: NafathGate) => Promise<boolean>;

/** An ask under way: a second press meanwhile answers false. */
let asking = false;

/**
 * The gate at a door: `if (!(await requireNafath())) return;` before anything is written, and before any sheet of the
 * door's own opens. See the top of this file.
 */
export async function requireNafath(
  reads: NafathGateReads = {},
  show: ShowNafathSheet = showNafathSheet,
): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try {
    const answer = await nafathGateAnswer(reads);
    if (answer.kind === "go") return true;
    return await show(answer.gate);
  } finally {
    asking = false;
  }
}

/** For tests: forgets an ask left under way. */
export function forgetNafathAsk(): void {
  asking = false;
}

let host: Root | null = null;

/**
 * NafathSheet over the page, in a root of its own made at the first ask and kept for the page's life (a closed sheet
 * draws nothing). The sheet and React's root are loaded only now. Resolves once, on the sheet's close.
 */
export const showNafathSheet: ShowNafathSheet = async (gate) => {
  const [{ createRoot }, { NafathSheet }] = await Promise.all([import("react-dom/client"), import("./NafathSheet")]);
  if (!host) {
    const el = document.createElement("div");
    el.setAttribute("data-nafath-gate", "");
    document.body.appendChild(el);
    host = createRoot(el);
  }
  const root = host;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const draw = (open: boolean) =>
      root.render(
        <NafathSheet
          open={open}
          gate={gate}
          why={NAFATH_FIRST_LINE}
          onClose={(verified) => {
            draw(false);
            if (settled) return;
            settled = true;
            resolve(verified);
          }}
        />,
      );
    draw(true);
  });
};
