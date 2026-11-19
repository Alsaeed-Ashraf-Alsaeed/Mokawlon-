"use client";
// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import {
  isNafathFailure,
  markNafathCookie,
  nafathCopy,
  nafathMessage,
  type NafathGate,
} from "@/lib/nafath";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { loadNafathEngine } from "./nafath/nafathChoice";
import type { Started } from "./nafath/nafathEngine";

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
  // Not in a build for the new backend (W-3d): the header reads that cookie only in a Firebase build (AccountMenu), and
  // the API's sign-out does not clear it, so written there it would outlive the sign-out into the next account's.
  useEffect(() => { if (builtSignIn !== "api") markNafathCookie(verified); }, [verified]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    // The build's engine (W-3d, `nafath/nafathChoice.ts`): nafathStart, in the Firebase build that draws this panel.
    const out: Started = await loadNafathEngine().then(
      (engine) => engine.start(),
      () => ({ ok: false, code: "start_failed" }),
    );
    if (out.ok) {
      // A full navigation, not a popup: Nafath is a redirect flow and a popup
      // is the thing mobile browsers block.
      window.location.assign(out.authorizeUrl);
      return;
    }
    setError(out.message ?? nafathMessage(out.code));
    setBusy(false);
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
          product reporting a failure at the moment it did what it was told.
          And `ok` is no sentence, on either build: the badge says it. On
          Firebase the callback writes the badge before it sends `ok`, so the
          page it lands on is the verified one, which draws no outcome; on the
          new backend T2 sends `ok` before the worker binds the identity
          (0293), which may yet refuse it as another account's, so a sentence
          here would tell that person they were verified (rev2, P-10). */}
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
