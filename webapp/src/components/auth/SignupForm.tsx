// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { composePhone, validateAccountName, validateCity, validatePhone, SAUDI } from "@/lib/phone";
import { PLACES } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { COUNTRIES, PREFERRED_ISO, type Country } from "@/lib/generated/geo";
import { PROFILE_NAME_MAX, PROFILE_TRADES_MAX } from "@/lib/models/profileRules";
import { TRADES } from "@/lib/generated/services";
import { BusyLabel } from "@/components/Busy";
import { keepDigits } from "@/lib/digits";
import { GENERIC_MESSAGE } from "@/lib/api/messages";
import { loadSignupEngine } from "./signupChoice";
import type { Channel } from "./signInEngine";
import { OtpChannelPicker, SmsAnchor } from "./OtpChannelPicker";
import { sendingNotice, sentToLine } from "./otpChannel";
import { ACCOUNT_SHEET_LINE, SIGNUP_GUIDE, SIGNUP_ROLES, SIGNUP_SUBTITLES, type AccountRole } from "@/lib/signupRoles";

type Kind = AccountRole;

const preferred = PREFERRED_ISO.map((iso) => COUNTRIES.find((c) => c.iso === iso)).filter(
  (c): c is Country => Boolean(c),
);
const rest = COUNTRIES.filter((c) => !PREFERRED_ISO.includes(c.iso));

