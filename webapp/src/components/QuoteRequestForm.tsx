// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * "اطلب عروض أسعار" — the request-for-quote flow.
 *
 * A customer describes a job once and contractors come to them, instead of the
 * customer calling down a list. It is the same request the phone app posts:
 * this writes `users/{phone}/askedServices/{date}`, and the
 * `onAskedServiceCreated` Cloud Function does the rest — it queries
 * contractors by trade and city and notifies up to a capped number of them.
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
 * treat 0 as "not stated" rather than "free". It is carried through only when
 * the cost estimator hands one over, because there it is a number the customer
 * has actually seen. **Photos** are asked on the details
 * step now that the bucket's CORS rule covers this origin — optional, capped at
 * `MAX_REQUEST_IMAGES` to match the rule that will refuse a longer list.
 *
 * ## Identity is the last step, and it is the whole account system
 *
 * There is no email and no password anywhere in this product. `requestOtp`
 * sends a code over WhatsApp, `verifyOtp` returns a custom token whose uid is
 * the phone number, and exchanging it is what makes `isOwner(phone)` true in
 * `firestore.rules`. Asking for it first would put a sign-up wall in front of a
 * form nobody has invested in yet; asking for it last means the code arrives on
 * WhatsApp — which is where the contractors' replies will arrive too.
 *
 * ## …but only once, and only for somebody the session does not already know
 *
 * `sessionPhone` is `currentPhone()` from the page — a cookie decode, so it
 * costs nothing to pass. When it is set, the phone and code steps are not
 * merely skipped: they are never rendered, the progress rail is three dots
 * instead of four, and the details step publishes. A customer posting a second
 * project used to retype a number the server already knew and burn a paid
 * WhatsApp message to prove it, and a third one inside the hour was refused by
 * `requestOtp`'s own cooldown — an account in good standing, rate-limited out
 * of the product by the flow meant for strangers.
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
 */

import { useEffect, useRef, useState } from "react";
import { BusyLabel } from "@/components/Busy";
import { AppLink as Link } from "@/components/nav/AppLink";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as fbLimit,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { signIn } from "@/lib/auth/session";
import { composePhone, SAUDI, validateName, validatePhone } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { PLACES } from "@/lib/cities";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import {
  askedServiceFromJson,
  isOpen as requestIsOpen,
  MAX_REQUEST_IMAGES,
  riyadhStamp,
} from "@/lib/models/askedService";
import { ImagePicker } from "@/components/ImagePicker";
import { uploadPublicImage } from "@/lib/uploadImage";
import { keepDigits } from "@/lib/digits";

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

/** Collapses whitespace so a retyped duplicate compares equal to the original.
 *  Narrower than the app's `normalizeArabic` fold, which is not ported: this
 *  catches the case that actually happens — the same request posted twice. */
const collapse = (s: string): string => s.trim().replace(/\s+/g, " ");

