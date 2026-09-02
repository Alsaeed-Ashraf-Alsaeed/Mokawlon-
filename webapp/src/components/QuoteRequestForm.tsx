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
 * has actually seen. **Photos**: they measurably improve quote quality, but
 * uploading them needs a Storage CORS rule for this origin that does not exist
 * yet (`webapp/README.md`), and a broken upload mid-form costs the whole
 * request. The field is written as `[]` so the app can add them later.
 *
 * ## Identity is the last step, and it is the whole account system
 *
 * There is no email and no password anywhere in this product. `requestOtp`
 * sends a code over WhatsApp, `verifyOtp` returns a custom token whose uid is
 * the phone number, and exchanging it is what makes `isOwner(phone)` true in
 * `firestore.rules`. Asking for it first would put a sign-up wall in front of a
 * form nobody has invested in yet; asking for it last means the code arrives on
 * WhatsApp — which is where the contractors' replies will arrive too.
 */

import { useState } from "react";
import Link from "next/link";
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
import { db } from "@/lib/firebase/client";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { composePhone, SAUDI, validateName, validatePhone } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, CITIES, type Country } from "@/lib/generated/geo";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { MAX_REQUEST_IMAGES } from "@/lib/models/askedService";

/** The rules cap `services` at five, and the picker enforces the same number so
 *  a customer is told before the write fails rather than after. */
const MAX_TRADES = 5;

/** `CITIES[0]` is the "الكل" filter sentinel, not a place anyone lives. */
const PLACES = CITIES.filter((c) => c !== "الكل");

const PREFERRED_COUNTRIES: Country[] = PREFERRED_ISO.map((iso) =>
  COUNTRIES.find((c) => c.iso === iso),
).filter((c): c is Country => Boolean(c));

type Step = "trade" | "city" | "details" | "phone" | "code" | "name" | "done";

/** The screens that carry a progress dot. `code` shares the phone step's dot —
 *  it is the same question, still being answered — and `done` is past the end. */
const DOTS: Step[] = ["trade", "city", "details", "phone"];

/**
 * The document id, and the sort key for every listing of requests.
 *
 * It has to match what `DateTime.now().toString()` writes in Dart —
 * `2026-09-02 18:55:12.123456`, a space rather than the ISO `T`, and six
 * fractional digits. Anything else sorts into the wrong place in a collection
 * ordered lexicographically by this string.
 *
 * Fixed to Riyadh rather than the browser's own zone, which is the one place
 * this deliberately improves on the port. Dart writes device-local time, and a
 * phone in Saudi Arabia *is* Riyadh; a browser is not, and a visitor in London
 * writing their local clock would file a request that sorts three hours into
 * the past and appears stale on a board it just joined.
 */
function riyadhStamp(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const at = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const micros = String(now.getMilliseconds()).padStart(3, "0") + "000";
  return (
    `${at("year")}-${at("month")}-${at("day")} ` +
    `${at("hour")}:${at("minute")}:${at("second")}.${micros}`
  );
}

/** Collapses whitespace so a retyped duplicate compares equal to the original.
 *  Narrower than the app's `normalizeArabic` fold, which is not ported: this
 *  catches the case that actually happens — the same request posted twice. */
const collapse = (s: string): string => s.trim().replace(/\s+/g, " ");

