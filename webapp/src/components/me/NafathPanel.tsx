"use client";
// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Starting a verification through النفاذ الوطني الموحد.
 *
 * The button does one thing: ask the server for a URL and go there. It never
 * decides anything — not whether the feature is on, not which provider runs,
 * not whether this account already holds a badge. A client that could decide
 * any of that could grant itself the flag that lets it publish a regulated
 * property advertisement.
 *
 * So every refusal below is the server's, rendered in Arabic. The Dart half is
 * `nafath_page.dart` and the two must say the same words.
 */
import { useEffect, useState } from "react";
import { getFunctions, httpsCallable, type FunctionsError } from "firebase/functions";
import { firebaseApp } from "@/lib/firebase/client";
import {
  isNafathFailure,
  markNafathCookie,
  nafathCopy,
  nafathMessage,
  startFailureCode,
  type NafathGate,
} from "@/lib/nafath";


/** Matches `TRIGGER_REGION` in `backend/functions/index.js`. */
const REGION = "us-central1";

export function NafathPanel({
  verified,
  verifiedAt,
  gate,
  outcome,
}: {
  verified: boolean;
  verifiedAt: string;
  gate: NafathGate;
  /** `?nafath=` from the callback's redirect, if we have just come back. */
  outcome?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const copy = nafathCopy(gate);

  // This page is where the truth arrives — the callback redirects here. The
  // header's dot is driven by a cookie written at sign-in, so without this a
  // user who just verified would keep the dot for the next fortnight.
  useEffect(() => { markNafathCookie(verified); }, [verified]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const call = httpsCallable<Record<string, never>, { authorizeUrl: string }>(
        getFunctions(firebaseApp, REGION),
        "nafathStart",
      );
      const { data } = await call({});
      if (!data?.authorizeUrl) throw new Error("no_url");
      // A full navigation, not a popup: Nafath is a redirect flow and a popup
      // is the thing mobile browsers block.
      window.location.assign(data.authorizeUrl);
    } catch (e) {
      const err = e as FunctionsError;
      setError(nafathMessage(startFailureCode(err)));
      setBusy(false);
    }
  }

  if (verified) {
    return (
      <div className="card border-accent/30 bg-accent/5 p-5">
        <p className="font-semibold text-accent">هويتك موثقة عبر النفاذ الوطني</p>
        {verifiedAt && (
          <p className="mt-1 text-sm text-ink-faint">
            بتاريخ {verifiedAt.split(" ")[0]}
          </p>
        )}
        <p className="mt-3 text-sm leading-7 text-ink-muted">
          لا نعرض رقم الهوية في أي صفحة، ولا يمكن لأي حساب — بما في ذلك حسابك —
          قراءته. المحفوظ لدينا هو أن الهيئة أكدت هويتك، لا الرقم نفسه.
        </p>
      </div>
    );
  }

  return (
    <div className="card p-5">
      <p className="font-semibold text-ink">{copy.title}</p>
      <p className="mt-2 text-sm leading-7 text-ink-muted">{copy.body}</p>

      {/* «إلغاء» is a choice, not a fault. Drawing it in red would be the
          product reporting a failure at the moment it did what it was told. */}
      {outcome && outcome !== "ok" && (
        <p
          className={
            isNafathFailure(outcome)
              ? "mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger"
              : "mt-4 rounded-xl bg-ink/5 px-4 py-3 text-sm text-ink-muted"
          }
        >
          {nafathMessage(outcome)}
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="btn btn-primary mt-5"
      >
        {busy ? "جارٍ التحويل…" : copy.cta}
      </button>

      <p className="mt-4 text-xs leading-6 text-ink-faint">
        سيتم تحويلك إلى النفاذ الوطني الموحد لتأكيد هويتك، ثم تعود إلى هنا. لا
        نحتفظ برقم هويتك في أي صفحة عامة.
      </p>
    </div>
  );
}
