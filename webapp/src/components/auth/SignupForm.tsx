// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { composePhone, validateCity, validateName, validatePhone, SAUDI } from "@/lib/phone";
import { PLACES } from "@/lib/cities";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { TRADES } from "@/lib/generated/services";
import { riyadhStamp } from "@/lib/models/askedService";
import { welcome } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import { BusyLabel } from "@/components/Busy";
import { keepDigits } from "@/lib/digits";

type Kind = "customer" | "contractor";

/** The OTP screen's wording. Anything unlisted falls through to the generic
 *  message — never to "wrong code", which would burn the attempt cap. */
const OTP_COPY: Record<string, string> = {
  wrong_code: "الكود الذي أدخلته خاطئ",
  expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
  too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
  no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
};

const OTP_FALLBACK = "تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل";

const preferred = PREFERRED_ISO.map((iso) => COUNTRIES.find((c) => c.iso === iso)).filter(
  (c): c is Country => Boolean(c),
);
const rest = COUNTRIES.filter((c) => !PREFERRED_ISO.includes(c.iso));

/**
 * Creating an account.
 *
 * The order matters and is the app's: collect the form, check the number is not
 * already registered, send the code, verify it, sign in, *then* write the
 * document. The account is only created once the number is proven, so a
 * half-finished signup leaves nothing behind.
 *
 * The document written is exactly `UserModel.toJson()` at signup, and what it
 * **omits** is as load-bearing as what it includes: `verificationStatus`,
 * `verifiedAt`, `verificationNote`, `commulativeRating`, `ratingCount`,
 * `ratingScore`, `criteriaAvg`, `assessments` and `comments` are all absent.
 * Sending even `commulativeRating: null` makes the rules' `serverOwnedOnCreate`
 * deny the create outright.
 */
