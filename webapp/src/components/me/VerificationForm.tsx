// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { ACCEPTED, uploadVerificationDoc } from "@/lib/uploadImage";
import { VERIFICATION_LABEL, type VerificationStatus } from "@/lib/models/user";
import { riyadhStamp } from "@/lib/models/askedService";
import { keepDigits } from "@/lib/digits";

type DocKind = "commercialRegistration" | "freelanceCertificate";

const DOC_LABEL: Record<DocKind, string> = {
  commercialRegistration: "السجل التجاري",
  freelanceCertificate: "وثيقة العمل الحر",
};

/**
 * Submitting documents for verification.
 *
 * Two things about this are unlike every other form on the site.
 *
 * **The document is not public.** It uploads to
 * `verificationDocs/{phone}/…`, a prefix `storage.rules` restricts to
 * signed-in readers, and the Firestore document stores the returned **path**
 * rather than a download URL — a download URL carries a token that bypasses
 * that rule entirely. These are commercial registration papers; a
 * world-readable copy would be a public list of every contractor's business
 * identity, keyed by phone.
 *
 * **A client may only ever ask.** `status` is pinned to `'pending'` and the
 * badge itself (`verificationStatus` on the user document) is server-owned —
 * `onVerificationRequestDecided` writes it after a moderator decides. That
 * asymmetry is the whole feature: a trust signal a client can set is not a
 * trust signal.
 */
export function VerificationForm({
  phone,
  name,
  status,
  note,
}: {
  phone: string;
  name: string;
  status: VerificationStatus;
  note: string;
}) {
  const [kind, setKind] = useState<DocKind>("commercialRegistration");
  const [number, setNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // `canSubmit` on the enum: unverified or rejected. Pending means it is
  // already in the queue, and verified means there is nothing to ask for.
  const canSubmit = status === "unverified" || status === "rejected";

  async function submit() {
    if (!number.trim()) {
      setError("برجاء إدخال رقم الوثيقة");
      return;
    }
    if (!file) {
      setError("برجاء إرفاق صورة الوثيقة");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { path } = await uploadVerificationDoc(file, phone);
      await setDoc(doc(db, "verificationRequests", phone), {
        contractorPhone: phone,
        contractorName: name || "مقاول",
        document: kind,
        documentNumber: number.trim(),
        submittedAt: riyadhStamp(),
        // A storage path, never a download URL — see the note above.
        documentPath: path,
        // A client may only ever ask; the trigger decides.
        status: "pending",
      },
      // Merged, and that is load-bearing for a RESUBMISSION after a rejection
      // — the same fix as `submitVerification` in `users_firestore.dart` (the app's Firebase build, removed in API-ONLY f4894927).
      //
      // The trigger mirrors its findings onto this document, and a moderator's
      // verdict adds `decidedBy`, `decidedAt` and `note`. A non-merging write
      // dropped all of them, and a dropped key counts as a changed one, so
      // `affectedKeys().hasOnly([the seven submission fields])` in
      // `firestore.rules` refused it. A rejected contractor could never submit
      // again, on either platform.
      { merge: true });
      setSent(true);
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "permission-denied"
          ? "تعذر الإرسال: تأكد من أنك مسجل الدخول بهذا الرقم"
          : "تعذر الإرسال، برجاء المحاولة مرة أخرى",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent || status === "pending") {
    return (
      <div className="card p-8 text-center">
        <p className="font-semibold">{VERIFICATION_LABEL.pending}</p>
        <p className="mt-2 text-sm text-ink-muted">
          استلمنا وثيقتك وسيتم مراجعتها. ستظهر علامة التوثيق على ملفك بعد الاعتماد.
        </p>
      </div>
    );
  }

  if (status === "verified") {
    return (
      <div className="card p-8 text-center">
        <p className="font-semibold text-accent">{VERIFICATION_LABEL.verified}</p>
        <p className="mt-2 text-sm text-ink-muted">
          حسابك موثق وتظهر العلامة على ملفك العام.
        </p>
      </div>
    );
  }

  return (
    /* A real <form> so Enter and the mobile keyboard's Go key submit. Every
     * form on this site was a stack of type="button" controls until this was
     * fixed; ChatRoom was the only one that already used one. */
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        void submit();
      }}
      className="flex flex-col gap-5"
    >
      {status === "rejected" && (
        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-5">
          <p className="font-semibold">{VERIFICATION_LABEL.rejected}</p>
          {note && <p className="mt-1 text-sm text-ink-muted">{note}</p>}
          <p className="mt-1 text-sm text-ink-faint">يمكنك التعديل وإعادة الإرسال.</p>
        </div>
      )}

      <section className="card p-6">
        <span className="mb-2 block font-semibold">نوع الوثيقة</span>
        <div className="flex flex-col gap-2">
          {(Object.keys(DOC_LABEL) as DocKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`rounded-card border px-4 py-3 text-start text-sm font-medium transition-colors duration-fast ${
                kind === k ? "border-accent bg-tint text-accent" : "border-line text-ink-muted"
              }`}
            >
              {DOC_LABEL[k]}
            </button>
          ))}
        </div>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">رقم الوثيقة</span>
          <input
            value={number}
            onChange={(e) => setNumber(keepDigits(e.target.value))}
            inputMode="numeric"
            dir="ltr"
            maxLength={40}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums"
          />
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-medium">صورة الوثيقة</span>
          <input
            type="file"
            accept={ACCEPTED}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:me-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-accent-soft file:px-5 file:py-2.5 file:font-semibold file:text-accent hover:file:bg-tint"
          />
          <span className="mt-1 block text-xs text-ink-faint">
            لا تُعرض هذه الصورة لأحد غير فريق المراجعة.
          </span>
        </label>
      </section>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !canSubmit}
        className="btn btn-primary disabled:opacity-60"
      >
        {busy ? "..." : "إرسال للمراجعة"}
      </button>
    </form>
  );
}
