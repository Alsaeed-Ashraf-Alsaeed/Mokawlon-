// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useSession } from "@/lib/auth/useSession";
import { keepDigits, toLatinDigits } from "@/lib/digits";
import { ENGINE_UNREACHED, loadComplaintEngine } from "@/components/complaints/complaintsChoice";
import { EvidenceUploader } from "@/components/complaints/EvidenceUploader";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_CATEGORY_HINT,
  COMPLAINT_CATEGORY_LABEL,
  COMPLAINT_LIMITS,
  MIN_COMPLAINT_DETAILS,
  type ComplaintCategory,
} from "@/lib/models/complaint";

/**
 * The complaint form, and the receipt it turns into.
 *
 * Three of REGA's refusal points meet here: the form itself, the registration
 * number, and the registration date. All three are one interaction — the user
 * fills this in, the server registers the complaint and allocates the number
 * inside the transaction that writes it, and what comes back replaces the form
 * with a receipt carrying the number, the date and the committed closing date.
 * Nothing is promised for later; the same three facts also arrive on their
 * phone, because an on-screen receipt is lost the moment the tab closes.
 *
 * **Signing in is not required, and must not become required.** Someone harmed
 * by a listing here may have no account and no reason to want one, and a
 * complaints channel behind a sign-up wall is a complaints channel with a
 * filter on it. A signed-in visitor gets their phone prefilled; nothing else
 * differs.
 *
 * Validation is duplicated from `backend/functions/complaints.js` deliberately. The
 * server's copy decides; this one exists so a refusal appears under the field
 * that caused it while the user still has it in front of them.
 */
