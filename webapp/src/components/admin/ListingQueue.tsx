// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { doc, updateDoc } from "firebase/firestore";

import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import { riyadhStamp } from "@/lib/models/askedService";
import { safeImageUrl } from "@/lib/safe";
import {
  LISTING_DURATION_DAYS,
  LISTING_REJECT_REASONS,
} from "@/lib/generated/listingSchema";
import {
  CONDITION_LABEL,
  LISTING_LIMITS,
  metaLine,
  offerLabel,
  priceLabel,
  typeLabel,
  type Listing,
} from "@/lib/models/listing";

/** The runs a moderator can choose. The composer's own default sits in the
 *  middle, so approving without touching the control changes nothing. */
const RUN_OPTIONS = [14, 30, LISTING_DURATION_DAYS, 180] as const;

/**
 * Reviewing marketplace listings.
 *
 * The feature the old marketplace had none of: 624 listings were published
 * over three years with no queue, no status field, and a moderator whose only
 * power was deletion.
 *
 * What an approval vouches for here is not a licence — a bag of cement needs
 * none — but that the thing is what it says it is: photos that match the text,
 * a quantity and unit that make sense together, a price that is not nonsense,
 * and a listing that is actually about construction materials or equipment
 * rather than a contractor advertising himself, which is what 60% of the old
 * corpus turned out to be.
 */
