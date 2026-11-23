// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «حذف الحساب» on the site.
 *
 * The app has had this since Guideline 5.1.1(v) required it — `profile_page`
 * calls `FunctionsApi.deleteAccount` — and the site had nothing: someone who
 * signed up in a browser, and may never have installed the app, could not
 * delete what they had created. Under the PDPL that is not a parity nicety,
 * it is the erasure right with no door on one of the two front ends.
 *
 * ## Why it calls in a loop
 *
 * `deleteAccount` sweeps a subtree, several collection groups and a Storage
 * prefix, and it has a deadline: rather than being killed part-way and leaving
 * an account that cannot be used and cannot be finished, it returns a PARTIAL
 * result and expects to be called again. `done: true` is the only answer that
 * means anything is over. Twenty-five rounds is the same ceiling
 * `FunctionsApi.deleteAccount` uses, for the same reason.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "@/lib/firebase/client";
import { signOut } from "@/lib/auth/session";
import { forgetOnSignOut } from "@/lib/auth/forgetOnSignOut";

/** Matches `TRIGGER_REGION` in `backend/functions/index.js`. */
const REGION = "us-central1";

/** The same ceiling the app uses. */
const MAX_ROUNDS = 25;

/** Typed to confirm, so the button cannot be reached by a mis-tap. */
const CONFIRM_WORD = "حذف";

export function DeleteAccount() {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy || typed.trim() !== CONFIRM_WORD) return;
    setBusy(true);
    setError(null);
    try {
      const call = httpsCallable<Record<string, never>, { done?: boolean }>(
        getFunctions(firebaseApp, REGION),
        "deleteAccount",
      );

      let done = false;
      for (let round = 0; round < MAX_ROUNDS && !done; round++) {
        const result = await call();
        done = result.data?.done === true;
      }
      if (!done) {
        // Everything the rounds did delete is gone, so this is "not finished",
        // not "nothing happened" — and saying so is what stops someone
        // assuming their data is still intact.
        setError(
          "تم حذف جزء من بياناتك ولم تكتمل العملية. أعد المحاولة لإتمام الحذف.",
        );
        setBusy(false);
        return;
      }

      // The account is gone; the session cookie and the Firebase user are not,
      // until this runs. Leaving them would put the browser in a signed-in
      // state for a uid no document answers to.
      await signOut();
      // Its offer drafts too: nothing of this account stays in the browser (the app's resetToGuest → QuoteDrafts.forgetAll).
      await forgetOnSignOut();
      router.replace("/");
      router.refresh();
    } catch {
      setError("تعذر حذف الحساب، برجاء المحاولة مرة أخرى");
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <section className="card p-6">
        <h2 className="text-h3 font-bold text-red-700">حذف الحساب</h2>
        <p className="mt-1 text-sm text-ink-muted">
          حذف نهائي لا يمكن التراجع عنه.
        </p>
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="mt-4 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700"
        >
          حذف الحساب
        </button>
      </section>
    );
  }

  return (
    <section className="card p-6">
      <h2 className="text-h3 font-bold text-red-700">حذف الحساب</h2>
      {/* The app's wording, so the same decision reads the same on both. */}
      <p className="mt-2 text-sm">
        هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك
        ولا يمكن التراجع عن هذه الخطوة.
      </p>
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
          onClick={remove}
          className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "جارٍ الحذف…" : "حذف الحساب نهائيا"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setAsking(false);
            setTyped("");
          }}
          className="rounded-xl border border-line px-4 py-2.5 text-sm"
        >
          إلغاء
        </button>
      </div>
      {busy && (
        <p className="mt-2 text-sm text-ink-muted">
          قد تستغرق العملية دقيقة. لا تغلق الصفحة.
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
