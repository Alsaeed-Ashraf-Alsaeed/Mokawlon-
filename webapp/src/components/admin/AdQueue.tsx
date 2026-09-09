// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import Image from "next/image";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import {
  sponsoredAdApproved,
  sponsoredAdRejected,
} from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import { AD_LIMITS, type SponsoredAd } from "@/lib/models/sponsoredAd";
import { safeImageUrl } from "@/lib/safe";
import { riyadhStamp } from "@/lib/models/askedService";

/**
 * Reviewing sponsored ads.
 *
 * The rules let a moderator change **only** `status`, `reviewNote`,
 * `reviewedAt` and `reviewedBy` — never the ad's own copy. The comment in
 * `firestore.rules` puts it plainly: a moderator who can rewrite an ad and then
 * approve their own rewrite is not a moderator. So this form shows the text and
 * offers a verdict; it never offers an edit.
 */
export function AdQueue({ initial, me }: { initial: SponsoredAd[]; me: string }) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(id: string, status: "approved" | "rejected") {
    setBusy(id);
    setError(null);
    try {
      // Exactly the four keys the rules permit. Sending a fifth — even
      // unchanged — fails the `hasOnly` check and the whole write is refused.
      await updateDoc(doc(db, "sponsoredAds", id), {
        status,
        reviewNote: (notes[id] ?? "").slice(0, AD_LIMITS.reviewNote),
        reviewedAt: riyadhStamp(),
        reviewedBy: me,
      });
      // Sponsored ads are the ONE decision queue with no server-side trigger
      // behind it — properties have `onPropertyDecided` and marketplace
      // listings have `onListingDecided`, both of which notify the author
      // whichever front end the moderator used. This queue has to do it
      // itself, or an author's ad is approved or refused in silence.
      //
      // The row carries the author and the title; there is no read here. The
      // event deliberately has no `actorPhone` — a verdict is the platform's,
      // not a person's — which is why `firestore.rules` admits it under
      // `isModerator()`, the same elevation this decision already required.
      const decided = rows.find((x) => x.id === id);
      if (decided) {
        void notify(
          decided.publisherPhone,
          status === "approved"
            ? sponsoredAdApproved({ adId: id, title: decided.title })
            : sponsoredAdRejected({
                adId: id,
                title: decided.title,
                reason: notes[id] ?? "",
              }),
        );
      }

      setRows((r) => r.filter((x) => x.id !== id));
    } catch {
      setError("تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف");
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return <p className="mt-10 text-center text-ink-faint">لا توجد إعلانات بانتظار المراجعة</p>;
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {rows.map((a) => (
          <li key={a.id} className="card p-6">
            <p className="font-semibold">{a.title}</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
              {a.details}
            </p>

            {a.images.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto">
                {a.images.map((src) => (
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

            <p className="mt-2 text-xs text-ink-faint">
              {a.location} ·{" "}
              <Link
                href={`/contractor/${encodeURIComponent(a.publisherPhone)}`}
                className="text-accent"
                dir="ltr"
              >
                {a.publisherPhone}
              </Link>
            </p>

            <label className="mt-3 block">
              <span className="sr-only">ملاحظة المراجعة</span>
              <input
                value={notes[a.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                maxLength={AD_LIMITS.reviewNote}
                placeholder="سبب الرفض (يظهر للمعلن)"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy === a.id}
                onClick={() => decide(a.id, "approved")}
                className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
              >
                اعتماد
              </button>
              <button
                type="button"
                disabled={busy === a.id}
                onClick={() => decide(a.id, "rejected")}
                className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60"
              >
                رفض
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
