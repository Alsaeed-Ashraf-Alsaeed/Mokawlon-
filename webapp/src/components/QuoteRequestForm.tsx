// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * "اطلب عروض أسعار" — the public funnel.
 *
 * A customer describes a job once and contractors come to them, instead of the customer calling down a list. It is the same
 * project the phone app posts, and since 0511 it is taken THE SAME WAY: the funnel signs a visitor in and then draws the one
 * project form (`me/RequestForm`, the same component `/me/requests/new` draws) — the full brief, type, specs, place, photographs,
 * as the app's post form asks it — and sends ONE D3 with it, through that form's own engine. It used to send a thin request (a
 * trade, a city, a paragraph) and then offer the full brief as an edit of the project it had just sent; nobody edits a project once
 * it is sent (the owner, 23 Nov 2026, first-hand: «a user can't edit a project unless a moderator took it down»), and the owner's
 * answer to the funnel (question 16: «the site should be the same as the phone») is that the brief is taken BEFORE the send. So
 * there is no follow-on link, no query for it, and no second form: a second form is a second write path for one document, and two
 * write paths are how the phone and the browser come to disagree about what they are storing.
 *
 * ## Identity comes first, as it does in the app, and it is the site's ONE sign-in
 *
 * There is no email and no password anywhere in this product. The visitor signs in with `PhoneOtpFlow` — the very component `/login` draws, with
 * the app's wall words (`signup_wall_page.dart`: «حساب جديد», «لا يوجد حساب على …، أنشئ حسابك الآن», «الاسم», «إنشاء الحساب») and its role
 * FIXED to customer, since a project is a customer's and «مقاول» chosen at the wall would be refused `not_a_customer` only at the send, after the
 * whole brief. On Firebase, `requestOtp` sends a code over WhatsApp, `verifyOtp` returns a custom token whose uid is the phone number, and
 * exchanging it is what makes `isOwner(phone)` true in `firestore.rules`; on the new backend the code is the sign-in's own (A1–A3, W-1), and a new
 * number's account is made at the wall — a name and the texts' acceptance — before the form is drawn. The brief takes photographs, and the bucket takes a photograph only from a session
 * (`storage.rules`; the API's uploads need the sign-in too), so the number is proven BEFORE the form, which then holds the session its
 * uploads and its one send need. The app cannot post without an account either. Once the number is proven the page reads again
 * (`router.refresh()`), so a CONTRACTOR who signs in here is drawn the page's own notice before they fill anything in, not refused `not_a_customer`
 * at the send of a whole brief.
 *
 * ## …but only once, and only for somebody the session does not already know
 *
 * `sessionPhone` is the page's: Firebase's `currentPhone()`, a cookie decode, or on the new backend the signed-in account's number
 * (`currentAccount()`). When it is set, the phone, code and name steps are never rendered: the form is the first thing drawn. A
 * customer posting a second project used to retype a number the server already knew and burn a paid WhatsApp message to prove it,
 * and a third one inside the hour was refused by `requestOtp`'s own cooldown — an account in good standing, rate-limited out of the
 * product by the flow meant for strangers.
 *
 * The cookie alone is not enough to WRITE on Firebase, though: Firestore's client SDK carries its own session in IndexedDB, and the
 * two can diverge (Safari evicts script-writable storage after seven days of inactivity while the httpOnly session cookie lives on).
 * So the cookie decides what to RENDER and `onAuthStateChanged` decides what is TRUE: if Firebase resolves to no user, or to a
 * different one, the visitor goes back to the phone step like any stranger. Wrong-but-safe is a form one step longer than it needed
 * to be; wrong-but-unsafe is a permission error on the last click of a project somebody spent five minutes describing. All of that is
 * Firebase's. The new backend keeps no second session in the browser: its cookie is the session, verified on the server, so its engine
 * takes the page's word (`apiQuoteEngine.watchSession`) and its first paint is the form.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { BusyLabel } from "@/components/Busy";
import { validateName } from "@/lib/phone";
import { TRADES } from "@/lib/generated/services";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { loadQuoteEngine } from "@/components/quote/quoteChoice";
import type { QuoteAccount } from "@/components/quote/quoteEngine";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";
import { CODE_BUTTON, SIGN_IN_TITLES, SIGN_IN_WORDS } from "@/components/auth/signInWords";
import type { RequestOwner } from "@/components/me/requestEngine";
import { ACCOUNT_UNREAD } from "@/lib/models/requestStart";
import { PLACES } from "@/lib/cities";

/** The project form, loaded when it is drawn: a stranger on this landing page sees a phone field first, and the form (its type
 *  catalogue, its map and its photograph pickers) is the weight they have not asked for yet. It server-renders for a visitor who is in. */
const RequestForm = dynamic(() => import("@/components/me/RequestForm").then((m) => m.RequestForm), {
  loading: () => <div aria-busy="true" className="min-h-40" />,
});

/** The visitor's way in, then the brief: the sign-in (`PhoneOtpFlow`: number, code, and a new number's wall), a name only where Firebase's account has none,
 *  and the project form. */
type Step = "signin" | "name" | "brief";

/** The step titles, the app's (welcome_screen.dart, otp_page.dart), the code step's button and the two words the app says differently from
 *  the flow's own: shared with `/login` (`@/components/auth/signInWords`), and re-exported here for the funnel's tests. */
export { CODE_BUTTON, SIGN_IN_TITLES, SIGN_IN_WORDS };

/** The rail a visitor who arrives signed out sees: their number, then the project. A signed-in visitor has no rail: the form is the
 *  first thing they see. The code and the wall are the number's step: it is the same question, still being answered. A visitor who
 *  ARRIVED signed out keeps it until the page is left: their own sign-in makes the page read again and hands it a session, and that must
 *  not take the rail away at the moment its second dot is meant to light («خطوة 2 من 2»). */
const DOTS = ["signin", "brief"] as const;

/** The account a signed-in new-backend visitor files under: the API knows its name and needs none asked (apiQuoteEngine's). */
const SIGNED_IN: QuoteAccount = { name: "", exists: true, needsName: false };

export function QuoteRequestForm({
  initialService,
  initialCity,
  budgetMin = 0,
  budgetMax = 0,
  sessionPhone = null,
}: {
  initialService?: string;
  initialCity?: string;
  /** The page's `?min` and `?max`, which only the removed cost estimator ever linked with. Zero means unstated, and
   *  stays unstated. */
  budgetMin?: number;
  budgetMax?: number;
  /** `currentPhone()` from the page: the number on the session cookie, or null
   *  for a visitor the server does not recognise. */
  sessionPhone?: string | null;
}) {
  const router = useRouter();
  /** Whether the visitor ARRIVED signed out, decided once, on the first draw: the rail is theirs for the whole visit. `sessionPhone` is the page's and
   *  turns non-null when their own sign-in has the page read again (`router.refresh()`), so reading it for the rail took the rail away under them the
   *  moment the number was proven (the B0 review's L-b). The app has no counterpart to hold it to: its form is reached only signed in. */
  const [arrivedSignedOut] = useState(sessionPhone === null);
  // The new backend's account of a signed-in visitor needs no read (its API knows the name), so its first paint is the form; on
  // Firebase the account is read once (below) before it is.
  const signedInAtOnce = sessionPhone !== null && builtSignIn === "api";
  const [step, setStep] = useState<Step>(sessionPhone !== null ? "brief" : "signin");
  /** The account the project is filed under, once known: a signed-in visitor's, or the one a proven number has. */
  const [account, setAccount] = useState<QuoteAccount | null>(signedInAtOnce ? SIGNED_IN : null);
  /** The number proven in this visit (a code answered, or a new number's account made), as opposed to the cookie's word. */
  const [proven, setProven] = useState<string | null>(null);
  /** Which step of the sign-in the person is on, for its title. */
  const [stage, setStage] = useState<"phone" | "code" | "wall">("phone");

  /**
   * The number this browser can actually WRITE as, which is not always the one the cookie names — see the note at the top of the
   * file. Seeded from the cookie so the common case renders the form on the first paint, then corrected by Firebase within
   * milliseconds of mount: `onAuthStateChanged` fires with null when there is no client session, and that null demotes the visitor
   * back to the sign-in.
   */
  const [authPhone, setAuthPhone] = useState<string | null>(sessionPhone);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // The build's engine corrects it: Firebase from its own client session, the new backend not at all — its session is the cookie
    // the page verified (W-2l).
    let off: (() => void) | null = null;
    let gone = false;
    void loadQuoteEngine().then((engine) => {
      if (gone) return;
      off = engine.watchSession(sessionPhone, setAuthPhone);
    });
    return () => {
      gone = true;
      off?.();
    };
  }, [sessionPhone]);

  // A visitor the session already knows, on Firebase: the account is read once, for the name the project is filed under (the new
  // backend's needs none). An account with no name is asked for one.
  useEffect(() => {
    if (!authPhone || account !== null) return;
    let gone = false;
    void loadQuoteEngine()
      .then((engine) => engine.account(authPhone))
      .then((read) => {
        if (gone) return;
        setAccount(read);
        if (read.needsName) setStep("name");
      })
      .catch(() => {
        if (!gone) setError(ACCOUNT_UNREAD);
      });
    return () => {
      gone = true;
    };
  }, [authPhone, account]);

  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  /** A signed-in customer never types a number, so there is nothing to compose: the session's own number (or the one just proven) is the one
   *  the project is filed under, and the draft is kept by. */
  const phone = authPhone ?? proven ?? "";

  /** The form is drawn once the visitor is in, with an account to file under that needs no name asked. */
  const entered = (authPhone !== null || proven !== null) && account !== null && !account.needsName && step === "brief";
  // The step drawn: the brief only when the visitor is in; a "brief" before then (the cookie's word not yet confirmed by Firebase, or
  // demoted by it) is the sign-in, or nothing while the account is being read.
  const view: Step | "reading" = entered ? "brief" : step === "brief" ? (authPhone !== null && account === null ? "reading" : "signin") : step;

  const owner: RequestOwner | null =
    builtSignIn === "api" || account === null ? null : { phone, name: account.name, imageUrl: "" };

  /* ------------------------------------------------------------------ steps */

  /** The sign-in answered (`PhoneOtpFlow`: the code was right, or the new number's account was made as a customer): the visitor is in. The page reads
   *  again, so a contractor who signed in is drawn its notice (NOT_A_CUSTOMER) before they fill in a brief; a customer sees the form. */
  const signedIn = async (number: string) => {
    setProven(number);
    setError(null);
    router.refresh();
    if (builtSignIn === "api") {
      setAccount(SIGNED_IN);
      setStep("brief");
      return;
    }
    // Firebase: the account behind the number, for the name the project is filed under.
    try {
      const read = await (await loadQuoteEngine()).account(number);
      setAccount(read);
      setStep(read.needsName ? "name" : "brief");
    } catch {
      setError(ACCOUNT_UNREAD);
    }
  };

  /** Firebase only: an account with no name is asked for one, and written with it (the new backend's name was asked at the wall). */
  const confirmName = async () => {
    const invalid = validateName(name);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const made = await (await loadQuoteEngine()).makeAccount({ phone, name: name.trim(), hasAccount: account?.exists ?? false });
      if (!made.ok) {
        setError(made.message);
        return;
      }
      setAccount({ name: name.trim(), exists: true, needsName: false });
      setStep("brief");
    } catch {
      setError("تعذر إتمام الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------------------------------------------- view */

  // The rail: only for a visitor who arrived signed out, and for as long as they are on the page. Their number is the first dot (the code and the
  // wall are the same question), the project the second.
  const showRail = arrivedSignedOut;
  const dotIndex = view === "brief" ? 1 : 0;

  // What the form opens with: the page's `?service` (one trade of the catalogue, as the app's «اطلب عرض سعر» hands one over) and
  // `?city`, and the estimator's budget when a link carries one.
  const start =
    initialService && TRADES.some((t) => t.label === initialService)
      ? { details: null, services: [initialService], inspiration: [], source: null }
      : null;
  const opensOn = initialCity && PLACES.includes(initialCity) ? initialCity : null;
  const budget = budgetMin > 0 || budgetMax > 0 ? { min: budgetMin, max: budgetMax } : null;

  return (
    <div>
      {showRail && (
        <ol className="mb-6 flex justify-center gap-2" aria-label={`خطوة ${dotIndex + 1} من ${DOTS.length}`}>
          {DOTS.map((s, i) => (
            <li
              key={s}
              aria-current={i === dotIndex ? "step" : undefined}
              className={`h-1.5 w-12 rounded-full transition-colors duration-medium ${i <= dotIndex ? "bg-accent" : "bg-line"}`}
            />
          ))}
        </ol>
      )}

      <div className="panel p-7 shadow-lift sm:p-9">
        {view === "reading" && <div aria-busy="true" className="min-h-40" />}

        {view === "brief" && (
          // THE PROJECT FORM, the one `/me/requests/new` draws: the full brief and its one send, with the note that a sent project is
          // not edited over its button (0511). Its own engine files the project under the account the visitor is in as.
          <RequestForm phone={phone} owner={owner} start={start} homeCity={opensOn} budget={budget} />
        )}

        {view === "signin" && (
          <div className="rise-in">
            {stage !== "wall" && <h2 className="mb-4 text-lg font-bold">{SIGN_IN_TITLES[stage]}</h2>}
            <PhoneOtpFlow onSignedIn={(number) => void signedIn(number)} submitLabel={CODE_BUTTON} fixedRole="customer" onStage={setStage} words={SIGN_IN_WORDS} />
          </div>
        )}

        {view === "name" && (
          <div className="rise-in">
            <h2 className="text-lg font-bold">ما اسمك؟</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">يظهر للمقاولين الذين يقدمون العروض</p>
            <input
              value={name}
              onChange={(e) => {
                setError(null);
                setName(e.target.value);
              }}
              autoComplete="name"
              placeholder="الاسم"
              aria-label="الاسم"
              className="mt-4 w-full rounded-2xl border border-line bg-surface p-3.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            <div className="mt-6 flex items-center gap-3">
              <button type="button" onClick={confirmName} disabled={busy} className="btn btn-primary flex-1 disabled:opacity-60">
                <BusyLabel busy={busy}>متابعة</BusyLabel>
              </button>
            </div>
          </div>
        )}

        {error && view !== "brief" && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>

      <p className="mt-4 text-center text-xs leading-relaxed text-ink-faint">
        بنشر الطلب فإنك توافق على أن يتواصل معك المقاولون المطابقون لتخصص
        مشروعك.
      </p>
    </div>
  );
}
