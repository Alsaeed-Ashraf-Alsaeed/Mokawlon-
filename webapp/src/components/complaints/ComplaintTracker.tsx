// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { keepDigits, toLatinDigits } from "@/lib/digits";
import { EvidenceUploader } from "@/components/complaints/EvidenceUploader";
import { ENGINE_UNREACHED, loadComplaintEngine } from "@/components/complaints/complaintsChoice";
import {
  APPEAL_WINDOW_DAYS,
  COMPLAINT_ACTION_LABEL,
  COMPLAINT_CATEGORY_SHORT,
  COMPLAINT_LIMITS,
  COMPLAINT_STATUS_LABEL,
  COMPLAINT_STATUS_NOTE,
  COMPLAINT_STATUS_TONE,
  asComplaintAction,
  complainantActionDone,
  noActionLeft,
  standingRefusal,
  type TrackedComplaint,
} from "@/lib/models/complaint";

/**
 * Reading a complaint back, and acting on it.
 *
 * The other half of the register: a case number that cannot be looked up is a
 * receipt, not a record. This is also where the published procedure stops
 * being a promise and becomes checkable — every stage below was written by the
 * server when it happened, and `firestore.rules` refuses `timeline` to every
 * client including the moderators it describes.
 *
 * It carries the two deliverables of المادة الثامنة/٨ that a status list alone
 * does not: **الإجراءات التي تمت بشأنها**, as named actions from a fixed
 * vocabulary rather than prose, and **مدة معالجتها**, as a duration rendered in
 * Arabic rather than two dates the reader is left to subtract.
 *
 * **Both lookup fields are required, and that is a security property rather
 * than a form-design choice.** The document id *is* the case number, so a
 * lookup keyed on the number alone would let anyone walk the register and read
 * strangers' disputes. The server answers "not found" identically for a case
 * that does not exist and one filed under a different phone.
 *
 * The number itself carries four random characters after the sequence
 * (`MK-2026-000123-K4QM`) precisely because the pair is the whole credential:
 * a bare sequence made one half of it free, and this platform publishes phone
 * numbers, which is most of the other half. See `formatCaseNumber` in
 * `backend/functions/complaints.js`.
 */

const TONE_CLASS: Record<string, string> = {
  neutral: "border-line bg-ground text-ink-muted",
  active: "border-accent/30 bg-accent-soft text-accent",
  waiting: "border-amber-300 bg-amber-50 text-amber-800",
  good: "border-accent/40 bg-tint text-accent-strong",
  closed: "border-line bg-ground text-ink-faint",
};

/** `2026-09-07 14:03:11.000000` → `2026-09-07 14:03`. The register stores
 *  microseconds because Dart writes them; nobody needs to read them. */
const short = (stamp: string) => stamp.slice(0, 16);
const day = (stamp: string) => stamp.slice(0, 10);

export function ComplaintTracker() {
  const [caseNumber, setCaseNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complaint, setComplaint] = useState<TrackedComplaint | null>(null);

  async function look() {
    if (!caseNumber.trim() || keepDigits(phone).length < 8) {
      setError("برجاء إدخال رقم القيد ورقم الجوال الذي قدمت به الشكوى");
      return;
    }
    setBusy(true);
    setError(null);
    setComplaint(null);
    const res = await loadComplaintEngine()
      .then((engine) => engine.trackComplaint(caseNumber, phone))
      .catch(() => ({ success: false, complaint: null, message: ENGINE_UNREACHED }));
    setBusy(false);
    if (!res.success || !res.complaint) {
      setError(res.message);
      return;
    }
    setComplaint(res.complaint);
  }

  return (
    <div className="flex flex-col gap-8">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          void look();
        }}
        className="card p-6 sm:p-7"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block font-medium">رقم قيد الشكوى</span>
            <input
              value={caseNumber}
              // Folded to Latin digits and upper-cased so `mk-٢٠٢٦-٠٠٠١٢٣`,
              // which is exactly what an Arabic keyboard produces from a number
              // read aloud, still finds the case. The server upper-cases too;
              // doing it here as well shows the user the form their case number
              // actually takes.
              onChange={(e) => setCaseNumber(toLatinDigits(e.target.value).toUpperCase())}
              dir="ltr"
              maxLength={40}
              placeholder="MK-2026-000123-K4QM"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium">رقم الجوال</span>
            <input
              value={phone}
              onChange={(e) => setPhone(keepDigits(e.target.value))}
              inputMode="numeric"
              dir="ltr"
              maxLength={COMPLAINT_LIMITS.phone}
              placeholder="05XXXXXXXX"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 tabular-nums outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
            <span className="mt-1 block text-xs text-ink-faint">
              نفس الرقم الذي قدمت به الشكوى.
            </span>
          </label>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm font-medium leading-relaxed text-red-700"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="btn btn-primary mt-6 disabled:opacity-60"
        >
          {busy ? "جارٍ البحث..." : "عرض حالة الشكوى"}
        </button>
      </form>

      {complaint && (
        <Result
          complaint={complaint}
          phone={phone}
          onChange={(c) => setComplaint(c)}
          onRefresh={look}
        />
      )}
    </div>
  );
}