/**
 * Creating an account.
 *
 * The order matters and is the app's: collect the form, send the code, verify
 * it, sign in, and only then create the account. The account is only created
 * once the number is proven, so a half-finished signup leaves nothing behind;
 * and a number that already has one is signed in to it, never overwritten.
 *
 * The form owns the fields, their checks and the screens. What a step sends,
 * and what a refusal says, is the engine's, fixed at build (`./signupChoice`):
 * Firebase's writes the `users` document (`./firebaseSignupEngine`), the new
 * backend's makes the account over A1-A3 and then sets its city and trades
 * (`./apiSignupEngine`). It is fetched when the form opens rather than with the
 * page, so neither the page's chunks nor a prefetch of them carry an engine.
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

  const [stage, setStage] = useState<"form" | "code" | "signed-in">("form");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [signedInNotice, setSignedInNotice] = useState<string | null>(null);
  // FIREBASE-SMS (owner, 7 Nov: "app sender for the whatsapp and firebase for sms"): WhatsApp, preselected, or a text
  // message, as /login and the app's welcome screen offer them; drawn only when this build's signup can text.
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [smsOffered, setSmsOffered] = useState(false);

  const phone = composePhone(country, subscriber);
  const contractor = kind === "contractor";

  // Whether the form is still on the page: the signup's answer can come after the person has left it, by the
  // header or the browser's back, while A2 or A3 waited for the refresh's lock. The account it made stands, and
  // its cookies land whatever the page does, but the form no longer moves the tab (the W-1 round-5 review's Z2).
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  // Fetched on opening, so by the first tap the engine has usually arrived; a tap before it waits for it. A
  // failure here is left to the step that asks again, which says so.
  useEffect(() => {
    loadSignupEngine().then((e) => { if (open.current) setSmsOffered(e.sms === true); }, () => {});
  }, []);

  function validate(): string | null {
    const nameError = validateAccountName(name, contractor && isCompany);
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
      // Whether the number has an account is NOT asked here: before the code it
      // would make this form a public oracle over every number. Each engine asks
      // it after the code, where only the number's owner can (`finish`).
      const engine = await loadSignupEngine();
      engine.prepare?.();
      const sent = await engine.send(phone, channel);
      if (!sent.ok) {
        setError(sent.message);
        return;
      }
      setStage("code");
      setNotice(sendingNotice(channel));
    } catch {
      // An engine answers its own failures; this is for one it did not expect,
      // so the button is never left dead.
      setError(GENERIC_MESSAGE);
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
      const engine = await loadSignupEngine();
      const done = await engine.finish(phone, code, { kind, isCompany, name, city, serial, services }, channel);
      if (!done.ok) {
        setError(done.message);
        return;
      }
      // Signed in. A sentence to read first (the new backend's, for a number that
      // already had an account) waits for the person; otherwise straight on.
      if (done.notice) {
        setSignedInNotice(done.notice);
        setStage("signed-in");
        return;
      }
      if (open.current) router.replace("/me/profile");
    } catch {
      setError(GENERIC_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  if (stage === "signed-in") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm text-accent">
          {signedInNotice}
        </p>
        <button type="button" onClick={() => router.replace("/me/profile")} className="btn btn-primary">
          متابعة
        </button>
      </div>
    );
  }

  if (stage === "code") {
    return (
      <>
        {/* The code step submits too: autoComplete="one-time-code" means iOS fills
          * this in and the user presses Go, which without a form did nothing. */}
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
            {sentToLine(channel)} <span dir="ltr">{phone}</span>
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
          {/* The button the code's refusals name («اضغط «إعادة إرسال الرمز»»), as on /login and the app's OTP page:
              a new code for the same form, without going back to it. */}
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy}
            className="text-sm text-accent disabled:opacity-60"
          >
            إعادة إرسال الرمز
          </button>
          {/* Not while a step is under way: its answer would still make the account with the form as it was sent,
              whatever the person had gone back to correct (Z2). */}
          <button type="button" onClick={() => setStage("form")} disabled={busy} className="text-sm text-accent disabled:opacity-60">
            رجوع
          </button>
        </form>
        {/* Firebase's invisible reCAPTCHA renders here when a text message is asked for (smsEngine), in the same place
            as on the form's own screen, so the resend above finds it. */}
        {smsOffered && <SmsAnchor />}
      </>
    );
  }

  return (
    <>
      {/* A real <form> so Enter and the mobile keyboard's Go key submit. Every
        * form on this site was a stack of type="button" controls until this was
        * fixed; ChatRoom was the only one that already used one. */}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          void start();
        }}
        className="flex flex-col gap-4"
      >
        {/* ACCOUNT-SHEET (owner, 6 Nov, on the app: "make it simple the bottom sheet that tells the user what account to
            pick"): the app's sheet, where «إنشاء حساب» offers the choice — its line, one tile per account with its one
            line, and what both can do; then the chosen form's subtitle, as the app's two forms head themselves. Who each
            account is for, and the comparison, are the sign-up wall's (AccountChoiceCards). */}
        <fieldset>
          <legend className="mb-2 block font-semibold">{ACCOUNT_SHEET_LINE}</legend>
          <div className="flex flex-col gap-2 sm:flex-row">
            {SIGNUP_ROLES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setKind(r.value)}
                aria-pressed={kind === r.value}
                className={`flex-1 rounded-2xl border px-4 py-3 text-start transition-colors duration-fast ${
                  kind === r.value ? "border-accent bg-tint" : "border-line"
                }`}
              >
                <span className={`block text-sm font-bold ${kind === r.value ? "text-accent" : ""}`}>{r.title}</span>
                <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{r.short}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-xs text-ink-muted">{SIGNUP_GUIDE[SIGNUP_GUIDE.length - 1]}</p>
          <p className="mt-3 text-sm font-semibold">{SIGNUP_SUBTITLES[kind]}</p>
        </fieldset>

        {contractor && (
          <label className="flex items-center gap-2 max-sm:min-h-11">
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
            // The app's sign-up pages' `maxLength: 60` (constructor_login_page.dart, customer_login_page.dart).
            maxLength={PROFILE_NAME_MAX}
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
              maxLength={20}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>
        )}

        {/* المنطقة ← المدينة, replacing one flat select of 139 places. No حي
            rung: an account stores a city and nothing finer, and every city
            filter in the product compares this value by equality. */}
        <div>
          <span className="mb-1.5 block font-medium">المدينة</span>
          <PlaceCascade
            mode="form"
            districts={false}
            value={{ city: city, district: "" }}
            onChange={(next) => setCity(next.city)}
          />
        </div>

        <div>
          <span className="mb-1.5 block font-medium">رقم الجوال</span>
          <div className="flex flex-row-reverse gap-2">
            <select
              aria-label="رمز الدولة"
              value={country.iso}
              onChange={(e) => setCountry(COUNTRIES.find((c) => c.iso === e.target.value) ?? SAUDI)}
              className="w-[9.75rem] min-w-0 shrink-0 rounded-xl border border-line bg-surface px-2 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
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
          {smsOffered && <OtpChannelPicker channel={channel} onChange={setChannel} disabled={busy} />}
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
                    onClick={() => {
                      // The app's TradePicker at `maxSelection: 10` (constructor_login_page.dart): an eleventh is
                      // refused as it is picked. Without it a choice past what the account's trades take (B3) was
                      // dropped whole after the account existed, with nothing said.
                      if (!on && services.length >= PROFILE_TRADES_MAX) {
                        setError(`يمكنك اختيار ${PROFILE_TRADES_MAX} تخصصات على الأكثر`);
                        return;
                      }
                      setError(null);
                      setServices((s) =>
                        s.includes(t.label) ? s.filter((x) => x !== t.label) : [...s, t.label],
                      );
                    }}
                    aria-pressed={on}
                    className={`relative rounded-pill px-3 py-1.5 text-sm max-sm:min-w-11 max-sm:py-[9px] before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-[''] transition-colors duration-fast ${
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

        {/* 44px tall on a phone as a floor, not a band: a band over the row would lie over the terms' links and take their
            press. */}
        <label className="flex items-start gap-2 max-sm:min-h-11">
          <input
            type="checkbox"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
            className="mt-1 size-4"
          />
          {/* Each text in a new tab, as on the wall: leaving the page would take the form with it, its name, its
              city, its number and the tick (the T-1 review's L4). */}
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
      {smsOffered && <SmsAnchor />}
    </>
  );
}
