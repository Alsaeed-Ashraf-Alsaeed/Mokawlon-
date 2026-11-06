// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A contractor's verification request on the new backend (VERIFY-API), as the app's API build draws it: the status
 * card (verified_badge.dart's VerificationStatusCard) and, from its button, the form (verification_page.dart), in the
 * app's words (`@/lib/models/verification`). The request goes as `sendVerification` sends it.
 *
 * Offered only while a request may be sent — none yet, or the last refused. P1 refuses a verified account too (0359),
 * and would replace a pending request, which this form does not offer. A form loaded before a verdict landed elsewhere
 * still reaches that refusal: the card turns to verified and says so. A rejected answer from P1 (the server's own number check) is a sent request: its note is the
 * form's error and the card turns to it. Anything else sent is pending, and the card says so.
 *
 * The picked photo is previewed from the browser's own copy; what goes is the full size re-encoded, never the file.
 */
import { useEffect, useRef, useState } from "react";
import { keepDigits } from "@/lib/digits";
import {
  COPY, DOCUMENTS, DOCUMENT_HINT, DOCUMENT_LABEL, MAX_FREELANCE_LENGTH, STATUS_TEXT, canSubmit, statusHeading,
  type VerificationDocument, type VerificationStatus,
} from "@/lib/models/verification";
import { sendVerification } from "./apiVerificationEngine";

export function ApiVerificationForm({ status: initial, note: initialNote }: { status: VerificationStatus; note: string }) {
  const [status, setStatus] = useState(initial);
  const [note, setNote] = useState(initialNote);
  const [open, setOpen] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const [kind, setKind] = useState<VerificationDocument>("commercialRegistration");
  const [number, setNumber] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function submit() {
    setBusy(true);
    setError(null);
    const r = await sendVerification({ document: kind, number, photo });
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setStatus(r.status);
    setNote(r.note);
    if (r.status === "rejected") {
      setError(r.note);
      return;
    }
    setOpen(false);
    setTold(r.notice ?? COPY.sent);
  }

  const offered = canSubmit(status);
  return (
    <div className="flex flex-col gap-5">
      <section className="card p-6">
        <p className="font-semibold">{statusHeading(status)}</p>
        <p className="mt-2 text-sm text-ink-muted">{STATUS_TEXT[status]}</p>
        {status === "rejected" && note && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50/70 p-3 text-sm">{note}</p>
        )}
        {told && (
          <p role="status" className="mt-3 text-sm font-semibold text-accent">
            {told}
          </p>
        )}
        {offered && !open && (
          <button type="button" onClick={() => setOpen(true)} className="btn btn-primary mt-4 w-full sm:w-auto">
            {status === "rejected" ? COPY.resend : COPY.verify}
          </button>
        )}
      </section>

      {offered && open && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submit();
          }}
          className="card flex flex-col gap-4 p-6"
        >
          <div>
            <span className="mb-2 block font-semibold">{COPY.documentLabel}</span>
            <div className="flex flex-wrap gap-2">
              {DOCUMENTS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setKind(d);
                    setError(null);
                  }}
                  aria-pressed={kind === d}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-fast ${
                    kind === d ? "border-accent bg-tint text-accent" : "border-line text-ink-muted"
                  }`}
                >
                  {DOCUMENT_LABEL[d]}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block font-semibold">{COPY.numberLabel}</span>
            <input
              value={number}
              onChange={(e) => {
                setNumber(keepDigits(e.target.value).slice(0, MAX_FREELANCE_LENGTH));
                setError(null);
              }}
              placeholder={DOCUMENT_HINT[kind]}
              inputMode="numeric"
              dir="ltr"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums placeholder:text-end"
            />
          </label>

          <div>
            <span className="mb-1.5 block font-semibold">{COPY.photoLabel}</span>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                e.target.value = "";
                if (!picked) return;
                setPhoto(picked);
                setPreview(URL.createObjectURL(picked));
                setError(null);
              }}
            />
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element -- the browser's own copy of the pick, never served
              <img src={preview} alt="" className="mb-3 max-h-56 w-full rounded-xl border border-line object-contain" />
            )}
            <button type="button" onClick={() => picker.current?.click()} className="btn btn-quiet w-full">
              {photo ? COPY.change : COPY.attach}
            </button>
            <span className="mt-1.5 block text-xs text-ink-faint">{COPY.caption}</span>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary w-full">
            {COPY.submit}
          </button>
          <p className="text-xs leading-relaxed text-ink-faint">{COPY.notVerification}</p>
        </form>
      )}
    </div>
  );
}
