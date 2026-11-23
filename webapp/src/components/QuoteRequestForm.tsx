// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * "اطلب عروض أسعار" — the request-for-quote flow.
 *
 * A customer describes a job once and contractors come to them, instead of the
 * customer calling down a list. It is the same request the phone app posts,
 * written by the build's engine (`quote/quoteChoice.ts`, W-2l). Firebase's
 * writes `users/{phone}/askedServices/{date}`, and the
 * `onAskedServiceCreated` Cloud Function does the rest — it queries
 * contractors by trade and city and notifies up to a capped number of them.
 * The new backend's sends it to D3, which files it pending; the database
 * announces it when a moderator opens it (0264).
 * Nothing about that fan-out is reimplemented here, and nothing here should be:
 * doing it in both places would notify every matching contractor twice.
 *
 * ## Why it is one question per screen
 *
 * Published form data is consistent and one-directional: completion falls
 * roughly 23% → 17% → 11% as a form goes from three fields to five to seven,
 * and splitting the *same* fields across steps beats a single long form by a
 * wide margin. So the information collected here is deliberately small — trades,
 * city, a paragraph, a number — and it is asked one screen at a time.
 *
 * Two things are therefore *not* asked. **Budget**: the highest-friction and
 * least honest field in this kind of form, and `budgetMin`/`budgetMax` already
 * treat 0 as "not stated" rather than "free". It is carried through only from
 * the page's `?min` and `?max`, which the cost estimator handed over until the
 * owner removed it (10 Nov 2026); nothing on the site links with them now.
 * **Photos** are asked on the details
 * step now that the bucket's CORS rule covers this origin — optional, capped at
 * `MAX_REQUEST_IMAGES` to match the rule that will refuse a longer list.
 *
 * ## Identity is the last step, and it is the whole account system
 *
 * There is no email and no password anywhere in this product. On Firebase,
 * `requestOtp` sends a code over WhatsApp, `verifyOtp` returns a custom token
 * whose uid is the phone number, and exchanging it is what makes
 * `isOwner(phone)` true in `firestore.rules`. On the new backend the code is
 * the sign-in's own (A1–A3, W-1), and a new number's account is made at the
 * wall — a name and the texts' acceptance — before anything is published.
 * Asking for it first would put a sign-up wall in front of a form nobody has
 * invested in yet; asking for it last means the code arrives on WhatsApp —
 * which is where the contractors' replies will arrive too.
 *
 * ## …but only once, and only for somebody the session does not already know
 *
 * `sessionPhone` is the page's: Firebase's `currentPhone()`, a cookie decode,
 * or on the new backend the signed-in account's number (`currentAccount()`).
 * When it is set, the phone and code steps are not merely skipped: they are
 * never rendered, the progress rail is three dots instead of four, and the
 * details step publishes. A customer posting a second project used to retype
 * a number the server already knew and burn a paid WhatsApp message to prove
 * it, and a third one inside the hour was refused by `requestOtp`'s own
 * cooldown — an account in good standing, rate-limited out of the product by
 * the flow meant for strangers.
 *
 * The cookie alone is not enough to WRITE, though, and the difference is not
 * academic. Firestore's client SDK carries its own session in IndexedDB, and
 * the two can diverge: Safari evicts script-writable storage after seven days
 * of inactivity while the httpOnly session cookie lives on, so the server can
 * be certain who this is at exactly the moment the browser cannot prove it.
 * Publishing then dies on `isOwner(phone)` with nothing to show the customer.
 * So the cookie decides what to RENDER and `onAuthStateChanged` decides what is
 * TRUE: if Firebase resolves to no user, or to a different one, the form falls
 * back to the phone step and asks for a code like any stranger. Wrong-but-safe
 * is a form one step longer than it needed to be; wrong-but-unsafe is a
 * permission error on the last click of a project somebody spent five minutes
 * describing.
 *
 * All of that is Firebase's. The new backend keeps no second session in the
 * browser: its cookie is the session, verified on the server, so its engine
 * takes the page's word (`apiQuoteEngine.watchSession`).
 */