export function ComplaintForm() {
  const { phone: sessionPhone } = useSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [category, setCategory] = useState<ComplaintCategory>("ad");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [againstPhone, setAgainstPhone] = useState("");
  const [reference, setReference] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    caseNumber: string;
    createdAt: string;
    dueAt: string;
  } | null>(null);

  /**
   * The phone, prefilled from the session but owned by the visitor.
   *
   * Derived rather than synced. Firebase restores the session asynchronously,
   * so an effect copying it into state would land *after* someone had begun
   * typing — either clobbering what they wrote or needing a guard that cannot
   * then tell "not typed yet" from "deliberately cleared". `null` means
   * untouched and shows the session's number; anything else is theirs,
   * including the empty string.
   */
  const [typedPhone, setTypedPhone] = useState<string | null>(null);
  const phone = typedPhone ?? sessionPhone ?? "";

  /** The client's copy of the server's rules. Returns Arabic, or null. */
  function localProblem(): string | null {
    if (name.trim().length < 2) return "برجاء إدخال الاسم كاملاً";
    if (keepDigits(phone).length < 8) return "رقم الجوال غير صحيح";
    if (email.trim() && !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email.trim()))
      return "البريد الإلكتروني غير صحيح";
    if (nationalId.trim() && !/^[12]\d{9}$/.test(nationalId.trim()))
      return "رقم الهوية غير صحيح — عشرة أرقام تبدأ بـ 1 أو 2";
    if (subject.trim().length < 5) return "برجاء كتابة موضوع الشكوى";
    if (details.trim().length < MIN_COMPLAINT_DETAILS)
      return `برجاء شرح الشكوى في ${MIN_COMPLAINT_DETAILS} حرفاً على الأقل حتى نتمكن من دراستها`;
    return null;
  }

  async function send() {
    const problem = localProblem();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await (await loadComplaintEngine()).submitComplaint({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        nationalId: nationalId.trim(),
        category,
        subject: subject.trim(),
        details: details.trim(),
        againstPhone: againstPhone.trim(),
        reference: reference.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      setReceipt({
        caseNumber: res.caseNumber,
        createdAt: res.createdAt,
        dueAt: res.dueAt,
      });
    } catch {
      setError(ENGINE_UNREACHED);
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------- the receipt
  //
  // The registration number and the registration date, on screen, the moment
  // the complaint is registered. This block is REGA's points 4 and 5.
  if (receipt) {
    return (
      <div className="panel p-8 sm:p-10">
        <span
          aria-hidden="true"
          className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>

        <h2 className="mt-5 text-h3 font-extrabold">تم قيد شكواك</h2>
        <p className="mt-2 leading-relaxed text-ink-muted">
          قُيدت شكواك في سجل الشكاوى. احتفظ برقم القيد التالي — به تتابع شكواك
          وترد على ما يُطلب منك وتتظلم من النتيجة إن لزم. انسخه أو احفظ صورة لهذه
          الشاشة، فلا نرسله في رسالة.
        </p>

        <dl className="mt-7 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-accent/25 bg-accent-soft p-5 sm:col-span-1">
            <dt className="text-sm font-semibold text-accent">رقم قيد الشكوى</dt>
            <dd
              dir="ltr"
              className="mt-1.5 text-h3 font-extrabold tabular-nums text-accent-strong"
            >
              {receipt.caseNumber}
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-ground p-5">
            <dt className="text-sm font-semibold text-ink-muted">تاريخ القيد</dt>
            <dd className="mt-1.5 font-extrabold tabular-nums">
              {receipt.createdAt.slice(0, 16)}
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-ground p-5">
            <dt className="text-sm font-semibold text-ink-muted">
              الموعد الملتزم به للإغلاق
            </dt>
            <dd className="mt-1.5 font-extrabold tabular-nums">
              {receipt.dueAt.slice(0, 10)}
            </dd>
          </div>
        </dl>

        {/* Evidence is attached after registration, not with the form: the file
            is stored under the case number, and that does not exist until the
            complaint is registered. It also means no complaint is ever lost
            because an upload failed. */}
        <div className="mt-8 border-t border-line/70 pt-7">
          <h3 className="font-bold">إرفاق مستندات (اختياري)</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            صورة الإعلان، عقد، إيصال، أو أي مستند يؤيد شكواك. لا يطّلع عليها
            أحد غير فريق الامتثال.
          </p>
          <div className="mt-4">
            <EvidenceUploader
              key={receipt.caseNumber}
              caseNumber={receipt.caseNumber}
              phone={phone.trim()}
              alreadyAttached={0}
            />
          </div>
        </div>

        <p className="mt-7 leading-relaxed text-ink-muted">
          سيتواصل معك فريق الامتثال على الرقم{" "}
          <span dir="ltr" className="font-semibold tabular-nums">
            {phone.trim()}
          </span>{" "}
          خلال يوم عمل واحد.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/complaints/track" className="btn btn-primary">
            متابعة الشكوى
          </Link>
          <button
            type="button"
            onClick={() => {
              // A fresh form, but the identity stays: someone filing a second
              // complaint is the same person, and retyping their own name and
              // number is friction with no purpose.
              setReceipt(null);
              setSubject("");
              setDetails("");
              setAgainstPhone("");
              setReference("");
            }}
            className="btn btn-quiet"
          >
            تقديم شكوى أخرى
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- the form
  return (
    /* A real <form>, so Enter and the mobile keyboard's Go key submit — the
     * house style set by VerificationForm and ChatRoom. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        void send();
      }}
      className="flex flex-col gap-6"
    >
      <section className="card p-6 sm:p-7">
        <h2 className="text-h3 font-bold">بيانات مقدم الشكوى</h2>
        <p className="mt-1.5 text-sm text-ink-faint">
          لا يلزم أن يكون لديك حساب في المنصة لتقديم شكوى.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block font-medium">
              الاسم <span className="text-red-600">*</span>
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={COMPLAINT_LIMITS.name}
              autoComplete="name"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium">
              رقم الجوال <span className="text-red-600">*</span>
            </span>
            <input
              value={phone}
              onChange={(e) => setTypedPhone(keepDigits(e.target.value))}
              inputMode="numeric"
              dir="ltr"
              maxLength={COMPLAINT_LIMITS.phone}
              autoComplete="tel"
              placeholder="05XXXXXXXX"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            <span className="mt-1 block text-xs text-ink-faint">
              نرد عليك على هذا الرقم، وبه تتابع شكواك لاحقاً.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium">
              البريد الإلكتروني <span className="text-ink-faint">(اختياري)</span>
            </span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              dir="ltr"
              maxLength={COMPLAINT_LIMITS.email}
              autoComplete="email"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium">
              رقم الهوية أو الإقامة{" "}
              <span className="text-ink-faint">(اختياري)</span>
            </span>
            <input
              value={nationalId}
              onChange={(e) => setNationalId(keepDigits(e.target.value))}
              inputMode="numeric"
              dir="ltr"
              maxLength={10}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            {/* Optional, and it stays optional. Demanding an ID from someone
                reporting a fraudulent listing turns a complaints channel into
                an identity check. */}
            <span className="mt-1 block text-xs text-ink-faint">
              يساعد على إحالة الشكوى للجهة المختصة عند الحاجة.
            </span>
          </label>
        </div>
      </section>

      <section className="card p-6 sm:p-7">
        <h2 className="text-h3 font-bold">موضوع الشكوى</h2>

        <fieldset className="mt-5">
          <legend className="mb-2 block font-medium">
            نوع الشكوى <span className="text-red-600">*</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {COMPLAINT_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={`rounded-card border px-4 py-3 text-start transition-colors duration-fast ${
                  category === c
                    ? "border-accent bg-tint text-accent"
                    : "border-line text-ink-muted hover:border-accent/40"
                }`}
              >
                <span className="block text-sm font-semibold">
                  {COMPLAINT_CATEGORY_LABEL[c]}
                </span>
                {/* The hint is what turns the picker into a decision. Without
                    it "أخرى" absorbs everything and the register cannot be
                    counted by category. */}
                <span className="mt-1 block text-xs leading-relaxed opacity-70">
                  {COMPLAINT_CATEGORY_HINT[c]}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <label className="mt-5 block">
          <span className="mb-1.5 block font-medium">
            الموضوع <span className="text-red-600">*</span>
          </span>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={COMPLAINT_LIMITS.subject}
            placeholder="جملة واحدة تلخص الشكوى"
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">
            تفاصيل الشكوى <span className="text-red-600">*</span>
          </span>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={COMPLAINT_LIMITS.details}
            rows={6}
            placeholder="اشرح ما حدث، ومتى حدث، وما الذي تطلبه. كلما كانت التفاصيل أوضح كانت المعالجة أسرع."
            className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-3 leading-relaxed outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
          />
          <span className="mt-1 flex justify-between text-xs text-ink-faint">
            <span>لا تكتب أرقام بطاقات بنكية أو كلمات مرور.</span>
            <span className="tabular-nums">
              {details.trim().length} / {COMPLAINT_LIMITS.details}
            </span>
          </span>
        </label>
      </section>

      <section className="card p-6 sm:p-7">
        <h2 className="text-h3 font-bold">
          الجهة المشتكى عليها{" "}
          <span className="text-sm font-normal text-ink-faint">(اختياري)</span>
        </h2>
        <p className="mt-1.5 text-sm text-ink-faint">
          املأ ما تعرفه. يساعدنا هذا على الوصول إلى الإعلان أو الحساب مباشرة.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block font-medium">جوال المعلن أو المقاول</span>
            <input
              value={againstPhone}
              onChange={(e) => setAgainstPhone(keepDigits(e.target.value))}
              inputMode="numeric"
              dir="ltr"
              maxLength={COMPLAINT_LIMITS.phone}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium">رقم ترخيص الإعلان أو رابطه</span>
            <input
              value={reference}
              onChange={(e) => setReference(toLatinDigits(e.target.value))}
              dir="ltr"
              maxLength={COMPLAINT_LIMITS.reference}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={busy}
          className="btn btn-primary disabled:opacity-60"
        >
          {busy ? "جارٍ القيد..." : "إرسال الشكوى وقيدها"}
        </button>
        <p className="text-sm text-ink-faint">
          يصدر رقم القيد فور الإرسال، ويمكنك إرفاق المستندات بعده.
        </p>
      </div>
    </form>
  );
}
