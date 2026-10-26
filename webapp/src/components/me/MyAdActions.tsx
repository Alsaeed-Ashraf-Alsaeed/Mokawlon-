// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The publisher's controls under one of their own sponsored ads: edit, pause
 * or resume, delete.
 *
 * The app has had all three on «إعلاناتي» since `my_sponsored_ads_page.dart`
 * shipped. The site had none — an ad published here could be read on the board
 * and not changed, paused or removed from the account that published it.
 *
 * Each is exactly one branch of the `sponsoredAds` update rule:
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
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { loadMyAdEngine } from "./myAdChoice";
import { DELETE_FAILED, UPDATE_FAILED, type MyAdRow } from "./myAdEngine";

export function MyAdActions({ ad }: { ad: MyAdRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setActive(isActive: boolean) {
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadMyAdEngine()).setActive(ad.id, isActive);
      if (done.ok) router.refresh();
      else setError(done.message);
    } catch {
      setError(UPDATE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("سيتم حذف الإعلان نهائياً ولا يمكن التراجع. متابعة؟")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadMyAdEngine()).remove(ad.id);
      if (done.ok) router.refresh();
      else setError(done.message);
    } catch {
      setError(DELETE_FAILED);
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

      <button
        type="button"
        disabled={busy}
        onClick={() => setActive(!ad.isActive)}
        className={`${action} text-ink-muted`}
      >
        {ad.isActive ? "إيقاف مؤقت" : "استئناف"}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={remove}
        className={`${action} text-red-700`}
      >
        حذف
      </button>

      {error && (
        <span role="alert" className="text-sm text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
