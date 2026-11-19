// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { loadBlockedEngine } from "./blockedChoice";
import { UNBLOCK_FAILED, type BlockedRow } from "./blockedEngine";

/**
 * The block list.
 *
 * Unblocking is a first-class action, so a block is never a one-way door. What an unblock writes is the build's
 * engine's (`./blockedChoice`): Firebase's mirror document under `users/{phone}/blocked`, which follows the account to
 * a new device, or the new backend's M3. Each row is the account as the build names it: a number in Firebase's, a
 * name in the new backend's, whose API answers no number (W-2e).
 */
export function BlockedList({
  owner,
  initial,
}: {
  /** The signed-in number, for Firebase's document path; empty in a build for the new backend, which sends none. */
  owner: string;
  initial: BlockedRow[];
}) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function unblock(id: string) {
    setBusy(id);
    setError(null);
    try {
      const engine = await loadBlockedEngine();
      const done = await engine.unblock(owner, id);
      if (done.ok) setRows((r) => r.filter((x) => x.id !== id));
      else setError(done.message);
    } catch {
      setError(UNBLOCK_FAILED);
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-6 py-12 text-center text-ink-faint">
        لا توجد حسابات محظورة
      </p>
    );
  }

  return (
    <>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="stagger-in flex flex-col gap-3">
        {rows.map((b) => (
          <li key={b.id} className="card flex items-center justify-between gap-4 p-5">
            {/* The label may be a poster's own text — an advert's title, a request's words, a link among them — up to
                two hundred characters with no space (rev11's FR15, RBC-b). <body>'s overflow-wrap: anywhere
                (globals.css, WRAP-SET) is what breaks it, so the row keeps its width and the button its place: with
                this span's classes taken out and that rule kept, the list overflows 0px (rev11's FR21). They repeat
                the rule here as a pin against an ancestor that narrows it. Whole string literals: Tailwind takes a class from source
                text, and one that runs into a template's `${` is not taken, so its rule is never built (FR15's re-run). */}
            <span dir={b.ltr ? "ltr" : undefined} className={b.ltr ? "min-w-0 wrap-anywhere tabular-nums" : "min-w-0 wrap-anywhere"}>
              {b.label}
            </span>
            <button
              type="button"
              disabled={busy === b.id}
              onClick={() => unblock(b.id)}
              className="btn btn-quiet shrink-0 px-4 py-2 text-sm disabled:opacity-60"
            >
              إلغاء الحظر
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
