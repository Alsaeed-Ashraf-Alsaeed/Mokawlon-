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
 * ## Identity comes first, as it does in the app
 *
 * There is no email and no password anywhere in this product. On Firebase, `requestOtp` sends a code over WhatsApp, `verifyOtp`
 * returns a custom token whose uid is the phone number, and exchanging it is what makes `isOwner(phone)` true in `firestore.rules`.
 * On the new backend the code is the sign-in's own (A1–A3, W-1), and a new number's account is made at the wall — a name and the
 * texts' acceptance — before the form is drawn. The brief takes photographs, and the bucket takes a photograph only from a session
 * (`storage.rules`; the API's uploads need the sign-in too), so the number is proven BEFORE the form, which then holds the session its
 * uploads and its one send need. The app cannot post without an account either.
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
import { BusyLabel } from "@/components/Busy";
import { validateName, validatePhone, composePhone, SAUDI } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { TRADES } from "@/lib/generated/services";
import { keepDigits } from "@/lib/digits";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { wallRefusal } from "@/components/auth/wallChecks";
import { loadQuoteEngine } from "@/components/quote/quoteChoice";
import type { QuoteAccount } from "@/components/quote/quoteEngine";
import type { Channel } from "@/components/auth/signInEngine";
import { OtpChannelPicker, SmsAnchor } from "@/components/auth/OtpChannelPicker";
import { sentToLine } from "@/components/auth/otpChannel";
import type { RequestOwner } from "@/components/me/requestEngine";
import { ACCOUNT_UNREAD } from "@/lib/models/requestStart";
import { PLACES } from "@/lib/cities";

/** The project form, loaded when it is drawn: a stranger on this landing page sees a phone field first, and the form (its type
 *  catalogue, its map and its photograph pickers) is the weight they have not asked for yet. It server-renders for a visitor who is in. */
const RequestForm = dynamic(() => import("@/components/me/RequestForm").then((m) => m.RequestForm), {
  loading: () => <div aria-busy="true" className="min-h-40" />,
});

const PREFERRED_COUNTRIES: Country[] = PREFERRED_ISO.map((iso) =>
  COUNTRIES.find((c) => c.iso === iso),
).filter((c): c is Country => Boolean(c));

/** The visitor's way in: a number, its code, and — for a new number, or an account with no name — a name; then the brief. */
type Step = "phone" | "code" | "name" | "brief";

/** The rail a visitor who arrives signed out sees: their number, then the project. A signed-in visitor has no rail: the form is the
 *  first thing they see. `code` and `name` share the phone step's dot — it is the same question, still being answered. */
const DOTS: Step[] = ["phone", "brief"];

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
  // The new backend's account of a signed-in visitor needs no read (its API knows the name), so its first paint is the form; on
  // Firebase the account is read once (below) before it is.
  const signedInAtOnce = sessionPhone !== null && builtSignIn === "api";
  const [step, setStep] = useState<Step>(sessionPhone !== null ? "brief" : "phone");
  /** The account the project is filed under, once known: a signed-in visitor's, or the one a proven number has. */
  const [account, setAccount] = useState<QuoteAccount | null>(signedInAtOnce ? SIGNED_IN : null);
  /** Whether a number was proven in this visit (a code answered, or a new number's account made), as opposed to the cookie's word. */
  const [proven, setProven] = useState(false);
  /** On the new backend, a new number's wall: the ticket its account is made from, and the texts' acceptance asked beside its
   *  name (W-2l). Firebase's account is made with the name, and never asks. */
  const [ticket, setTicket] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);

  /**
   * The number this browser can actually WRITE as, which is not always the one the cookie names — see the note at the top of the
   * file. Seeded from the cookie so the common case renders the form on the first paint, then corrected by Firebase within
   * milliseconds of mount: `onAuthStateChanged` fires with null when there is no client session, and that null demotes the visitor
   * back to the phone step.
   */
  const [authPhone, setAuthPhone] = useState<string | null>(sessionPhone);
  const [error, setError] = useState<string | null>(null);
  /** FIREBASE-SMS (owner, 7 Nov: "app sender for the whatsapp and firebase for sms"): the code by WhatsApp, preselected, or by a
   *  text message, as /login offers them; the choice drawn only when this build can text. */
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [smsOffered, setSmsOffered] = useState(false);
  useEffect(() => {
    // The build's engine corrects it: Firebase from its own client session, the new backend not at all — its session is the cookie
    // the page verified (W-2l).
    let off: (() => void) | null = null;
    let gone = false;
    void loadQuoteEngine().then((engine) => {
      if (gone) return;
      off = engine.watchSession(sessionPhone, setAuthPhone);
      setSmsOffered(engine.sms === true);
    });
    return () => {
      gone = true;
      off?.();
    };
  }, [sessionPhone]);

  // A visitor the session already knows, on Firebase: the account is read once, for the name the project is filed under (the new
  // backend's needs none). An account with no name is asked for one, as a proven number's is.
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

  const [busy, setBusy] = useState(false);
  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  /** A signed-in customer never types a number, so there is nothing to compose: the session's own number is the one the project is
   *  filed under. */
  const phone = authPhone ?? composePhone(country, subscriber);

  /** The form is drawn once the visitor is in, with an account to file under that needs no name asked. */
  const entered = (authPhone !== null || proven) && account !== null && !account.needsName && step === "brief";
  // The step drawn: the brief only when the visitor is in; a "brief" before then (the cookie's word not yet confirmed by Firebase, or
  // demoted by it) is the phone step, or nothing while the account is being read.
  const view: Step | "reading" = entered ? "brief" : step === "brief" ? (authPhone !== null && account === null ? "reading" : "phone") : step;

  const owner: RequestOwner | null =
    builtSignIn === "api" || account === null ? null : { phone, name: account.name, imageUrl: "" };

  /* ------------------------------------------------------------------ steps */

  /** The visitor is in: their account is the project's, and the form is next. */
  const enter = (read: QuoteAccount) => {
    setAccount(read);
    setProven(true);
    setStep(read.needsName ? "name" : "brief");
  };

  const sendCode = async () => {
    const invalid = validatePhone(subscriber, country);
    if (invalid) return setError(invalid);

    setBusy(true);
    setError(null);
    try {
      const sent = await (await loadQuoteEngine()).send(phone, channel);
      if (!sent.ok) {
        setError(sent.message);
        return;
      }
      setCode("");
      setStep("code");
    } catch {
      // The engine itself did not arrive: nothing was sent.
      setError("تعذر إرسال الكود، برجاء المحاولة لاحقاً");
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async () => {
    if (code.trim().length < 4) return setError("برجاء إدخال الكود");

    setBusy(true);
    setError(null);
    try {
      const verified = await (await loadQuoteEngine()).verify(phone, code, channel);
      if (verified.ok === "wall") {
        // A new number on the new backend: its account is made from this ticket, with a name and the texts' acceptance, before the
        // form is drawn.
        setTicket(verified.ticket);
        setTerms(false);
        setStep("name");
        return;
      }
      if (!verified.ok) {
        setError(verified.message);
        return;
      }
      enter(verified);
    } catch {
      setError("تعذر إتمام الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  };

  const confirmName = async () => {
    const invalid = validateName(name);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const engine = await loadQuoteEngine();
      if (ticket) {
        // The wall's own checks and words (PhoneOtpFlow's): «الموافقة على الشروط», since the account is made with the acceptance of
        // both texts on record (A3, owner 22 October 2026).
        const refused = wallRefusal(name, terms);
        if (refused) return setError(refused);
        const made = await engine.register(ticket, name.trim());
        if (!made.ok) {
          setError(made.message);
          return;
        }
        setTicket(null);
        enter({ name: name.trim(), exists: true, needsName: false });
        return;
      }
      // Firebase's account is written with the name, when there is none yet; a name on file is the one filed under.
      const hasAccount = account?.exists ?? false;
      const made = await engine.makeAccount({ phone, name: name.trim(), hasAccount });
      if (!made.ok) {
        setError(made.message);
        return;
      }
      enter({ name: name.trim(), exists: true, needsName: false });
    } catch {
      setError("تعذر إتمام الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------------------------------------------- view */

  // The rail: only for a visitor who arrived signed out. Their number is the first dot (the code and the name are the same
  // question), the project the second.
  const showRail = sessionPhone === null;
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

        {view === "phone" && (
          <Screen
            title="رقم جوالك"
            hint={`نرسل لك كود تأكيد ${channel === "sms" ? "برسالة نصية" : "على واتساب"}. لن يظهر رقمك في صفحة الطلب.`}
          >
            <div className="flex flex-row-reverse gap-2">
              <select
                value={country.iso}
                onChange={(e) =>
                  setCountry(
                    PREFERRED_COUNTRIES.find((c) => c.iso === e.target.value) ??
                      SAUDI,
                  )
                }
                aria-label="الدولة"
                className="rounded-2xl border border-line bg-surface px-2 py-3.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              >
                {PREFERRED_COUNTRIES.map((c) => (
                  <option key={c.iso} value={c.iso}>
                    {c.flag} {c.dialCode}
                  </option>
                ))}
              </select>
              <input
                value={subscriber}
                onChange={(e) => {
                  setError(null);
                  setSubscriber(keepDigits(e.target.value));
                }}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="5XXXXXXXX"
                aria-label="رقم الجوال"
                dir="ltr"
                className="min-w-0 flex-1 rounded-2xl border border-line bg-surface p-3.5 text-start outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </div>
            {smsOffered && <OtpChannelPicker channel={channel} onChange={setChannel} disabled={busy} />}
            <Actions onNext={sendCode} label="أرسل الكود" busy={busy} />
          </Screen>
        )}

        {view === "code" && (
          <Screen
            title="أدخل كود التأكيد"
            hint={`${sentToLine(channel)} ${phone}`}
          >
            <input
              value={code}
              onChange={(e) => {
                setError(null);
                setCode(keepDigits(e.target.value));
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="••••"
              aria-label="كود التأكيد"
              dir="ltr"
              className="w-full rounded-2xl border border-line bg-surface p-4 text-center text-xl font-bold tracking-[0.4em] outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            <button
              type="button"
              onClick={sendCode}
              disabled={busy}
              className="mt-3 text-sm text-accent underline disabled:opacity-50"
            >
              إعادة إرسال الكود
            </button>
            <Actions
              onBack={() => setStep("phone")}
              onNext={confirmCode}
              label="تأكيد"
              busy={busy}
            />
          </Screen>
        )}

        {view === "name" && (
          <Screen title="ما اسمك؟" hint="يظهر للمقاولين الذين يقدمون العروض">
            <input
              value={name}
              onChange={(e) => {
                setError(null);
                setName(e.target.value);
              }}
              autoComplete="name"
              placeholder="الاسم"
              aria-label="الاسم"
              className="w-full rounded-2xl border border-line bg-surface p-3.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            {ticket && (
              // /join's sentence, and the app's row (AuthTermsRow), as the sign-in page's wall asks it. The texts open
              // in a new tab: the code is already spent here, and leaving the page would take the ticket with it.
              <label className="mt-4 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => {
                    setError(null);
                    setTerms(e.target.checked);
                  }}
                  className="mt-1 size-4"
                />
                <span className="text-sm">
                  أوافق على{" "}
                  <a href="/terms" target="_blank" className="text-accent">
                    الشروط والأحكام
                  </a>{" "}
                  و
                  <a href="/privacy" target="_blank" className="text-accent">
                    سياسة الخصوصية
                  </a>
                </span>
              </label>
            )}
            <Actions onNext={confirmName} label="متابعة" busy={busy} />
          </Screen>
        )}

        {error && view !== "brief" && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {/* Firebase's invisible reCAPTCHA renders here when a text message is asked for (smsEngine), outside the
            screens, so «إعادة إرسال الكود» on the code screen finds it. */}
        {smsOffered && <SmsAnchor />}
      </div>

      <p className="mt-4 text-center text-xs leading-relaxed text-ink-faint">
        بنشر الطلب فإنك توافق على أن يتواصل معك المقاولون المطابقون لتخصص
        مشروعك.
      </p>
    </div>
  );
}

function Screen({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rise-in">
      <h2 className="text-lg font-bold">{title}</h2>
      {hint && <p className="mt-1 text-sm leading-relaxed text-ink-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Actions({
  onBack,
  onNext,
  label,
  busy = false,
}: {
  onBack?: () => void;
  onNext: () => void;
  label: string;
  busy?: boolean;
}) {
  return (
    <div className="mt-6 flex items-center gap-3">
      <button
        type="button"
        onClick={onNext}
        disabled={busy}
        className="btn btn-primary flex-1 disabled:opacity-60"
      >
        <BusyLabel busy={Boolean(busy)}>{label}</BusyLabel>
      </button>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="rounded-full px-5 py-3 font-medium text-ink-muted transition-colors duration-fast hover:text-ink disabled:opacity-50"
        >
          رجوع
        </button>
      )}
    </div>
  );
}
