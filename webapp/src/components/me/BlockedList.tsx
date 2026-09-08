// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";

/**
 * The block list.
 *
 * Mirrored to `users/{phone}/blocked` so it follows the account to a new
 * device, which is the reason it is in Firestore at all — the app keeps the
 * working copy in device storage and this is the copy that survives a reinstall.
 *
 * Unblocking is a first-class action: the rules keep `allow delete` open for
 * the owner precisely so a block is never a one-way door.
 */
export function BlockedList({
  phone,
  initial,
}: {
  phone: string;
  initial: string[];
}) {
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function unblock(blocked: string) {
    setBusy(blocked);
    setError(null);
    try {
      await deleteDoc(doc(db, "users", phone, "blocked", blocked));
      setRows((r) => r.filter((x) => x !== blocked));
    } catch {
      setError("تعذر إلغاء الحظر، برجاء المحاولة مرة أخرى");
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
      <ul className="flex flex-col gap-3">
        {rows.map((b) => (
          <li key={b} className="card flex items-center justify-between gap-4 p-5">
            <span dir="ltr" className="tabular-nums">
              {b}
            </span>
            <button
              type="button"
              disabled={busy === b}
              onClick={() => unblock(b)}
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
