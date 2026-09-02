"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { composePhone, validatePhone, SAUDI } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { EASE, MEDIUM, seconds } from "@/lib/motion";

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
    const invalid = validatePhone(subscriber);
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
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
              <div className="mt-2 flex gap-2">
                <select
                  aria-label="رمز الدولة"
                  value={country.iso}
                  onChange={(e) =>
                    setCountry(COUNTRIES.find((c) => c.iso === e.target.value) ?? SAUDI)
                  }
                  className="rounded-card border border-line bg-surface px-2 py-2.5 text-sm outline-none focus:border-accent"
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
                  onChange={(e) => setSubscriber(e.target.value.replace(/\D/g, ""))}
                  placeholder="05XXXXXXXX"
                  className="min-w-0 flex-1 rounded-card border border-line px-3 py-2.5 text-lg tabular-nums outline-none focus:border-accent"
                />
              </div>
              {/* Shown because the trunk zero is stripped and a dial code is
                  unwrapped — a user who typed 0555… should see the number the
                  code will actually reach before they ask for it. */}
              {subscriber && !validatePhone(subscriber) && (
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
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="------"
                className="mt-2 w-full rounded-card border border-line px-3 py-2.5 text-center text-2xl tracking-[0.4em] tabular-nums outline-none focus:border-accent"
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
        type="button"
        onClick={stage === "phone" ? send : verify}
        disabled={busy}
        className="rounded-card bg-accent px-4 py-3 font-semibold text-white transition-opacity duration-fast hover:opacity-90 disabled:opacity-60"
      >
        {busy ? "..." : stage === "phone" ? "إرسال الكود" : submitLabel}
      </button>

      {stage === "code" && (
        <button
          type="button"
          onClick={send}
          disabled={busy}
          className="text-sm text-accent disabled:opacity-60"
        >
          إعادة إرسال الكود
        </button>
      )}
    </div>
  );
}
