// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * المعاينة — arranging the site visit, on the site.
 *
 * `visitAt`, `visitStatus` and `visitProposedBy` have been in the shared model
 * and in `firestore.rules` all along, and the app has had
 * `site_visit_card.dart` to drive them. The site only ever wrote the three
 * fields back untouched, to satisfy the create rule, under a comment saying a
 * visit is arranged from the app — so a confirmed appointment existed in the
 * database and was invisible in the browser to both parties.
 *
 * Ported from that card: the same four states, the same Arabic, the same rule
 * that whoever proposed a time cannot also answer it.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { Application } from "@/lib/models/application";

/** «الأحد 25 مايو، 4:30 م» — the same shape `formatVisitMoment` produces in
 *  Dart, pinned to Riyadh so a browser in another zone does not name a
 *  different hour than the phone does. */
const MOMENT = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Riyadh",
});

/** `datetime-local` wants `YYYY-MM-DDTHH:mm` in LOCAL time. */
function toInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

export function SiteVisitCard({
  offer,
  myPhone,
  customerPhone,
  serviceDate,
}: {
  offer: Application;
  myPhone: string;
  customerPhone: string;
  serviceDate: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const at = offer.visitAt ? new Date(offer.visitAt) : null;
  const valid = at !== null && !Number.isNaN(at.getTime());
  const confirmed = offer.visitStatus === "confirmed" && valid;
  const proposed = offer.visitStatus === "proposed" && valid;
  // Whoever proposed the time does not get to answer it.
  const iProposed = !!offer.visitProposedBy && offer.visitProposedBy === myPhone;
  const owesAnswer = proposed && !iProposed;

  // Never a past day, and no further out than four months — an appointment
  // proposed for last Tuesday is a slip the other side has to untangle.
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10);
  const maxDay = new Date(now.getFullYear(), now.getMonth() + 4, now.getDate());
  const [when, setWhen] = useState(
    toInputValue(valid && at > now ? at : tomorrow),
  );

  const ref = () =>
    doc(
      db,
      "users",
      customerPhone,
      "askedServices",
      serviceDate,
      "applications",
      offer.contractorPhone,
    );

  async function write(fields: Record<string, string>) {
    setBusy(true);
    setError(null);
    try {
      await setDoc(ref(), fields, { merge: true });
      setPicking(false);
      router.refresh();
    } catch {
      setError("تعذر حفظ الموعد، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  async function propose() {
    const picked = new Date(when);
    if (Number.isNaN(picked.getTime()) || picked <= now) {
      setError("اختر موعدًا في المستقبل");
      return;
    }
    await write({
      visitAt: picked.toISOString(),
      visitStatus: "proposed",
      visitProposedBy: myPhone,
    });
  }

  const headline = confirmed
    ? `المعاينة: ${MOMENT.format(at)}`
    : proposed
      ? `موعد مقترح: ${MOMENT.format(at)}`
      : "معاينة الموقع";

  const detail = owesAnswer
    ? "الطرف الآخر يقترح هذا الموعد — هل يناسبك؟"
    : proposed
      ? "بانتظار رد الطرف الآخر على الموعد المقترح."
      : offer.visitStatus === "declined"
        ? "لم يناسب الموعد السابق. اقترح موعدًا جديدًا."
        : "معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. " +
          "حدد موعدًا يبقى مكتوبًا عند الطرفين.";

  return (
    <div
      className={`mt-3 rounded-xl border p-3.5 ${
        confirmed
          ? "border-accent/40 bg-accent-soft"
          : owesAnswer
            ? "border-accent/45"
            : "border-black/10 bg-black/[0.02]"
      }`}
    >
      <p className={`text-sm font-bold ${confirmed ? "text-accent" : ""}`}>
        {headline}
      </p>
      <p className="mt-1 text-xs leading-6 text-ink-muted">{detail}</p>

      {picking && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="datetime-local"
            value={when}
            min={toInputValue(now)}
            max={toInputValue(maxDay)}
            onChange={(e) => setWhen(e.target.value)}
            disabled={busy}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy}
            onClick={propose}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? "…" : "اقترح الموعد"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPicking(false)}
            className="rounded-xl border border-line px-4 py-2 text-sm"
          >
            إلغاء
          </button>
        </div>
      )}

      {!picking && (
        <div className="mt-3 flex flex-wrap gap-2">
          {owesAnswer && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => write({ visitStatus: "confirmed" })}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                يناسبني
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => write({ visitStatus: "declined" })}
                className="rounded-xl border border-line px-4 py-2 text-sm"
              >
                لا يناسبني
              </button>
            </>
          )}
          {!confirmed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPicking(true)}
              className={`rounded-xl px-4 py-2 text-sm ${
                owesAnswer
                  ? "border border-line"
                  : "bg-accent font-semibold text-white"
              }`}
            >
              {proposed || offer.visitStatus === "declined"
                ? "اقترح موعدًا آخر"
                : "حدد موعد المعاينة"}
            </button>
          )}
          {confirmed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPicking(true)}
              className="rounded-xl border border-line px-4 py-2 text-sm"
            >
              تغيير الموعد
            </button>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
