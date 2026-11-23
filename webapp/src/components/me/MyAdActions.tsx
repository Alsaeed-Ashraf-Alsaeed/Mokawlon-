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
  DELETE_FAILED, MY_AD_DELETE, MY_AD_RENEW, RENEW_FAILED, TOGGLE_FAILED, type MyAdRow,
} from "./myAdEngine";
import { requireNafath } from "@/components/me/nafath/requireNafath";

export function MyAdActions({ ad }: { ad: MyAdRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  /** Which question is open: «حذف»'s, «إعادة النشر»'s, or none. */
  const [asking, setAsking] = useState<"delete" | "renew" | null>(null);
  const close = () => setAsking(null);

  async function setActive(isActive: boolean) {
    // Switched back on, it is shown again: Nafath first (requireNafath; 0498). A pause is never asked.
    if (isActive && !(await requireNafath())) return;
    setBusy(true);
    try {
      // A refusal in the app's alert toast, as its `_togglePause` answers one (showAlertToast), never a line under the row.
      const done = await (await loadMyAdEngine()).setActive(ad.id, isActive);
      if (done.ok) router.refresh();
      else {
        sayAlert(done.message);
        if (done.reload) router.refresh();
      }
    } catch {
      sayAlert(TOGGLE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function renew() {
    // A renewal publishes it again: Nafath first (requireNafath; 0498), after «إعادة النشر» is confirmed.
    if (!(await requireNafath())) return;
    setBusy(true);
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

  // The app's `_ownerControls` row: «حذف» then «تعديل» at its start, and at its end «إعادة النشر» on an approved run
  // that has ended, else the switch on an approved one; each the app's `_small`, an outlined pill with its icon, and
  // every one of them held while one is on its way (`busy ? null`). A phone's finger gets 44px; the 36px pill from sm up.
  const pill =
    "inline-flex min-h-9 max-sm:min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-[transform,scale,background-color,border-color,opacity] duration-fast active:scale-[0.97] disabled:opacity-40";
  const go = "ms-auto border-accent/40 text-accent hover:border-accent/70 hover:bg-accent-soft";
  return (
    <div data-ad-row="" className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => setAsking("delete")}
        className={`${pill} border-danger/40 text-danger hover:border-danger/70 hover:bg-danger/[0.06]`}
      >
        <Glyph d="M5 7h14M10 11v6M14 11v6M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7M9.5 7V4.8h5V7" />
        حذف
      </button>
      <Link
        href={`/me/ads/new?edit=${encodeURIComponent(ad.id)}`}
        aria-disabled={busy || undefined}
        className={`${pill} border-line text-ink-muted hover:border-accent/50 hover:text-ink ${busy ? "pointer-events-none opacity-40" : ""}`}
      >
        <Glyph d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3" />
        تعديل
      </Link>
      {ad.approved && ad.ended && ad.renewable && (
        <button type="button" disabled={busy} onClick={() => setAsking("renew")} className={`${pill} ${go}`}>
          <Glyph d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" />
          إعادة النشر
        </button>
      )}
      {ad.approved && !ad.ended && (
        <button type="button" disabled={busy} onClick={() => setActive(!ad.isActive)} className={`${pill} ${go}`}>
          <Glyph d={ad.isActive ? PAUSE : PLAY} />
          {ad.isActive ? "إيقاف مؤقت" : "تشغيل"}
        </button>
      )}
      {askFirst({ open: asking === "delete", words: MY_AD_DELETE, onConfirm: () => void remove(), onClose: close })}
      {ad.approved && ad.ended && ad.renewable &&
        askFirst({ open: asking === "renew", words: MY_AD_RENEW, tone: "default", onConfirm: () => void renew(), onClose: close })}
    </div>
  );
}

/** The app's pause_circle_outline and play_circle_outline. */
const PAUSE = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 9.5v5M14 9.5v5";
const PLAY = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10.5 9v6l4.5-3z";

function Glyph({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={d} />
    </svg>
  );
}
