// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { composePhone, validatePhone, SAUDI } from "@/lib/phone";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { BusyLabel } from "@/components/Busy";
import { keepDigits } from "@/lib/digits";
import { GENERIC_MESSAGE } from "@/lib/api/messages";
import type { AccountRole } from "@/lib/signupRoles";
import { loadSignInEngine } from "./engine";
import { wallRefusal } from "./wallChecks";
import { AccountChoiceCards } from "./AccountChoiceCards";
import type { Channel } from "./signInEngine";

/**
 * The two-step WhatsApp OTP: send a code, then exchange it for a session.
 *
 * Shared by every entry point that needs identity, so the screens stay in one
 * place. The requests and the sentence for each refusal are the engine's
 * (`./engine`): Firebase's, or the new backend's, whichever this build runs,
 * fetched when the form opens rather than with the page, so neither the page's
 * chunks nor a prefetch of them carry an engine.
 *
 * On the new backend a third step can follow the code, the wall: the code was
 * right and the number has no account, which A2 is the first to say (asking
 * before the code would be an oracle over every number in the Kingdom). A name,
 * a role and «الموافقة على الشروط» make the account (A3), as on the app's wall
 * (`signup_wall_page.dart`, whose wording this is): the terms and the privacy
 * policy, whose acceptance A3 records (owner, 22 October 2026).
 */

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
  const [stage, setStage] = useState<"phone" | "code" | "wall">("phone");
  const [ticket, setTicket] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AccountRole>("customer");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  // FIREBASE-SMS (owner, 7 Nov): WhatsApp, preselected, or a text message, as the app's OtpChannelPicker offers them;
  // drawn only when this build's sign-in can text (the new backend's).
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [smsOffered, setSmsOffered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const reduced = useReducedMotion();
  // Whether the form is still on the page. A step's answer can come after the person has left it, by the header
  // or the browser's back, while the step waited for the refresh's lock (up to fifteen seconds, then its own):
  // the sign-in it proved stands, since its cookies land whatever the page does, but the form no longer moves the
  // tab (the W-1 round-5 review's Z2).
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const phone = composePhone(country, subscriber);

  // Fetched on opening, so by the first tap the engine has usually arrived; a tap before it waits for it. A
  // failure here is left to the step that asks again, which says so.
  useEffect(() => {
    loadSignInEngine().then((e) => { if (open.current) setSmsOffered(e.sms === true); }, () => {});
  }, []);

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
      const engine = await loadSignInEngine();
      const result = await engine.send(phone, channel);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setStage("code");
      setNotice("جاري إرسال كود التحقق على رقم الهاتف، برجاء إدخاله بالأسفل فور وصوله");
    } catch {
      // An engine answers every failure it knows as a step with its sentence; this is for one it does not,
      // so the button is never left dead with no message (the reason the form's old catches existed).
      setError(GENERIC_MESSAGE);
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
      const engine = await loadSignInEngine();
      const result = await engine.verify(phone, code, channel);
      if (result.ok === false) {
        setError(result.message);
        return;
      }
      if (result.ok === "wall") {
        setTicket(result.ticket);
        setNotice(null);
        setStage("wall");
        return;
      }
      if (open.current) onSignedIn(phone);
    } catch {
      setError(GENERIC_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  async function createAccount() {
    const refused = wallRefusal(name, terms);
    if (refused) {
      setError(refused);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const engine = await loadSignInEngine();
      if (!engine.register) {
        // Only the new backend asks for the wall, and it can answer it; this is a build that cannot.
        setError(GENERIC_MESSAGE);
        return;
      }
      const result = await engine.register(ticket, name, role);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (open.current) onSignedIn(phone);
    } catch {
      setError(GENERIC_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  // Offered only while no step is under way («تغيير الرقم» is disabled while busy): a step's answer would still
  // sign the person in, or make the account, whatever the form had gone back to (Z2).
  function startOver() {
    setStage("phone");
    setCode("");
    setTicket("");
    setTerms(false);
    setError(null);
    setNotice(null);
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
        void (stage === "phone" ? send() : stage === "code" ? verify() : createAccount());
      }}
      className="flex flex-col gap-4"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stage}
          initial={reduced ? false : { opacity: 0, x: stage !== "phone" ? 24 : -24 }}
          animate={reduced ? undefined : { opacity: 1, x: 0 }}
          exit={reduced ? undefined : { opacity: 0, x: stage !== "phone" ? -24 : 24 }}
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
              {smsOffered && (
                /* The app's OtpChannelPicker, word for word: WhatsApp is the tile and is preselected; SMS is the one
                   line under it, real text and never behind a disclosure (Apple's 4.2.3(i), 4 September 2026).
                   Choosing either flips both, so which one is armed is never in doubt. */
                <div className="mt-4" role="radiogroup" aria-label="طريقة استلام كود التحقق">
                  <p className="text-sm font-semibold text-ink-muted">طريقة استلام كود التحقق</p>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={channel === "whatsapp"}
                    disabled={busy}
                    onClick={() => setChannel("whatsapp")}
                    className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3.5 py-3 transition-colors duration-fast ${
                      channel === "whatsapp" ? "border-accent bg-accent/10 font-bold text-accent" : "border-line text-ink-muted"
                    }`}
                  >
                    <span>واتساب</span>
                    <span aria-hidden>{channel === "whatsapp" ? "✓" : "○"}</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={channel === "sms"}
                    disabled={busy}
                    onClick={() => setChannel("sms")}
                    className={`mt-1.5 w-full py-2 text-center text-sm ${channel === "sms" ? "font-bold text-accent" : "text-ink-muted underline"}`}
                  >
                    أو عبر رسالة نصية
                  </button>
                </div>
              )}
            </div>
          ) : stage === "code" ? (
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
              <button type="button" onClick={startOver} disabled={busy} className="mt-3 text-sm text-accent disabled:opacity-60">
                تغيير الرقم
              </button>
            </div>
          ) : (
            <div>
              {/* The app's wall (`signup_wall_page.dart`), word for word: reached only when the code was
                  right and A2 said the number has no account. */}
              <h2 className="font-semibold">حساب جديد</h2>
              <p className="mt-1 text-sm text-ink-muted">
                لا يوجد حساب على <bdi dir="ltr">{phone}</bdi>، أنشئ حسابك الآن
              </p>
              <label htmlFor="signup-name" className="mt-4 block font-semibold">
                الاسم
              </label>
              <input
                id="signup-name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
              {/* SIGNUP-ROLES + SIGNUP-GUIDE (6 Nov): who each account is for, what it can and cannot do, and the
                  two side by side, where the wall offered two bare names. */}
              <AccountChoiceCards role={role} onChange={setRole} />
              {/* /join's sentence, and the app's row (AuthTermsRow). The texts open in a new tab: the code is
                  already spent here, and leaving the page would take the signup ticket with it. */}
              <label className="mt-4 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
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
              <button type="button" onClick={startOver} disabled={busy} className="mt-3 text-sm text-accent disabled:opacity-60">
                تغيير الرقم
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Firebase's invisible reCAPTCHA renders here when a text message is asked for (smsEngine). */}
      {smsOffered && <div id="sms-recaptcha" />}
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
        <BusyLabel busy={busy}>{stage === "phone" ? "إرسال الكود" : stage === "code" ? submitLabel : "إنشاء الحساب"}</BusyLabel>
      </button>

      {stage === "code" && (
        <button
          type="button"
          onClick={() => void send()}
          disabled={busy}
          className="text-sm text-accent disabled:opacity-60"
        >
          إعادة إرسال الرمز
        </button>
      )}
    </form>
  );
}