function Result({
  complaint: c,
  phone,
  onChange,
  onRefresh,
}: {
  complaint: TrackedComplaint;
  phone: string;
  onChange: (c: TrackedComplaint) => void;
  onRefresh: () => void;
}) {
  const tone = COMPLAINT_STATUS_TONE[c.status];

  return (
    <div className="flex flex-col gap-6">
      <div className="panel p-8 sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">رقم القيد</p>
            <p dir="ltr" className="text-h3 font-extrabold tabular-nums text-accent-strong">
              {c.caseNumber}
            </p>
          </div>
          <span className={`rounded-full border px-4 py-2 text-sm font-bold ${TONE_CLASS[tone]}`}>
            {COMPLAINT_STATUS_LABEL[c.status]}
          </span>
        </div>

        <p className="mt-4 leading-relaxed text-ink-muted">
          {COMPLAINT_STATUS_NOTE[c.status]}
        </p>

        {c.overdue && (
          <p className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-amber-800">
            تجاوزت هذه الشكوى الموعد الملتزم به للإغلاق. نعتذر عن التأخير —
            ولك الحق في التصعيد مباشرة إلى الهيئة العامة للعقار على ١٩٩١١.
          </p>
        )}

        {/* The four facts المادة الثامنة/٨ names, on one row: the date, the
            duration, the commitment and the closure. */}
        <dl className="mt-7 grid gap-5 border-t border-line/70 pt-7 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-sm text-ink-faint">تاريخ القيد</dt>
            <dd className="mt-1 font-semibold tabular-nums">{short(c.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-faint">مدة المعالجة</dt>
            <dd className="mt-1 font-semibold">
              {c.processingLabel || "—"}
              {c.paused && (
                <span className="ms-2 text-xs font-normal text-amber-700">
                  (متوقفة بانتظار ردك)
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-faint">
              {c.closedAt ? "تاريخ الإغلاق" : "الموعد الملتزم به"}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {c.closedAt ? short(c.closedAt) : day(c.dueAt) || "—"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-faint">نوع الشكوى</dt>
            <dd className="mt-1 font-semibold">
              {COMPLAINT_CATEGORY_SHORT[c.category]}
            </dd>
          </div>
        </dl>

        <div className="mt-7 border-t border-line/70 pt-7">
          <p className="text-sm text-ink-faint">الموضوع</p>
          <p className="mt-1 font-semibold">{c.subject}</p>
          {c.details && (
            <p className="mt-3 whitespace-pre-line rounded-2xl bg-ground p-4 text-sm leading-relaxed text-ink-muted">
              {c.details}
            </p>
          )}
          {c.reference && (
            <p className="mt-2 text-sm text-ink-faint">
              المرجع: <span dir="ltr">{c.reference}</span>
            </p>
          )}
        </div>

        {c.resolutionNote && (
          <div className="mt-7 rounded-2xl border border-accent/25 bg-accent-soft p-5">
            <p className="text-sm font-semibold text-accent">نتيجة المعالجة</p>
            {c.lastAction !== "none" && (
              <p className="mt-1 text-sm font-bold text-accent-strong">
                الإجراء المتخذ: {COMPLAINT_ACTION_LABEL[c.lastAction]}
              </p>
            )}
            <p className="mt-1.5 leading-relaxed text-accent-strong">
              {c.resolutionNote}
            </p>
          </div>
        )}

        {c.evidence.length > 0 && (
          <div className="mt-7 border-t border-line/70 pt-7">
            <p className="font-bold">المستندات المرفقة</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-ink-muted">
              {c.evidence.map((e, i) => (
                <li key={`${e.at}-${i}`} className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-accent">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M7 3.5h7l4.5 4.5v12.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5z" />
                      <path d="M14 3.5V8h4.5" />
                    </svg>
                  </span>
                  <span>{e.name}</span>
                  <span className="text-xs tabular-nums text-ink-faint">
                    {short(e.at)}
                  </span>
                </li>
              ))}
            </ul>
            {/* Listed, never linked. These are contracts, receipts and
                sometimes ID photographs; `storage.rules` closes the prefix to
                every client, and a download URL here would be a token that
                walks straight past it. */}
            <p className="mt-2 text-xs text-ink-faint">
              لا يطّلع على المستندات أحد غير فريق الامتثال.
            </p>
          </div>
        )}

        {/* الإجراءات التي تمت بشأنها — the audit trail, server-written on every
            stage and refused to every client by `firestore.rules`, which is
            what makes it worth showing: it is the record, not a summary. */}
        {c.timeline.length > 0 && (
          <div className="mt-8 border-t border-line/70 pt-7">
            <p className="font-bold">سجل الإجراءات</p>
            <ol className="mt-4 flex flex-col gap-5">
              {c.timeline.map((stage, i) => (
                <li key={`${stage.at}-${i}`} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
                      stage.actor === "complainant" ? "bg-ink-faint" : "bg-accent"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {stage.actionLabel &&
                      asComplaintAction(stage.action) !== "none"
                        ? stage.actionLabel
                        : stage.statusLabel ||
                          COMPLAINT_STATUS_LABEL[
                            (stage.status as keyof typeof COMPLAINT_STATUS_LABEL) ??
                              "received"
                          ]}
                    </p>
                    <p className="text-sm tabular-nums text-ink-faint">
                      {short(stage.at)}
                      {stage.actor === "complainant" && " · منك"}
                    </p>
                    {stage.note && (
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                        {stage.note}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <CaseActions
        complaint={c}
        phone={phone}
        onChange={onChange}
        onRefresh={onRefresh}
      />
    </div>
  );
}

/**
 * What the complainant can do about their own case.
 *
 * Each of these exists because the published procedure promises it. Stage 2
 * says we may ask for a clarification — so there has to be a reply channel, or
 * the promise is decorative. Stage 5 grants a تظلم within fifteen days — so it
 * has to be reachable without telephoning. And withdrawal exists because
 * someone who settled privately should not have to leave a grievance standing
 * against a named person, in a register where deleting the row is not an
 * option.
 */
function CaseActions({
  complaint: c,
  phone,
  onChange,
  onRefresh,
}: {
  complaint: TrackedComplaint;
  phone: string;
  onChange: (c: TrackedComplaint) => void;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState<"respond" | "appeal" | "withdraw" | null>(
    // Opened by default when we are the ones waiting: the case is blocked on
    // this box, and making them find it first is how a clarification request
    // turns into a stalled complaint.
    c.status === "awaitingComplainant" ? "respond" : null,
  );
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The uploader's last refusal, kept here: the uploader goes when the case its re-ask answers takes no documents.
  const [refused, setRefused] = useState<string | null>(null);

  async function run() {
    if (!open) return;
    // Read before the answer redraws the case: only a reply to a case waiting on them restarts the clock.
    const wasAwaiting = c.status === "awaitingComplainant";
    setRefused(null);
    if (open !== "withdraw" && text.trim().length < 10) {
      setError("برجاء كتابة جملة واحدة على الأقل");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await loadComplaintEngine()
      .then((engine) =>
        open === "respond"
          ? engine.respondToComplaint(c.caseNumber, phone, text)
          : open === "appeal"
            ? engine.appealComplaint(c.caseNumber, phone, text)
            : engine.withdrawComplaint(c.caseNumber, phone, text),
      )
      .catch(() => ({ success: false, complaint: null, message: ENGINE_UNREACHED }));
    setBusy(false);

    if (!res.success || !res.complaint) {
      setError(res.message);
      return;
    }
    onChange(res.complaint);
    setText("");
    setOpen(null);
    setDone(complainantActionDone(open, wasAwaiting));
  }

  const canAttach = c.canRespond || c.canWithdraw;

  return (
    <div className="panel p-8 sm:p-10">
      <h2 className="text-h3 font-bold">إجراءاتك على الشكوى</h2>

      {done && (
        <p className="mt-4 rounded-2xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm font-medium text-accent">
          {done}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        {c.canRespond && (
          <button
            type="button"
            onClick={() => {
              setOpen(open === "respond" ? null : "respond");
              setError(null);
            }}
            className="btn btn-primary px-5 py-2.5 text-sm"
          >
            {c.status === "awaitingComplainant" ? "الرد على طلب الإيضاح" : "إضافة إيضاح"}
          </button>
        )}
        {c.canAppeal && (
          <button
            type="button"
            onClick={() => {
              setOpen(open === "appeal" ? null : "appeal");
              setError(null);
            }}
            className="btn btn-primary px-5 py-2.5 text-sm"
          >
            تقديم تظلم
          </button>
        )}
        {c.canWithdraw && (
          <button
            type="button"
            onClick={() => {
              setOpen(open === "withdraw" ? null : "withdraw");
              setError(null);
            }}
            className="btn btn-quiet px-5 py-2.5 text-sm"
          >
            سحب الشكوى
          </button>
        )}
      </div>

      {open && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            void run();
          }}
          className="mt-5"
        >
          <label className="block">
            <span className="mb-1.5 block font-medium">
              {open === "respond"
                ? "ردك أو الإيضاح المطلوب"
                : open === "appeal"
                  ? "سبب التظلم"
                  : "سبب السحب (اختياري)"}
            </span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={COMPLAINT_LIMITS.message}
              rows={4}
              placeholder={
                open === "appeal"
                  ? "اشرح لماذا ترى أن نتيجة الشكوى غير صحيحة."
                  : undefined
              }
              className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-3 leading-relaxed outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
            />
          </label>

          {open === "withdraw" && (
            <p className="mt-2 text-sm leading-relaxed text-ink-faint">
              يُثبت السحب في سجل الشكوى ولا تُحذف الشكوى — هذا سجل رسمي. يمكنك
              تقديم شكوى جديدة في أي وقت.
            </p>
          )}
          {open === "appeal" && (
            <p className="mt-2 text-sm leading-relaxed text-ink-faint">
              يُعاد فتح الشكوى على نفس رقم القيد وتُدرس خلال ٥ أيام عمل. مهلة
              التظلم {APPEAL_WINDOW_DAYS} يوماً من تاريخ الإغلاق.
            </p>
          )}

          {error && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="btn btn-primary mt-4 px-5 py-2.5 text-sm disabled:opacity-60"
          >
            {busy ? "جارٍ الإرسال..." : "إرسال"}
          </button>
        </form>
      )}

      {canAttach && (
        <div className="mt-8 border-t border-line/70 pt-7">
          <h3 className="font-bold">إرفاق مستندات</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            صورة الإعلان، عقد، إيصال، أو أي مستند يؤيد شكواك.
          </p>
          <div className="mt-4">
            <EvidenceUploader
              key={c.caseNumber}
              caseNumber={c.caseNumber}
              phone={phone}
              alreadyAttached={c.evidence.length}
              slotsLeft={c.slotsLeft}
              onAttached={onRefresh}
              onCase={onChange}
              onRefused={setRefused}
            />
          </div>
        </div>
      )}

      {standingRefusal(canAttach, refused) && (
        <p role="alert" className="mt-5 text-sm font-medium text-red-600">
          {standingRefusal(canAttach, refused)}
        </p>
      )}

      {!c.canRespond && !c.canAppeal && !c.canWithdraw && (
        <p className="mt-5 leading-relaxed text-ink-muted">{noActionLeft(c.status)}</p>
      )}
    </div>
  );
}