export function QuoteRequestForm({
  initialService,
  initialCity,
  budgetMin = 0,
  budgetMax = 0,
  sessionPhone = null,
}: {
  initialService?: string;
  initialCity?: string;
  /** Carried from the cost estimator, which is the only place a budget on this
   *  page comes from. Zero means unstated, and stays unstated. */
  budgetMin?: number;
  budgetMax?: number;
  /** `currentPhone()` from the page: the number on the session cookie, or null
   *  for a visitor the server does not recognise. */
  sessionPhone?: string | null;
}) {
  const [step, setStep] = useState<Step>("trade");
  /** The document id just written, so the done screen can offer to enrich it. */
  const [publishedAt, setPublishedAt] = useState("");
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
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        // A uid that disagrees with the cookie is a half-swapped session, not a
        // login. Treat it as nobody rather than guessing which one is current.
        const ok =
          user !== null &&
          sessionPhone !== null &&
          keepDigits(user.uid) === keepDigits(sessionPhone);
        setAuthPhone(ok ? sessionPhone : null);
      }),
    [sessionPhone],
  );

  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once the account is known, so publishing does not read it twice. */
  const [accountExists, setAccountExists] = useState(false);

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
      await finish(authedName, accountExists);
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
        const snap = await getDoc(doc(db, "users", authPhone));
        const existingName =
          snap.exists() ? String(snap.data()?.name ?? "").trim() : "";
        setAccountExists(snap.exists());
        setAuthedName(existingName);
        if (!existingName) {
          setStep("name");
          return;
        }
        await publish(existingName, snap.exists());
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
  const finish = async (customerName: string, hasAccount: boolean) => {
    if (!customerName) {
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
      const result = await requestOtp(phone);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setCode("");
      setStep("code");
    } catch {
      // `endpoint()` throws when the OTP URL is not configured. That is a
      // deployment fault, not something the visitor did, so it gets the generic
      // copy rather than the developer's message.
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
      const result = await verifyOtp(phone, code);
      if (!result.success) {
        setError(result.message);
        return;
      }
      // A verification with no credential is not a login — see `signIn`.
      if (!(await signIn(result.token, phone))) {
        setError("تعذر إتمام تسجيل الدخول، برجاء المحاولة مرة أخرى");
        return;
      }

      // One read, doing three jobs: it decides whether to ask for a name,
      // whether an account has to be created, and what name to file the request
      // under for somebody who already has one.
      const snap = await getDoc(doc(db, "users", phone));
      const existingName =
        snap.exists() ? String(snap.data()?.name ?? "").trim() : "";
      setAccountExists(snap.exists());
      setAuthedName(existingName);

      if (existingName) {
        await publish(existingName, snap.exists());
      } else {
        setStep("name");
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

    setError(null);
    await finish(name.trim(), accountExists);
  };

  /* ---------------------------------------------------------------- publish */

  /**
   * Writes the request, and the account behind it when there is not one yet.
   *
   * Throws on failure rather than reporting success: a customer who is told
   * their request is live when the write was rejected waits for offers that
   * will never come.
   */
  async function publish(customerName: string, hasAccount: boolean) {
    const requests = collection(db, "users", phone, "askedServices");

    // A warning, never a block. Two live projects collect two split sets of
    // offers and every contractor who bids on both has wasted an evening — but
    // a customer may legitimately want two similar projects (two villas on the
    // same plan), and this form is in no position to tell that from a double
    // submit. Ten is enough to catch "I posted this last week and forgot"
    // without paging a whole history.
    //
    // Same guard, same copy and same escape hatch as `me/RequestForm.tsx` and
    // `request_form_page.dart`. This form used to refuse outright, which left a
    // customer building two identical villas unable to post the second at all.
    const typed = collapse(details);
    if (typed) {
      const recent = await getDocs(
        query(requests, orderBy("date", "desc"), fbLimit(10)),
      );
      // Through the model, like `me/RequestForm.tsx`, so the two forms cannot
      // drift on what "open" means.
      const duplicate = recent.docs.some((d) => {
        const parsed = askedServiceFromJson(
          d.data() as Record<string, unknown>, { id: d.id },
        );
        return requestIsOpen(parsed) && collapse(parsed.serviceDetails) === typed;
      });
      if (duplicate && !window.confirm(
        "لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على طلبين " +
        "ويربك المقاولين. هل تريد النشر على أي حال؟",
      )) {
        setStep("details");
        return;
      }
    }

    // Only when there is no account. A contractor who posts a request from here
    // already has a profile, and merging a name and city into it would quietly
    // rewrite the one they published.
    if (!hasAccount) {
      await setDoc(doc(db, "users", phone), {
        phone,
        name: customerName,
        location: city,
        wasCustomer: true,
        date: riyadhStamp(),
        imageUrl: "",
        aboutMe: "",
        isAvailable: true,
        services: [],
      });
    }

    // The staged photos go up now, with the session the bucket requires. In
    // display order, one at a time — six 8 MB uploads in parallel on a mobile
    // link is how a form times out.
    const uploaded: string[] = [];
    for (const local of images.slice(0, MAX_REQUEST_IMAGES)) {
      const file = staged.current.get(local);
      if (!file) continue;
      const { url } = await uploadPublicImage(file);
      uploaded.push(url);
    }

    const stamp = riyadhStamp();
    setPublishedAt(stamp);
    // Field for field with `AskedService.toJson`. `isOpen` and `status` say the
    // same thing in two vocabularies and are written together, because every
    // build before the lifecycle — and both feed filters — read the boolean.
    await setDoc(doc(requests, stamp), {
      customerName,
      customerImageUrl: "",
      customerPhone: phone,
      serviceDetails: details.trim(),
      date: stamp,
      location: city,
      isOpen: true,
      status: "open",
      completedAt: "",
      applicationsCount: 0,
      views: 0,
      services: services.slice(0, MAX_TRADES),
      budgetMin,
      budgetMax,
      images: uploaded,
      inspirationImages: [] as string[],
      isUrgent,
      locationUrl: "",
      // The funnel does not ask the catalogue's questions — it is four screens
      // on purpose, and lengthening it is the one thing the completion figures
      // in this file's header rule out. But the fields are written empty rather
      // than left absent, because Firestore does not index a missing field: a
      // request published here with no `projectType` key at all would be
      // invisible to the board facet the moment one ships, and invisible
      // silently. The customer is offered the full brief straight after this.
      projectType: "",
      contractScope: "",
      specs: {} as Record<string, unknown>,
    });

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
        <h2 className="mt-6 text-h2 font-bold">تم نشر طلبك</h2>
        <p className="mx-auto mt-2 max-w-sm leading-relaxed text-ink-muted">
          وصل طلبك إلى مقاولين في {city} يعملون في {services[0]}. ستصلك عروضهم
          على رقمك، وعادةً خلال يوم إلى يومين.
        </p>
        {/* The lead is already captured — the four questions above are short
            because the completion figures in this file's header say they have
            to be, and nothing here changes that. What changes is that a
            customer who has just invested four screens and a phone number is a
            different person from the visitor who arrived: asking them for the
            detail NOW, when abandoning costs nothing, is how a request stops
            being a paragraph a contractor has to phone about. */}
        <div className="mt-6 flex flex-col items-center gap-3">
          <Link
            href={`/me/requests/${encodeURIComponent(publishedAt)}/edit?enrich=1`}
            className="btn btn-primary"
          >
            أضف تفاصيل مشروعك — عروض أدق خلال دقيقتين
          </Link>
          <div className="flex flex-wrap justify-center gap-4 text-sm">
            <Link href="/requests" className="text-accent underline">
              تصفح الطلبات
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
                        className={`rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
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
            {!showAllTrades && (
              <button
                type="button"
                onClick={() => setShowAllTrades(true)}
                className="mt-3 text-sm text-accent underline"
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
                    className={`rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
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
            hint="اختياري، لكن كلما وضحت التفاصيل جاءت العروض أدق"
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
            hint="نرسل لك كود تأكيد على واتساب. لن يظهر رقمك في صفحة الطلب."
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
            hint={`أرسلناه على واتساب إلى ${phone}`}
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
            <Actions onNext={confirmName} label="نشر الطلب" busy={busy} />
          </Screen>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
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