export function ListingQueue({ initial }: { initial: Listing[] }) {
  /**
   * Who is signing the decision.
   *
   * From the CLIENT session, not the server cookie. The rules require
   * `reviewedBy == request.auth.uid`, and the uid is the browser's Firebase
   * Auth session — which the cookie is not. The two are normally the same and
   * can diverge: the cookie lasts fourteen days, and the browser session can
   * be cleared, blocked in a private window, or restored for another account.
   *
   * When they diverged on the complaints queue, every decision was refused and
   * surfaced as a button that did nothing — the moderator could read the queue,
   * because that read is server-side, and could change nothing in it. The
   * property queue still passes the cookie value as a prop and has the same
   * exposure.
   */
  const { phone: signedInAs, loading: sessionLoading } = useSession();

  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [runDays, setRunDays] = useState<Record<string, number>>({});
  // Per row, not per queue: the buttons sit at the foot of a tall card, and a
  // message rendered above the list appears off-screen on a queue of any
  // length. That is how the first real refusal on this platform was reported
  // as a broken button.
  const [error, setError] = useState<{ id: string; message: string } | null>(null);

  async function decide(l: Listing, status: "approved" | "rejected") {
    if (!signedInAs) {
      setError({
        id: l.id,
        message:
          "هذا المتصفح غير مسجل الدخول. سجّل الخروج ثم الدخول مرة أخرى بحساب المشرف حتى تتمكن من حفظ القرار.",
      });
      return;
    }
    if (status === "rejected" && !(notes[l.id] ?? "").trim()) {
      setError({ id: l.id, message: "اختر سبب الرفض — يصل صاحب العرض كما هو." });
      return;
    }

    setBusy(l.id);
    setError(null);
    try {
      const days = runDays[l.id] ?? LISTING_DURATION_DAYS;
      const now = new Date();
      // Exactly the keys the rules permit for a decision; anything else fails
      // the `hasOnly`. `expiresAt` rides along on an approval only, counted
      // from the DECISION rather than the submission, so a listing that waited
      // a week in the queue is not a week shorter for it.
      await updateDoc(doc(db, "listings", l.id), {
        status,
        reviewNote:
          status === "rejected"
            ? (notes[l.id] ?? "").slice(0, LISTING_LIMITS.reviewNote)
            : "",
        reviewedAt: riyadhStamp(now),
        reviewedBy: signedInAs,
        ...(status === "approved"
          ? {
              expiresAt: riyadhStamp(
                new Date(now.getTime() + days * 86400000),
              ),
            }
          : {}),
      });
      setRows((r) => r.filter((x) => x.id !== l.id));
    } catch {
      setError({
        id: l.id,
        message: "تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.",
      });
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="mt-10 text-center text-ink-faint">
        لا توجد عروض بانتظار المراجعة
      </p>
    );
  }

  return (
    <>
      {!sessionLoading && !signedInAs && (
        <p className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          هذا المتصفح غير مسجل الدخول، ولن تُحفظ أي قرارات. سجّل الدخول بحساب
          المشرف أولاً.
        </p>
      )}

      <ul className="space-y-6">
        {rows.map((l) => (
          <li key={l.id} className="panel p-5">
            <div className="flex flex-wrap gap-5">
              <div className="relative size-28 shrink-0 overflow-hidden rounded-2xl bg-tint">
                {l.images[0] ? (
                  <Image
                    src={safeImageUrl(l.images[0])}
                    alt=""
                    fill
                    sizes="112px"
                    className="object-cover"
                  />
                ) : (
                  <span className="grid h-full place-items-center text-xs text-ink-faint">
                    بدون صورة
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-accent/10 px-2.5 py-1 font-semibold text-accent">
                    {offerLabel(l)}
                  </span>
                  <span className="rounded-full border border-line px-2.5 py-1 text-ink-muted">
                    {typeLabel(l)}
                  </span>
                  {l.images.length > 1 && (
                    <span className="text-ink-faint">{l.images.length} صور</span>
                  )}
                </div>

                <h3 className="mt-2 font-bold text-ink">
                  <Link
                    href={`/marketplace/${encodeURIComponent(l.id)}`}
                    className="hover:text-accent"
                  >
                    {l.title || "بدون عنوان"}
                  </Link>
                </h3>

                {/* What an approval is vouching for, on the row rather than
                    remembered: how much, at what price, in what condition,
                    from whom. */}
                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                  <Fact label="السعر" value={priceLabel(l)} />
                  {l.quantity > 0 && (
                    <Fact label="الكمية" value={`${l.quantity} ${l.unit}`.trim()} />
                  )}
                  {l.condition && (
                    <Fact label="الحالة" value={CONDITION_LABEL[l.condition]} />
                  )}
                  {l.city && <Fact label="المدينة" value={l.city} />}
                  <Fact label="المعلن" value={l.ownerPhone} />
                </dl>

                {metaLine(l) && (
                  <p className="mt-1 text-sm text-ink-faint">{metaLine(l)}</p>
                )}

                {l.description && (
                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-ink-muted">
                    {l.description}
                  </p>
                )}

                {/* One click each. Typed reasons are reasons nobody types. */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {LISTING_REJECT_REASONS.map((reason) => {
                    const chosen = notes[l.id] === reason;
                    return (
                      <button
                        key={reason}
                        type="button"
                        disabled={busy === l.id}
                        onClick={() =>
                          setNotes((n) => ({ ...n, [l.id]: chosen ? "" : reason }))
                        }
                        className={`rounded-full border px-3 py-1.5 text-xs transition-colors duration-fast ${
                          chosen
                            ? "border-red-400 bg-red-50 text-red-700"
                            : "border-line text-ink-muted hover:border-red-300"
                        }`}
                      >
                        {reason}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <label className="text-sm text-ink-muted">
                    مدة العرض
                    <select
                      className="ms-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
                      value={runDays[l.id] ?? LISTING_DURATION_DAYS}
                      disabled={busy === l.id}
                      onChange={(e) =>
                        setRunDays((r) => ({ ...r, [l.id]: Number(e.target.value) }))
                      }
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
                    disabled={busy === l.id}
                    onClick={() => decide(l, "approved")}
                    className="btn btn-primary px-4 py-2 text-sm"
                  >
                    اعتماد
                  </button>
                  <button
                    type="button"
                    disabled={busy === l.id}
                    onClick={() => decide(l, "rejected")}
                    className="btn btn-outline px-4 py-2 text-sm text-red-700"
                  >
                    رفض
                  </button>
                </div>

                {error?.id === l.id && (
                  <p className="mt-3 text-sm text-red-700">{error.message}</p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <dt className="inline text-ink-faint">{label}: </dt>
      <dd className="inline font-medium text-ink">{value}</dd>
    </span>
  );
}