import { useEffect, useRef, useState } from "react";
import { BusyLabel } from "@/components/Busy";
import { AppLink as Link } from "@/components/nav/AppLink";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { composePhone, SAUDI, validateName, validatePhone } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { PLACES } from "@/lib/cities";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { MAX_REQUEST_IMAGES } from "@/lib/models/askedService";
import { ImagePicker } from "@/components/ImagePicker";
import { keepDigits } from "@/lib/digits";
import { wallRefusal } from "@/components/auth/wallChecks";
import { requireNafath } from "@/components/me/nafath/requireNafath";
import { DETAILS_FLOOR, detailsTooShort, loadQuoteEngine } from "@/components/quote/quoteChoice";
import type { Channel } from "@/components/auth/signInEngine";
import { OtpChannelPicker, SmsAnchor } from "@/components/auth/OtpChannelPicker";
import { sentToLine } from "@/components/auth/otpChannel";
import { CUSTOMER_PROJECTS } from "@/lib/models/boardOwn";
import { MY_PROJECTS_TITLE } from "@/lib/models/myProject";
import { TAP_BAND } from "@/components/tapBand";

/** The rules cap `services` at five, and the picker enforces the same number so
 *  a customer is told before the write fails rather than after. */
const MAX_TRADES = 5;


const PREFERRED_COUNTRIES: Country[] = PREFERRED_ISO.map((iso) =>
  COUNTRIES.find((c) => c.iso === iso),
).filter((c): c is Country => Boolean(c));

type Step = "trade" | "city" | "details" | "phone" | "code" | "name" | "done";

/** The screens that carry a progress dot. `code` shares the phone step's dot —
 *  it is the same question, still being answered — and `done` is past the end.
 *
 *  A signed-in customer never reaches either, so their rail is one dot shorter.
 *  Showing them four and stopping at three reads as an abandoned form. */
