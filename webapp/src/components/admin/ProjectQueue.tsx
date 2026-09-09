// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { safeImageUrl } from "@/lib/safe";
import { riyadhStamp } from "@/lib/models/askedService";
import type { ReviewRow } from "@/lib/data/requests";

/**
 * Preset refusal reasons for a project.
 *
 * The property queue's presets come from Art. 7 of the REGA advertising
 * regulation; a project is not an advertisement and has no equivalent law
 * behind it, so these are the things that actually get one turned down.
 * Presets rather than free text alone because the reason is shown verbatim to
 * the customer, and a moderator writing the same sentence forty times writes it
 * differently the fortieth. KEEP IN SYNC with `kProjectRejectReasons` in
 * `mobile-app/lib/ui/pages/projects_admin_page.dart`.
 */
export const PROJECT_REJECT_REASONS = [
  "الوصف غير كافٍ — اشرح العمل المطلوب بتفصيل أوضح",
  "الصور لا تخص المشروع أو غير واضحة",
  "يحتوي على أرقام تواصل أو روابط داخل النص",
  "الطلب مكرر — لديك مشروع منشور بنفس التفاصيل",
  "محتوى مخالف أو غير مرتبط بأعمال المقاولات",
] as const;

/**
 * Reviewing projects before they reach the board.
 *
 * ## Why projects are reviewed at all
 *
 * A project is free text, photos, a budget and a phone number, published to
 * every contractor in the Kingdom. That is the same exposure a property listing
 * has, and property listings have been reviewed before publication since they
 * existed. This is that rule applied to the other half of the marketplace.
 *
 * ## The contract with the rules
 *
 * Exactly four keys go on the wire — `status`, `isOpen`, `reviewNote`,
 * `reviewedAt` — and `firestore.rules` refuses a moderator write that touches
 * anything else. So there is no edit here: the fix for a bad description is a
 * refusal that says what to change, and the customer rewrites it.
 *
 * `isOpen` is derived from the verdict rather than set separately, because it
 * is the field the board's `where` actually reads. Two writes that could
 * disagree is how a project gets approved on one screen and stays invisible on
 * every other.
 */
export function ProjectQueue({ initial }: { initial: ReviewRow[] }) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const keyOf = (r: ReviewRow) => `${r.ownerPhone}|${r.date}`;

  async function decide(row: ReviewRow, status: "open" | "rejected") {
    const key = keyOf(row);
    if (!row.ownerPhone) {
      setError("لا يمكن تحديد صاحب المشروع — لا يمكن حفظ القرار");
      return;
    }
    setBusy(key);
    setError(null);
    try {
      await updateDoc(
        doc(db, "users", row.ownerPhone, "askedServices", row.date),
        {
          status,
          // Derived, never chosen. See the note above.
          isOpen: status === "open",
          // Cleared on approval: a rejection reason left standing beside a
          // published project is a note about a version that no longer exists.
          reviewNote:
            status === "rejected" ? (notes[key] ?? "").slice(0, 500) : "",
          reviewedAt: riyadhStamp(),
        },
      );
      setRows((r) => r.filter((x) => keyOf(x) !== key));
    } catch {
      setError("تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف");
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="mt-10 text-center text-ink-faint">
        لا توجد مشاريع بانتظار المراجعة
      </p>
    );
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((r) => {
          const key = keyOf(r);
          const working = busy === key;
          return (
            <li key={key} className="card p-6">
              <p className="text-xs text-ink-faint">
                {r.location || "مدينة غير محددة"} · {r.date.split(" ")[0]}
                {r.isUrgent && <> · ⚡ عاجل</>}
              </p>

              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
                {r.serviceDetails}
              </p>

              {r.services.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {r.services.map((s) => (
                    <li
                      key={s}
                      className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                    >
                      {s}
                    </li>
                  ))}
                </ul>
              )}

              {r.images.length > 0 && (
                <ul className="mt-3 flex gap-2 overflow-x-auto">
                  {r.images.map((src) => (
                    <li key={src}>
                      <Image
                        src={safeImageUrl(src)}
                        alt=""
                        width={120}
                        height={120}
                        className="size-24 shrink-0 rounded-lg bg-tint object-cover"
                      />
                    </li>
                  ))}
                </ul>
              )}

              {/* Who is asking, and what they said they would pay. The two
                  facts an approval is vouching for, surfaced rather than
                  remembered. */}
              <div className="mt-3 rounded-card bg-tint/40 p-3 text-xs leading-relaxed text-ink-muted">
                <p>
                  العميل: {r.customerName || "بدون اسم"} —{" "}
                  <Link
                    href={`/contractor/${encodeURIComponent(r.ownerPhone)}`}
                    className="text-accent"
                    dir="ltr"
                  >
                    {r.ownerPhone}
                  </Link>
                </p>
                {(r.budgetMin > 0 || r.budgetMax > 0) && (
                  <p>
                    الميزانية: {r.budgetMin || "—"} – {r.budgetMax || "—"} ريال
                  </p>
                )}
                {r.reviewNote && <p>سبب الرفض السابق: {r.reviewNote}</p>}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {PROJECT_REJECT_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    className="rounded-full border border-line bg-card px-3 py-1 text-[11px] text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent"
                    onClick={() => setNotes((n) => ({ ...n, [key]: reason }))}
                  >
                    {reason}
                  </button>
                ))}
              </div>

              <label className="mt-2 block">
                <span className="sr-only">سبب الرفض</span>
                <input
                  value={notes[key] ?? ""}
                  onChange={(e) =>
                    setNotes((n) => ({ ...n, [key]: e.target.value }))
                  }
                  maxLength={500}
                  placeholder="يصل هذا النص لصاحب المشروع — اشرح ما يجب تعديله"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none transition-colors duration-fast focus:border-accent"
                />
              </label>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={working}
                  onClick={() => decide(r, "open")}
                  className="btn btn-primary px-5 py-2 text-sm disabled:opacity-60"
                >
                  اعتماد ونشر
                </button>
                <button
                  type="button"
                  disabled={working || !(notes[key] ?? "").trim()}
                  onClick={() => decide(r, "rejected")}
                  className="btn btn-outline px-5 py-2 text-sm text-red-700 disabled:opacity-40"
                  // Said, rather than left to be discovered by a disabled
                  // button that gives no reason.
                  title="اكتب سبب الرفض أولاً — يصل نصه لصاحب المشروع"
                >
                  رفض
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
