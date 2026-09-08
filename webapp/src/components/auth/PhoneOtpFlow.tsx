// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { composePhone, validatePhone, SAUDI } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { BusyLabel } from "@/components/Busy";
import { keepDigits } from "@/lib/digits";

/**
 * The two-step WhatsApp OTP: send a code, then exchange it for a session.
 *
 * Shared by every entry point that needs identity, so the copy and the failure
 * handling stay in one place. The Arabic below is the OTP *screen's* wording
 * from `otp_page.dart:288-326`, which is deliberately different from
 * `OtpApiResult.message` — the screen says more than the toast does.
 */

/**
 * The OTP *screen's* wording (`otp_page.dart:288-326`), which is deliberately
 * longer than the toast copy in `OtpApiResult.message` for the same codes.
 *
 * Anything not listed falls through to the generic message — never to
 * "wrong code", which would burn the attempt cap on a correct code, and never
 * to a network error, which points at the one thing demonstrably working.
 */
const OTP_SCREEN_COPY: Record<string, string> = {
  wrong_code: "الكود الذي أدخلته خاطئ",
  expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
  too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
  no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
  network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى",
};

const OTP_SCREEN_FALLBACK = "تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل";

const preferred = PREFERRED_ISO.map((iso) => COUNTRIES.find((c) => c.iso === iso)).filter(
  (c): c is Country => Boolean(c),
);
const rest = COUNTRIES.filter((c) => !PREFERRED_ISO.includes(c.iso));

export function PhoneOtpFlow({
  onSignedIn,
  submitLabel = "تسجيل الدخول",
}: {
  onSignedIn: (phone: string) => void;
  submitLabel?: string;
}) {
  const [country, setCountry] = useState<Country>(SAUDI);
  const [subscriber, setSubscriber] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const reduced = useReducedMotion();

  const phone = composePhone(country, subscriber);

  async function send() {
    const invalid = validatePhone(subscriber, country);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestOtp(phone);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setStage("code");
      setNotice("جاري إرسال كود التحقق على رقم الهاتف، برجاء إدخاله بالأسفل فور وصوله");
    } catch {
      // `endpoint()` throws when NEXT_PUBLIC_REQUEST_OTP_URL is unset. Without
      // this catch that became an unhandled rejection: the spinner stopped, no
      // message appeared, and the sign-in button was simply dead — the worst
      // possible presentation of a deployment fault, because it looks like a
      // bug in the user's own phone number. `QuoteRequestForm.sendCode` has had
      // this catch all along; the two paths must not disagree about a failure
      // they share.
      setError("تعذر إرسال الكود، برجاء المحاولة لاحقاً");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!code.trim()) {
      setError("برجاء إدخال الكود");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtp(phone, code);
      if (!result.success) {
        // An unrecognised server error maps to the generic message, never to
        // "wrong code" — telling someone their correct code is wrong burns the
        // attempt cap — and never to a network error, which points at the one
        // thing demonstrably working.
        setError(OTP_SCREEN_COPY[result.errorCode ?? ""] ?? OTP_SCREEN_FALLBACK);
        return;
      }
      // A verification with no credential is not a login: the server reports
      // success even when the token mint failed.
      if (!(await signIn(result.token, phone))) {
        setError("تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى");
        return;
      }
      onSignedIn(phone);
    } catch {
      // Same reasoning as `send`: a missing NEXT_PUBLIC_VERIFY_OTP_URL must
      // surface as a message rather than as a button that does nothing.
      setError(OTP_SCREEN_FALLBACK);
    } finally {
      setBusy(false);
    }
  }

  return (
    /* A real <form>, not a stack of type="button" controls.
     *
     * Enter has to submit this. It is two fields and the gate to every account
     * screen, and the code input sets autoComplete="one-time-code" — so iOS
     * fills the code in for the user, who then presses Go and, without a form,
     * watches nothing happen. The submit handler dispatches on the stage, which
     * is what keeps a single form across both steps. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        void (stage === "phone" ? send() : verify());
      }}
      className="flex flex-col gap-4"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stage}
          initial={reduced ? false : { opacity: 0, x: stage === "code" ? 24 : -24 }}
          animate={reduced ? undefined : { opacity: 1, x: 0 }}
          exit={reduced ? undefined : { opacity: 0, x: stage === "code" ? -24 : 24 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
        >
          {stage === "phone" ? (
            <div>
              <label htmlFor="phone" className="block font-semibold">
                رقم الجوال
              </label>
              <div className="mt-2 flex flex-row-reverse gap-2">
                <select
                  aria-label="رمز الدولة"
                  value={country.iso}
                  onChange={(e) =>
                    setCountry(COUNTRIES.find((c) => c.iso === e.target.value) ?? SAUDI)
                  }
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
                  id="phone"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  dir="ltr"
                  value={subscriber}
                  onChange={(e) => setSubscriber(keepDigits(e.target.value))}
                  placeholder="05XXXXXXXX"
                  className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 py-3 text-lg tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                />
              </div>
              {/* Shown because the trunk zero is stripped and a dial code is
                  unwrapped — a user who typed 0555… should see the number the
                  code will actually reach before they ask for it. */}
              {subscriber && !validatePhone(subscriber, country) && (
                <p className="mt-2 text-sm text-ink-faint" dir="ltr">
                  {phone}
                </p>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="code" className="block font-semibold">
                كود التحقق
              </label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(keepDigits(e.target.value))}
                placeholder="------"
                className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-3.5 text-center text-2xl font-bold tracking-[0.4em] tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
              <button
                type="button"
                onClick={() => {
                  setStage("phone");
                  setCode("");
                  setError(null);
                  setNotice(null);
                }}
                className="mt-3 text-sm text-accent"
              >
                تغيير الرقم
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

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
        <BusyLabel busy={busy}>{stage === "phone" ? "إرسال الكود" : submitLabel}</BusyLabel>
      </button>

      {stage === "code" && (
        <button
          type="button"
          onClick={() => void send()}
          disabled={busy}
          className="text-sm text-accent disabled:opacity-60"
        >
          إعادة إرسال الكود
        </button>
      )}
    </form>
  );
}