const DOTS: Step[] = ["trade", "city", "details", "phone"];
const DOTS_SIGNED_IN: Step[] = ["trade", "city", "details"];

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
  const [step, setStep] = useState<Step>("trade");
  /** Where the request just written is enriched, so the done screen can offer it: its address in the build's store. */
  const [enrich, setEnrich] = useState<string | null>(null);
  /** Whether the request just written waits for a moderator before any contractor sees it (the new backend's D3 files
   *  every project so), so the done screen does not say it has reached them. */
  const [pending, setPending] = useState(false);
  /** On the new backend, a new number's wall: the ticket its account is made from, and the texts' acceptance asked
   *  beside its name (W-2l). Firebase's account is written with the request, and never asks. */
  const [ticket, setTicket] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [services, setServices] = useState<string[]>(
    initialService && TRADES.some((t) => t.label === initialService)
      ? [initialService]
      : [],
  );
  const [showAllTrades, setShowAllTrades] = useState(false);
  const [city, setCity] = useState<string>(
    initialCity && PLACES.includes(initialCity) ? initialCity : "",
  );
  const [details, setDetails] = useState("");
  const [isUrgent, setIsUrgent] = useState(false);
  /** Local preview URLs (`blob:`), one per staged file, in display order. */
  const [images, setImages] = useState<string[]>([]);
  /**
   * The picked files, keyed by their preview URL, uploaded in `publish` and
   * not before. The details step runs BEFORE sign-in, and `storage.rules`
   * accepts writes from a session only — so an upload here would fail, and
   * the form that used to upload here was the one unauthenticated,
   * unmetered write path in the product. The visitor still sees their photos
   * immediately; the bucket sees them once the number is proven.
   */
  const staged = useRef(new Map<string, File>());
  const stageImage = async (file: File) => {
    const url = URL.createObjectURL(file);
    staged.current.set(url, file);
    return { url };
  };
  /** Once signed in, the name the account already carries — so a duplicate
   *  sending the visitor back to the details step republishes without a
   *  second WhatsApp code. Null means "not established on this pass", which is
   *  what sends a stranger to the phone step. */
  const [authedName, setAuthedName] = useState<string | null>(null);

  /**
   * The number this browser can actually WRITE as, which is not always the one
   * the cookie names — see the note at the top of the file.
   *
   * Seeded from the cookie so the common case renders the short form on the
   * first paint, with no flash of a phone step that will never be shown, then
   * corrected by Firebase within milliseconds of mount. `onAuthStateChanged`
   * fires with null when there is no client session, and that null is the whole
   * point of the subscription: it demotes the form back to the full flow long
   * before anyone has finished choosing a trade.
   */
  const [authPhone, setAuthPhone] = useState<string | null>(sessionPhone);
  /** FIREBASE-SMS (owner, 7 Nov: "app sender for the whatsapp and firebase for sms"): the code by WhatsApp,
   *  preselected, or by a text message, as /login offers them; the choice drawn only when this build can text. */
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [smsOffered, setSmsOffered] = useState(false);
  useEffect(() => {
    // The build's engine corrects it: Firebase from its own client session, the new backend not at all — its session
    // is the cookie the page verified (W-2l).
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

  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once the account is known, so publishing does not read it twice. */
  const [accountExists, setAccountExists] = useState(false);
  /** Whether a name must be asked before publishing, as the build's engine said when the number was proven: Firebase
   *  asks for one when the account has none; the new backend never (its request is filed under the account). */
  const [nameNeeded, setNameNeeded] = useState(true);

  /** A signed-in customer never types a number, so there is nothing to compose:
   *  the session's own number is the one the request is filed under. */
  const phone = authPhone ?? composePhone(country, subscriber);

  const toggleTrade = (label: string) => {
    setError(null);
    setServices((current) =>
      current.includes(label)
        ? current.filter((s) => s !== label)
        : current.length >= MAX_TRADES
          ? current
          : [...current, label],
    );
  };

  /* ------------------------------------------------------------------ steps */

  const goCity = () => {
    // The fan-out needs at least one trade: `onAskedServiceCreated` returns
    // early on an uncategorised request rather than notifying the whole
    // country, so a request with no trade is published to nobody.
    if (services.length === 0) return setError("اختر تخصصاً واحداً على الأقل");
    setError(null);
    setStep("city");
  };

  const goDetails = () => {
    if (!city) return setError("برجاء اختيار المدينة");
    setError(null);
    setStep("details");
  };

  const goPhone = async () => {
    setError(null);
    // Asked here, before the number: the new backend refuses short details only once the code is spent and the account
    // made (DETAILS_FLOOR). Worded as the app words a floor (property_form_page.dart: «اكتب وصفًا للعقار — 20 حرفًا على
    // الأقل»).
    if (detailsTooShort(details)) {
      setError(`اكتب تفاصيل المطلوب — ${DETAILS_FLOOR} حرفًا على الأقل`);
      return;
    }
    // Guideline 1.2, at the last screen before the request is written. The app
    // has always applied this and the site never did, so the same account
    // posting the same paragraph was filtered on a phone and unfiltered in a
    // browser.
    const obscene = rejectionReason(details);
    if (obscene) {
      setError(obscene);
      return;
    }
    // Already proven on this pass — the duplicate guard sent the visitor back
    // to edit, not to a second code. `authedName` is the name on file, or ""
    // for an account still waiting on the name step.
    if (authedName !== null) {
      await finish(authedName, accountExists, nameNeeded);
      return;
    }

    // Signed in when the page loaded, and Firebase agrees. The account is read
    // here rather than on the server for the reason the page's own note gives:
    // this is the first moment the read is certainly needed, so a signed-in
    // visitor who opens the form and leaves is not billed for it. It is also
    // the same single read `confirmCode` does on the other path — no branch
    // costs a document the other does not.
    if (authPhone) {
      setBusy(true);
      try {
        const engine = await loadQuoteEngine();
        const account = await engine.account(authPhone);
        setAccountExists(account.exists);
        setAuthedName(account.name);
        setNameNeeded(account.needsName);
        if (account.needsName) {
          setStep("name");
          return;
        }
        await publish(account.name, account.exists);
      } catch {
        setError("تعذر نشر الطلب، برجاء المحاولة مرة أخرى");
      } finally {
        setBusy(false);
      }
      return;
    }

    setStep("phone");
  };

  /** Publish under a name already established, or collect the name first.
   *  Shared by the duplicate-retry path and the name step so the two cannot
   *  drift apart on error handling. */
  const finish = async (customerName: string, hasAccount: boolean, needsName: boolean) => {
    if (needsName) {
      setStep("name");
      return;
    }
    setBusy(true);
    try {
      await publish(customerName, hasAccount);
    } catch {
      setError("تعذر نشر الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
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
        // A new number on the new backend: its account is made from this ticket, with a name and the texts'
        // acceptance, before anything is published.
        setTicket(verified.ticket);
        setTerms(false);
        setStep("name");
        return;
      }
      if (!verified.ok) {
        setError(verified.message);
        return;
      }
      setAccountExists(verified.exists);
      setAuthedName(verified.name);
      setNameNeeded(verified.needsName);

      if (verified.needsName) {
        setStep("name");
      } else {
        await publish(verified.name, verified.exists);
      }
    } catch {
      setError("تعذر إتمام الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  };

  const confirmName = async () => {
    const invalid = validateName(name);
    if (invalid) return setError(invalid);
    if (ticket) {
      // The wall's own checks and words (PhoneOtpFlow's): «الموافقة على الشروط», since the account is made with the
      // acceptance of both texts on record (A3, owner 22 October 2026).
      const refused = wallRefusal(name, terms);
      if (refused) return setError(refused);
      setBusy(true);
      setError(null);
      try {
        const made = await (await loadQuoteEngine()).register(ticket, name.trim());
        if (!made.ok) {
          setError(made.message);
          return;
        }
        setTicket(null);
        setAccountExists(true);
        setAuthedName(name.trim());
        setNameNeeded(false);
      } catch {
        setError("تعذر إتمام الطلب، برجاء المحاولة مرة أخرى");
        return;
      } finally {
        setBusy(false);
      }
      await finish(name.trim(), true, false);
      return;
    }

    setError(null);
    await finish(name.trim(), accountExists, false);
  };

  /* ---------------------------------------------------------------- publish */

  /**
   * Writes the request, and the account behind it when there is not one yet — the build's engine's to do.
   *
   * Throws on a failure the engine has no sentence for, so each caller words it by where it happened, as before; a
   * refusal it has words for is shown as it is. Never reports success that did not happen: a customer who is told
   * their request is live when the write was rejected waits for offers that will never come.
   */
  async function publish(customerName: string, hasAccount: boolean) {
    const engine = await loadQuoteEngine();
    // Same guard, same copy and same escape hatch as `me/RequestForm.tsx` and
    // `request_form_page.dart`. This form used to refuse outright, which left a
    // customer building two identical villas unable to post the second at all.
    if (await engine.similarOpen(details, phone)) {
      if (!window.confirm(
        "لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على طلبين " +
        "ويربك المقاولين. هل تريد النشر على أي حال؟",
      )) {
        setStep("details");
        return;
      }
    }
    // Nafath before the write (requireNafath; 0498): signed in here or just now, the sheet over the form; closed unverified,
    // nothing is sent and the request waits on its details, as typed.
    if (!(await requireNafath())) return setStep("details");
    const photos = images.slice(0, MAX_REQUEST_IMAGES)
      .map((local) => staged.current.get(local))
      .filter((file): file is File => Boolean(file));
    const done = await engine.publish(
      { services, city, details, isUrgent, budgetMin, budgetMax, photos },
      { phone, name: customerName, hasAccount },
    );
    if (!done.ok) {
      if (done.message === undefined) throw new Error("the request was not written");
      setError(done.message);
      return;
    }
    setEnrich(done.enrich);
    setPending(done.pending);
    setStep("done");
  }

  /* ------------------------------------------------------------------- view */

  if (step === "done") {
    return (
      <div className="panel rise-in p-10 text-center shadow-lift">
        <div
          aria-hidden="true"
          className="mx-auto grid size-16 place-items-center rounded-full bg-accent text-3xl text-white shadow-[0_10px_28px_rgba(48,101,67,0.32)]"
        >
          ✓
        </div>
        <h2 className="mt-6 text-h2 font-bold">{pending ? "تم إرسال طلبك" : "تم نشر طلبك"}</h2>
        {pending ? (
          // The app's words for a project awaiting review (my_requests_page.dart): nobody has been told of it yet.
          <p className="mx-auto mt-2 max-w-sm leading-relaxed text-ink-muted">
            مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة.
          </p>
        ) : (
          <p className="mx-auto mt-2 max-w-sm leading-relaxed text-ink-muted">
            وصل طلبك إلى مقاولين في {city} يعملون في {services[0]}. ستصلك عروضهم
            على رقمك، وعادةً خلال يوم إلى يومين.
          </p>
        )}
        {/* The lead is already captured — the four questions above are short
            because the completion figures in this file's header say they have
            to be, and nothing here changes that. What changes is that a
            customer who has just invested four screens and a phone number is a
            different person from the visitor who arrived: asking them for the
            detail NOW, when abandoning costs nothing, is how a request stops
            being a paragraph a contractor has to phone about. */}
        <div className="mt-6 flex flex-col items-center gap-3">
          {enrich && (
            <Link
              href={enrich}
              className="btn btn-primary"
            >
              أضف تفاصيل مشروعك — عروض أدق خلال دقيقتين
            </Link>
          )}
          <div className="flex flex-wrap justify-center gap-4 text-sm">
            {/* The customer's own projects, not the board: a customer is never shown the board (the app's
                seesProjectsBoard), and «مشاريعي» on «حسابي» is where theirs are. */}
            <Link href={CUSTOMER_PROJECTS} className="text-accent underline">
              {MY_PROJECTS_TITLE}
            </Link>
            <Link href="/contractors" className="text-accent underline">
              تصفح المقاولين
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const dots = authPhone ? DOTS_SIGNED_IN : DOTS;
  // `name` is the last question either way, so it sits on the rail's last dot:
  // the phone step for a stranger, the details step for somebody signed in who
  // has no name on file yet.
  const dotIndex = dots.indexOf(
    step === "code" || step === "name" ? dots[dots.length - 1] : step,
  );

  return (
    <div>
      <ol
        className="mb-6 flex justify-center gap-2"
        aria-label={`خطوة ${dotIndex + 1} من ${dots.length}`}
      >
        {dots.map((s, i) => (
          <li
            key={s}
            aria-current={i === dotIndex ? "step" : undefined}
            className={`h-1.5 w-12 rounded-full transition-colors duration-medium ${
              i <= dotIndex ? "bg-accent" : "bg-line"
            }`}
          />
        ))}
      </ol>

      <div className="panel p-7 shadow-lift sm:p-9">
        {step === "trade" && (
          <Screen
            title="ما نوع العمل المطلوب؟"
            hint={`اختر حتى ${MAX_TRADES} تخصصات`}
          >
            <ul className="flex flex-wrap gap-2">
              {(showAllTrades ? TRADES.map((t) => t.label) : TOP_TRADES).map(
                (label) => {
                  const on = services.includes(label);
                  return (
                    <li key={label}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleTrade(label)}
                        className={`${TAP_BAND} rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
                          on
                            ? "bg-accent text-white"
                            : "bg-tint text-accent hover:opacity-90"
                        }`}
                      >
                        {label}
                      </button>
                    </li>
                  );
                },
              )}
            </ul>
            {/* A 44px band over the 20px line for a phone's finger (TAP_BAND). It reaches 12px above the line, and the
                chips' bands 4px below theirs: 20px between them keeps the two apart. */}
            {!showAllTrades && (
              <button
                type="button"
                onClick={() => setShowAllTrades(true)}
                className={`${TAP_BAND} mt-5 text-sm text-accent underline`}
              >
                عرض كل التخصصات
              </button>
            )}
            <Actions onNext={goCity} label="التالي" />
          </Screen>
        )}

        {step === "city" && (
          <Screen title="أين المشروع؟">
            <ul className="flex flex-wrap gap-2">
              {PLACES.map((place) => (
                <li key={place}>
                  <button
                    type="button"
                    aria-pressed={city === place}
                    onClick={() => {
                      setError(null);
                      setCity(place);
                    }}
                    className={`${TAP_BAND} rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
                      city === place
                        ? "bg-accent text-white"
                        : "bg-accent-soft text-accent hover:bg-tint"
                    }`}
                  >
                    {place}
                  </button>
                </li>
              ))}
            </ul>
            <Actions
              onBack={() => setStep("trade")}
              onNext={goDetails}
              label="التالي"
            />
          </Screen>
        )}

        {step === "details" && (
          <Screen
            title="اشرح المطلوب باختصار"
            hint={
              DETAILS_FLOOR
                ? `${DETAILS_FLOOR} حرفًا على الأقل — كلما وضحت التفاصيل جاءت العروض أدق`
                : "اختياري، لكن كلما وضحت التفاصيل جاءت العروض أدق"
            }
          >
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 4000))}
              rows={5}
              placeholder="مثال: ترميم حمام ٤ أمتار، تغيير السيراميك والخلاطات، الشقة في الدور الثالث."
              aria-label="تفاصيل المطلوب"
              className="w-full resize-y rounded-2xl border border-line bg-surface p-4 leading-relaxed outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            <div className="mt-3">
              <ImagePicker
                value={images}
                onChange={setImages}
                max={MAX_REQUEST_IMAGES}
                label="إضافة صور للموقع"
                hint="صور المكان تساعد المقاول على تسعير أدق"
                upload={stageImage}
              />
            </div>
            <label className="mt-3 flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
                className="size-4 accent-[var(--color-accent)]"
              />
              <span>العمل عاجل ومطلوب في أقرب وقت</span>
            </label>
            <Actions
              onBack={() => setStep("city")}
              onNext={goPhone}
              label={authPhone ? "انشر الطلب" : "التالي"}
              busy={busy}
            />
          </Screen>
        )}

        {step === "phone" && (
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
            <Actions
              onBack={() => setStep("details")}
              onNext={sendCode}
              label="أرسل الكود"
              busy={busy}
            />
          </Screen>
        )}

        {step === "code" && (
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
              label="تأكيد ونشر الطلب"
              busy={busy}
            />
          </Screen>
        )}

        {step === "name" && (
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
            <Actions onNext={confirmName} label="نشر الطلب" busy={busy} />
          </Screen>
        )}

        {error && (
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
        مشروعك. الصور يمكن إضافتها لاحقاً من التطبيق، حتى{" "}
        {MAX_REQUEST_IMAGES} صور.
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