export function QuoteRequestForm({
  initialService,
  initialCity,
  budgetMin = 0,
  budgetMax = 0,
}: {
  initialService?: string;
  initialCity?: string;
  /** Carried from the cost estimator, which is the only place a budget on this
   *  page comes from. Zero means unstated, and stays unstated. */
  budgetMin?: number;
  budgetMax?: number;
}) {
  const [step, setStep] = useState<Step>("trade");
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

  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once the account is known, so publishing does not read it twice. */
  const [accountExists, setAccountExists] = useState(false);

  const phone = composePhone(country, subscriber);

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

  const goPhone = () => {
    setError(null);
    setStep("phone");
  };

  const sendCode = async () => {
    const invalid = validatePhone(subscriber);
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

    setBusy(true);
    setError(null);
    try {
      await publish(name.trim(), accountExists);
    } catch {
      setError("تعذر نشر الطلب، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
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

    // The app refuses a duplicate for a reason worth repeating: two live
    // projects collect two split sets of offers, and every contractor who bids
    // on both has wasted an evening. Ten is enough to catch "I posted this last
    // week and forgot" without paging a whole history.
    const typed = collapse(details);
    if (typed) {
      const recent = await getDocs(
        query(requests, orderBy("date", "desc"), fbLimit(10)),
      );
      const duplicate = recent.docs.some((d) => {
        const data = d.data();
        const open = data.status
          ? data.status === "open"
          : data.isOpen !== false;
        return open && collapse(String(data.serviceDetails ?? "")) === typed;
      });
      if (duplicate) {
        setError("لديك طلب مفتوح بنفس التفاصيل");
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

    const stamp = riyadhStamp();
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
      images: [] as string[],
      inspirationImages: [] as string[],
      isUrgent,
      locationUrl: "",
    });

    setStep("done");
  }

  /* ------------------------------------------------------------------- view */

  if (step === "done") {
    return (
      <div className="card rise-in p-6 text-center">
        <div
          aria-hidden="true"
          className="mx-auto grid size-14 place-items-center rounded-full bg-tint text-3xl text-accent"
        >
          ✓
        </div>
        <h2 className="mt-4 text-lg font-bold">تم نشر طلبك</h2>
        <p className="mx-auto mt-2 max-w-sm leading-relaxed text-ink-muted">
          وصل طلبك إلى مقاولين في {city} يعملون في {services[0]}. ستصلك عروضهم
          على رقمك، وعادةً خلال يوم إلى يومين.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/requests"
            className="rounded-card bg-accent px-6 py-2.5 font-semibold text-white"
          >
            تصفح الطلبات
          </Link>
          <Link
            href="/contractors"
            className="rounded-card border border-accent px-6 py-2.5 font-semibold text-accent"
          >
            تصفح المقاولين
          </Link>
        </div>
      </div>
    );
  }

  const dotIndex = DOTS.indexOf(step === "code" || step === "name" ? "phone" : step);

  return (
    <div>
      <ol
        className="mb-6 flex justify-center gap-2"
        aria-label={`خطوة ${dotIndex + 1} من ${DOTS.length}`}
      >
        {DOTS.map((s, i) => (
          <li
            key={s}
            aria-current={i === dotIndex ? "step" : undefined}
            className={`h-1.5 w-10 rounded-pill transition-colors duration-medium ${
              i <= dotIndex ? "bg-accent" : "bg-line"
            }`}
          />
        ))}
      </ol>

      <div className="card p-5">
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
                        className={`rounded-pill px-3.5 py-2 text-sm transition-colors duration-fast ${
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
                    className={`rounded-pill px-3.5 py-2 text-sm transition-colors duration-fast ${
                      city === place
                        ? "bg-accent text-white"
                        : "bg-tint text-accent hover:opacity-90"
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
              className="w-full resize-y rounded-card border border-line bg-surface p-3 leading-relaxed outline-none transition-colors duration-fast focus:border-accent"
            />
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
              label="التالي"
            />
          </Screen>
        )}

        {step === "phone" && (
          <Screen
            title="رقم جوالك"
            hint="نرسل لك كود تأكيد على واتساب. لن يظهر رقمك في صفحة الطلب."
          >
            <div className="flex gap-2">
              <select
                value={country.iso}
                onChange={(e) =>
                  setCountry(
                    PREFERRED_COUNTRIES.find((c) => c.iso === e.target.value) ??
                      SAUDI,
                  )
                }
                aria-label="الدولة"
                className="rounded-card border border-line bg-surface px-2 py-3 outline-none focus:border-accent"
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
                  setSubscriber(e.target.value);
                }}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="5XXXXXXXX"
                dir="ltr"
                className="min-w-0 flex-1 rounded-card border border-line bg-surface p-3 text-start outline-none transition-colors duration-fast focus:border-accent"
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
                setCode(e.target.value);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="••••"
              dir="ltr"
              className="w-full rounded-card border border-line bg-surface p-3 text-center text-lg tracking-[0.4em] outline-none transition-colors duration-fast focus:border-accent"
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
              className="w-full rounded-card border border-line bg-surface p-3 outline-none transition-colors duration-fast focus:border-accent"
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
        className="flex-1 rounded-card bg-accent px-6 py-3 font-semibold text-white transition-opacity duration-fast hover:opacity-95 disabled:opacity-60"
      >
        {busy ? "…" : label}
      </button>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="rounded-card px-4 py-3 text-ink-muted transition-colors duration-fast hover:text-ink disabled:opacity-50"
        >
          رجوع
        </button>
      )}
    </div>
  );
}