export function SignupForm() {
  const router = useRouter();

  const [kind, setKind] = useState<Kind>("customer");
  const [isCompany, setIsCompany] = useState(false);
  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [serial, setSerial] = useState("");
  const [services, setServices] = useState<string[]>([]);
  const [terms, setTerms] = useState(false);

  const [stage, setStage] = useState<"form" | "code">("form");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const phone = composePhone(country, subscriber);
  const contractor = kind === "contractor";

  function validate(): string | null {
    const nameError = validateName(name, contractor && isCompany);
    if (nameError) return nameError;
    const cityError = validateCity(city, PLACES);
    if (cityError) return cityError;
    const phoneError = validatePhone(subscriber, country);
    if (phoneError) return phoneError;
    // Reported on its own, before the generic message — a contractor with no
    // trades cannot be found by anybody, so it is worth naming.
    if (contractor && services.length === 0) return "برجاء اختيار تخصص واحد على الأقل";
    if (contractor && isCompany && !serial.trim()) return "برجاء إدخال رقم السجل التجاري";
    if (!terms) return "برجاء الموافقة على الشروط والأحكام";
    return null;
  }

  async function start() {
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // NOT checked here, deliberately. The existence check used to run before
      // the code was sent, which made this form a public oracle: type any
      // number, signed out, and learn whether that person has an account —
      // including customers, who appear in no directory. It runs after the
      // code is verified instead (`finish`), where only the number's owner
      // can ask. The cost is one WhatsApp code sent to somebody who already
      // has an account; `requestOtp` meters that per number and per address.
      const result = await requestOtp(phone);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setStage("code");
      setNotice("جاري إرسال كود التحقق على رقم الهاتف، برجاء إدخاله بالأسفل فور وصوله");
    } catch {
      setError("تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!code.trim()) {
      setError("برجاء إدخال الكود");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtp(phone, code);
      if (!result.success) {
        setError(OTP_COPY[result.errorCode ?? ""] ?? OTP_FALLBACK);
        return;
      }
      // The session has to exist before the write: `allow create: if
      // isOwner(phone)` means an unauthenticated create is refused.
      if (!(await signIn(result.token, phone))) {
        setError("تعذر إنشاء الجلسة، برجاء المحاولة مرة أخرى");
        return;
      }

      // The number is proven: now it is the owner asking, and the answer is
      // theirs to have. An existing account is signed in, not overwritten.
      const existing = await getDoc(doc(db, "users", phone));
      if (existing.exists()) {
        router.replace("/me/profile");
        return;
      }

      await setDoc(doc(db, "users", phone), {
        name: name.trim(),
        location: city.trim(),
        // `date` is the directory's sort key — `orderBy("date","desc")` in
        // every listing, and the pagination cursor — so the format is not
        // cosmetic. `riyadhStamp` is what the app writes and what
        // `QuoteRequestForm` writes when it creates a user; the UTC ISO string
        // that used to be here sorted a web signup three hours down a
        // newest-first list it should have been heading.
        date: riyadhStamp(),
        serial: contractor && isCompany ? serial.trim() : "",
        services: contractor ? services : [],
        phone,
        stars: "",
        wasCustomer: !contractor,
        jobsDone: [],
        imageUrl: "",
        hourlyRate: "",
        goods: [],
        aboutMe: "",
        projects: [],
        isAvailable: true,
        quoteResponses: 0,
        quoteResponseMinutes: 0,
      });

      // The one event a user receives about their own action, and it earns
      // that: it is what proves notifications work at all. Written to their own
      // inbox — `firestore.rules` admits it under `isOwner` — so it is waiting
      // in the bell whether they carry on here or open the app next, and it
      // reaches their phone the moment they grant permission there.
      void notify(phone, welcome({ name: name.trim(), isCustomer: !contractor }));

      router.replace("/me/profile");
    } catch {
      setError("تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "code") {
    return (
      /* The code step submits too: autoComplete="one-time-code" means iOS fills
       * this in and the user presses Go, which without a form did nothing. */
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          void finish();
        }}
        className="flex flex-col gap-4"
      >
        <p className="text-sm text-ink-muted">
          أرسلنا كود تحقق إلى <span dir="ltr">{phone}</span>
        </p>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          value={code}
          onChange={(e) => setCode(keepDigits(e.target.value))}
          placeholder="------"
          aria-label="كود التحقق"
          className="w-full rounded-xl border border-line bg-surface px-3 py-3.5 text-center text-2xl font-bold tracking-[0.4em] tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        />
        {notice && <p className="text-sm text-accent">{notice}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="btn btn-primary disabled:opacity-60"
        >
          <BusyLabel busy={busy} busyText="جارٍ الإنشاء…">إنشاء الحساب</BusyLabel>
        </button>
        <button type="button" onClick={() => setStage("form")} className="text-sm text-accent">
          رجوع
        </button>
      </form>
    );
  }

  return (
    /* A real <form> so Enter and the mobile keyboard's Go key submit. Every
     * form on this site was a stack of type="button" controls until this was
     * fixed; ChatRoom was the only one that already used one. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        void start();
      }}
      className="flex flex-col gap-4"
    >
      <div>
        <span className="mb-2 block font-semibold">نوع الحساب</span>
        <div className="flex gap-2">
          {(["customer", "contractor"] as Kind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`flex-1 rounded-2xl border px-4 py-3.5 text-sm font-semibold transition-colors duration-fast ${
                kind === k ? "border-accent bg-tint text-accent" : "border-line text-ink-muted"
              }`}
            >
              {k === "customer" ? "صاحب مشروع" : "مقاول"}
            </button>
          ))}
        </div>
      </div>

      {contractor && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isCompany}
            onChange={(e) => setIsCompany(e.target.checked)}
            className="size-4"
          />
          <span>حساب منشأة (لديها سجل تجاري)</span>
        </label>
      )}

      <label className="block">
        <span className="mb-1.5 block font-medium">
          {contractor && isCompany ? "اسم المنشأة" : "الاسم"}
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        />
      </label>

      {contractor && isCompany && (
        <label className="block">
          <span className="mb-1.5 block font-medium">رقم السجل التجاري</span>
          <input
            value={serial}
            onChange={(e) => setSerial(keepDigits(e.target.value))}
            inputMode="numeric"
            dir="ltr"
            maxLength={40}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </label>
      )}

      <label className="block">
        <span className="mb-1.5 block font-medium">المدينة</span>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        >
          <option value="">اختر المدينة</option>
          {PLACES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className="mb-1.5 block font-medium">رقم الجوال</span>
        <div className="flex flex-row-reverse gap-2">
          <select
            aria-label="رمز الدولة"
            value={country.iso}
            onChange={(e) => setCountry(COUNTRIES.find((c) => c.iso === e.target.value) ?? SAUDI)}
            className="w-[7.5rem] min-w-0 shrink-0 rounded-xl border border-line bg-surface px-2 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent sm:w-[8rem]"
          >
            <optgroup label="الأكثر استخداماً">
              {preferred.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.flag} {c.nameAr} {c.dialCode}
                </option>
              ))}
            </optgroup>
            <optgroup label="كل الدول">
              {rest.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.flag} {c.nameAr} {c.dialCode}
                </option>
              ))}
            </optgroup>
          </select>
          <input
            inputMode="numeric"
            autoComplete="tel-national"
            dir="ltr"
            value={subscriber}
            onChange={(e) => setSubscriber(keepDigits(e.target.value))}
            placeholder="05XXXXXXXX"
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 py-3 text-lg tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </div>
        {subscriber && !validatePhone(subscriber, country) && (
          <p className="mt-2 text-sm text-ink-faint" dir="ltr">
            {phone}
          </p>
        )}
      </div>

      {contractor && (
        <div>
          <span className="mb-1.5 block font-medium">التخصصات</span>
          <p className="mb-2 text-sm text-ink-faint">
            بدون تخصصات لن تظهر في نتائج العملاء.
          </p>
          <div className="flex flex-wrap gap-2">
            {TRADES.map((t) => {
              const on = services.includes(t.label);
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={() =>
                    setServices((s) =>
                      s.includes(t.label) ? s.filter((x) => x !== t.label) : [...s, t.label],
                    )
                  }
                  aria-pressed={on}
                  className={`rounded-pill px-3 py-1.5 text-sm transition-colors duration-fast ${
                    on ? "bg-accent text-white" : "bg-tint text-accent"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          className="mt-1 size-4"
        />
        <span className="text-sm">
          أوافق على{" "}
          <Link href="/terms" className="text-accent">
            الشروط والأحكام
          </Link>{" "}
          و
          <Link href="/privacy" className="text-accent">
            سياسة الخصوصية
          </Link>
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary disabled:opacity-60"
      >
        <BusyLabel busy={busy} busyText="جارٍ الإنشاء…">إنشاء حساب</BusyLabel>
      </button>
    </form>
  );
}
