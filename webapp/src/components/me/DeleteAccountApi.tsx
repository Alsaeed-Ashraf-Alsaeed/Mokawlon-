// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «حذف الحساب» on a build for the new backend (W-11a): DeleteAccount's section
 * and typed confirmation, then the app's code step — BG sends a code by
 * WhatsApp to the account's own login number, and B6 deletes with it. What each
 * answer means is decided in `lib/models/accountDeletion.ts`; this draws it.
 *
 * Once B6 answers, the account's every sign-in is over and the API has cleared
 * this browser's cookies, so the page signs nothing out itself — the app's
 * `signOutThisDevice(askTheApi: false)` — it tells the gates the mark is gone
 * and goes home. While BG or B6 is out the section offers no way back: a
 * delete left behind still lands, and nobody would be told it had.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteMyAccount, requestDeleteCode } from "@/lib/api/me";
import { CODE_LENGTH, DELETE_COPY, codeAsked, deletionAnswered, isDeleteCode } from "@/lib/models/accountDeletion";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";
import { SIGNED_IN_MARK, markMayHaveChanged } from "@/lib/auth/signedInMark";
import { keepDigits } from "@/lib/digits";

/** Typed to confirm, as the Firebase half asks, so the first step cannot be reached by a mis-tap. */
const CONFIRM_WORD = "حذف";

type Stage = "idle" | "asking" | "code";

export function DeleteAccountApi() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("idle");
  const [typed, setTyped] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function reset() {
    setStage("idle");
    setTyped("");
    setCode("");
    setError(null);
    setNote(null);
  }

  /** BG, from the confirmation (the first code) or the code step (another). */
  async function askCode(again: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const out = codeAsked(await requestDeleteCode());
      if (!out.ok) {
        setError(out.message);
        return;
      }
      setCode("");
      setStage("code");
      if (again) setNote(DELETE_COPY.resent);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || !isDeleteCode(code)) return;
    setBusy(true);
    setError(null);
    setNote(null);
    const out = deletionAnswered(await deleteMyAccount(code));
    if (!out.ok) {
      setError(out.message);
      setBusy(false);
      return;
    }
    // The account is gone from this browser too: its offer drafts with it (the app's resetToGuest → QuoteDrafts.forgetAll).
    await forgetOnSignOut();
    // Belt and braces, as «خروج»'s: the API cleared the mark with the other cookies.
    document.cookie = `${SIGNED_IN_MARK}=; Max-Age=0; path=/`;
    markMayHaveChanged();
    router.replace("/");
    router.refresh();
  }

  if (stage === "idle") {
    return (
      <section className="card p-6">
        <h2 className="text-h3 font-bold text-red-700">{DELETE_COPY.title}</h2>
        <p className="mt-1 text-sm text-ink-muted">{DELETE_COPY.lede}</p>
        <button
          type="button"
          onClick={() => setStage("asking")}
          className="mt-4 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700"
        >
          {DELETE_COPY.title}
        </button>
      </section>
    );
  }

  return (
    <section className="card p-6">
      <h2 className="text-h3 font-bold text-red-700">{DELETE_COPY.title}</h2>
      {stage === "asking" ? (
        <>
          <p className="mt-2 text-sm">{DELETE_COPY.confirm}</p>
          <label className="mt-4 block text-sm">
            اكتب «{CONFIRM_WORD}» للتأكيد
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={busy}
              className="mt-1 w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none focus:border-accent"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || typed.trim() !== CONFIRM_WORD}
              onClick={() => askCode(false)}
              className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "…" : DELETE_COPY.title}
            </button>
            <button type="button" disabled={busy} onClick={reset} className="rounded-xl border border-line px-4 py-2.5 text-sm">
              {DELETE_COPY.cancel}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm">{DELETE_COPY.codeSent}</p>
          <label className="mt-4 block text-sm">
            {DELETE_COPY.codeLabel}
            <input
              value={code}
              onChange={(e) => setCode(keepDigits(e.target.value).slice(0, CODE_LENGTH))}
              disabled={busy}
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              maxLength={CODE_LENGTH}
              className="mt-1 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-center tracking-[0.5em] outline-none focus:border-accent"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !isDeleteCode(code)}
              onClick={remove}
              className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "…" : DELETE_COPY.deleteNow}
            </button>
            <button type="button" disabled={busy} onClick={() => askCode(true)} className="rounded-xl border border-line px-4 py-2.5 text-sm">
              {DELETE_COPY.resend}
            </button>
            <button type="button" disabled={busy} onClick={reset} className="rounded-xl border border-line px-4 py-2.5 text-sm">
              {DELETE_COPY.cancel}
            </button>
          </div>
        </>
      )}
      {note && <p role="status" className="mt-2 text-sm text-ink-muted">{note}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
