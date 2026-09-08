// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The web heart — mirrors the app's `SavePropertyButton` into the same
 * `users/{me}/savedProperties/{propertyId}` shortlist (timestamp-only doc,
 * bare listing id: the collection is top-level). Signed-out visitors see
 * nothing rather than a heart that scolds them; the app's device-local
 * guest shortlist has no web equivalent to promise.
 */
import { useEffect, useState } from "react";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import { riyadhStamp } from "@/lib/models/askedService";

export function SavePropertyToggleLive({ propertyId }: { propertyId: string }) {
  const { phone } = useSession();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!phone || !propertyId) return;
    let cancelled = false;
    getDoc(doc(db, "users", phone, "savedProperties", propertyId))
      .then((snap) => {
        if (!cancelled) setSaved(snap.exists());
      })
      .catch(() => {
        if (!cancelled) setSaved(false);
      });
    return () => {
      cancelled = true;
    };
  }, [phone, propertyId]);

  if (!phone || saved === null) return null;

  async function toggle() {
    if (!phone) return;
    setBusy(true);
    const ref = doc(db, "users", phone, "savedProperties", propertyId);
    try {
      if (saved) {
        await deleteDoc(ref);
        setSaved(false);
      } else {
        await setDoc(ref, { savedAt: riyadhStamp() });
        setSaved(true);
      }
    } catch {
      // A failed save is not worth an error surface on somebody's listing.
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      title={saved ? "إزالة من المفضلة" : "حفظ في المفضلة"}
      className={`btn flex-1 border text-sm ${
        saved
          ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
          : "border-line bg-card text-ink-muted hover:border-accent/40 hover:text-accent"
      }`}
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={saved ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.6l.8.8.8-.8A4.7 4.7 0 0 1 19.4 13z" />
      </svg>
      {saved ? "محفوظ" : "حفظ"}
    </button>
  );
}
