// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The publisher's controls under one of their own sponsored ads: edit, pause
 * or resume, renew, delete.
 *
 * The app has had edit, pause and delete on «إعلاناتي» since
 * `my_sponsored_ads_page.dart` shipped. The site had none — an ad published
 * here could be read on the board and not changed, paused or removed from the
 * account that published it.
 *
 * Each of those three is exactly one branch of the `sponsoredAds` update rule:
 *
 *  * **pause / resume** is the `hasOnly(['isActive'])` branch — the one write
 *    an author may make that does NOT return the ad to review, because it
 *    changes nothing a moderator approved;
 *  * **edit** is the composer, which writes `status: 'pending'` because the
 *    other author branch requires it;
 *  * **delete** is `isOwner(resource.data.publisherPhone) || isModerator()`.
 *
 * Those are Firebase's writes. What each write is, is the build's engine's
 * (`./myAdChoice`): Firebase's document, or the new backend's active route and
 * withdrawal (W-5a), which keep the same two rules — a pause is no edit, and
 * an edit returns the ad to review.
 *
 * Which controls an ad gets is the app's «إعلاناتي» (R22-W13-2): pause and
 * resume only for an approved ad whose run is still going — a switch on a
 * refused, waiting or ended one has nothing behind it — and «إعادة النشر» for
 * an approved one whose run has ended, on the new backend (`renewable`; I12,
 * its new thirty days start at the approval). A renewal the server refuses
 * because the ad moved under the page — renewed or withdrawn elsewhere — says
 * so and reads the list again.
 *
 * A deletion and a renewal are asked first, as the app's `_delete` and `_renew` ask (showConfirmDialog), in its words
 * (MY_AD_DELETE, MY_AD_RENEW) and V's Dialog, never the browser's own box; «إلغاء» sends nothing. What they answer is
 * the app's toasts: «تم حذف الإعلان» or «أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده» once done (the list read
 * again), the engine's sentence for a refusal, the app's «تعذر …» for a failure.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { askFirst } from "@/components/askFirst";
import { sayAlert, sayDone } from "@/components/properties/sayToast";
import { loadMyAdEngine } from "./myAdChoice";
import {
  DELETE_FAILED, MY_AD_DELETE, MY_AD_RENEW, RENEW_FAILED, UPDATE_FAILED, type MyAdRow,
} from "./myAdEngine";

export function MyAdActions({ ad }: { ad: MyAdRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which question is open: «حذف»'s, «إعادة النشر»'s, or none. */
  const [asking, setAsking] = useState<"delete" | "renew" | null>(null);
  const close = () => setAsking(null);

  async function setActive(isActive: boolean) {
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadMyAdEngine()).setActive(ad.id, isActive);
      if (done.ok) router.refresh();
      else {
        setError(done.message);
        if (done.reload) router.refresh();
      }
    } catch {
      setError(UPDATE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function renew() {
    setBusy(true);
    setError(null);
    try {
      const engine = await loadMyAdEngine();
      const done = engine.renew ? await engine.renew(ad.id) : { ok: false as const, message: RENEW_FAILED };
      if (done.ok) {
        sayDone(MY_AD_RENEW.done);
        router.refresh();
      } else {
        sayAlert(done.message);
        if (done.reload) router.refresh();
      }
    } catch {
      sayAlert(RENEW_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadMyAdEngine()).remove(ad.id);
      if (done.ok) {
        sayDone(MY_AD_DELETE.done);
        router.refresh();
      } else sayAlert(done.message);
    } catch {
      sayAlert(DELETE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const action =
    "text-sm font-semibold transition-opacity duration-fast hover:opacity-75 disabled:opacity-40";

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Link
        href={`/me/ads/new?edit=${encodeURIComponent(ad.id)}`}
        className="link-rule text-sm font-semibold text-accent"
      >
        تعديل (يعيد المراجعة)
      </Link>

      {ad.approved && ad.ended && ad.renewable && (
        <button type="button" disabled={busy} onClick={() => setAsking("renew")} className={`${action} text-accent`}>
          إعادة النشر
        </button>
      )}

      {ad.approved && !ad.ended && (
        <button
          type="button"
          disabled={busy}
          onClick={() => setActive(!ad.isActive)}
          className={`${action} text-ink-muted`}
        >
          {ad.isActive ? "إيقاف مؤقت" : "تشغيل"}
        </button>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => setAsking("delete")}
        className={`${action} text-red-700`}
      >
        حذف
      </button>

      {error && (
        <span role="alert" className="text-sm text-red-600">
          {error}
        </span>
      )}

      {askFirst({ open: asking === "delete", words: MY_AD_DELETE, onConfirm: () => void remove(), onClose: close })}
      {ad.approved && ad.ended && ad.renewable &&
        askFirst({ open: asking === "renew", words: MY_AD_RENEW, tone: "default", onConfirm: () => void renew(), onClose: close })}
    </div>
  );
}
