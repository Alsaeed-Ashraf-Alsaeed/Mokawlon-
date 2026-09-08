// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import Image from "next/image";
import { doc, updateDoc } from "firebase/firestore";
import { PROPERTY_DURATION_DAYS } from "@/lib/generated/propertySchema";

/** The runs a moderator can choose from. The composer's default sits in the
 *  middle; a week is for a listing the moderator wants to see re-reviewed
 *  soon, half a year for a long-let the author will not be back to renew. */
const RUN_OPTIONS = [7, 14, 30, PROPERTY_DURATION_DAYS, 90, 180] as const;
import { db } from "@/lib/firebase/client";
import {
  ADVERTISER_ROLE_LABEL,
  isLicenceExpired,
  metaLine,
  offerLabel,
  priceLabel,
  typeLabel,
  PROPERTY_LIMITS,
  type Property,
} from "@/lib/models/property";
import { PROPERTY_REJECT_REASONS } from "@/lib/generated/propertySchema";
import { safeImageUrl } from "@/lib/safe";
import { riyadhStamp } from "@/lib/models/askedService";

/**
 * Reviewing property listings.
 *
 * Same contract as the ads queue — the rules let a moderator move ONLY the
 * four review fields, never the listing's own copy — plus the compliance
 * surface an approval is vouching for: the REGA licence present and
 * unexpired, the advertiser named, photos that match the text. Those facts
 * are surfaced on every row instead of remembered, and the reject reasons
 * derived from Art. 7 of the advertising regulation are one click each.
 */
export function PropertyQueue({
  initial,
  me,
}: {
  initial: Property[];
  me: string;
}) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  /**
   * The run each approval carries, in days, keyed by listing. The default is
   * the composer's own `PROPERTY_DURATION_DAYS`, so approving without touching
   * the control changes nothing about how long a listing used to live; the
   * moderator only has to think about it when they want something else.
   */
  const [runDays, setRunDays] = useState<Record<string, number>>({});

  async function decide(id: string, status: "approved" | "rejected") {
    setBusy(id);
    setError(null);
    try {
      // Exactly the keys the rules permit for a decision — anything else
      // fails the hasOnly. `expiresAt` rides along on an approval only: it is
      // the run the moderator chose, counted from the decision rather than
      // from the day the author submitted, so a listing that waited a week in
      // the queue is not a week shorter for it.
      const days = runDays[id] ?? PROPERTY_DURATION_DAYS;
      const now = new Date();
      await updateDoc(doc(db, "properties", id), {
        status,
        reviewNote:
          status === "rejected"
            ? (notes[id] ?? "").slice(0, PROPERTY_LIMITS.reviewNote)
            : "",
        reviewedAt: riyadhStamp(now),
        reviewedBy: me,
        ...(status === "approved"
          ? {
              expiresAt: riyadhStamp(
                new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
              ),
            }
          : {}),
      });
      setRows((r) => r.filter((x) => x.id !== id));
    } catch {
      setError("تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف");
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="mt-10 text-center text-ink-faint">
        لا توجد إعلانات عقارية بانتظار المراجعة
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
        {rows.map((p) => {
          const licenceProblem =
            p.offerGroup !== "wanted" && isLicenceExpired(p);
          return (
            <li key={p.id} className="card p-6">
              <p className="text-xs text-ink-faint">
                {typeLabel(p)} · {offerLabel(p)} · {p.city}
                {p.district && <> — {p.district}</>}
              </p>
              <p className="mt-0.5 font-semibold">{p.title}</p>
              <p className="mt-1 text-sm text-ink-muted">
                {priceLabel(p)}
                {metaLine(p) && <> · {metaLine(p)}</>}
              </p>
              {p.description && (
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                  {p.description}
                </p>
              )}

              {p.images.length > 0 && (
                <ul className="mt-3 flex gap-2 overflow-x-auto">
                  {p.images.map((src) => (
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

              {/* The compliance facts, surfaced instead of remembered. */}
              <div
                className={`mt-3 rounded-card p-3 text-xs leading-relaxed ${
                  licenceProblem
                    ? "bg-red-50 text-red-900"
                    : "bg-tint/40 text-ink-muted"
                }`}
              >
                <p>
                  المعلن: {p.ownerName || "بدون اسم"} (
                  {ADVERTISER_ROLE_LABEL[p.advertiserRole]}) —{" "}
                  <Link
                    href={`/contractor/${encodeURIComponent(p.ownerPhone)}`}
                    className="text-accent"
                    dir="ltr"
                  >
                    {p.ownerPhone}
                  </Link>
                </p>
                {p.offerGroup !== "wanted" && (
                  <p>
                    {licenceProblem
                      ? "⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة"
                      : `الترخيص: ${p.adLicenseNumber} حتى ${p.adLicenseExpiry.split(" ")[0] ?? ""}`}
                  </p>
                )}
                {p.falLicenseNumber && <p>فال: {p.falLicenseNumber}</p>}
                {p.hasDisputes && (
                  <p>⚠ أفصح عن نزاع: {p.rightsNotes || "بدون تفاصيل"}</p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {PROPERTY_REJECT_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    className="rounded-full border border-line bg-card px-3 py-1 text-[11px] text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent"
                    onClick={() =>
                      setNotes((n) => ({ ...n, [p.id]: reason }))
                    }
                  >
                    {reason}
                  </button>
                ))}
              </div>

              <label className="mt-2 block">
                <span className="sr-only">سبب الرفض</span>
                <input
                  value={notes[p.id] ?? ""}
                  onChange={(e) =>
                    setNotes((n) => ({ ...n, [p.id]: e.target.value }))
                  }
                  maxLength={PROPERTY_LIMITS.reviewNote}
                  placeholder="سبب الرفض (يصل لصاحب الإعلان)"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
                />
              </label>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
                  <span>مدة النشر</span>
                  <select
                    value={runDays[p.id] ?? PROPERTY_DURATION_DAYS}
                    disabled={busy === p.id}
                    onChange={(e) =>
                      setRunDays((r) => ({ ...r, [p.id]: Number(e.target.value) }))
                    }
                    className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-60"
                  >
                    {RUN_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} يوماً
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy === p.id}
                  onClick={() => decide(p.id, "approved")}
                  className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
                >
                  اعتماد ونشر
                </button>
                <button
                  type="button"
                  disabled={busy === p.id}
                  onClick={() => decide(p.id, "rejected")}
                  className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
                >
                  رفض
                </button>
                <Link
                  href={`/properties/${encodeURIComponent(p.id)}`}
                  className="ms-auto self-center text-sm text-accent"
                >
                  فتح الإعلان
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
