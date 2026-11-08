// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { uploadStageEvidence, type DocumentBytes } from "@/lib/api/uploads";
import type { ApiError, ApiResult } from "@/lib/api/client";
import { photoMessage } from "@/lib/api/messages";
import { fullOnlyPhoto } from "@/lib/photoLadder";
import { MAX_NOTE, MAX_STAGE_PHOTOS } from "@/lib/models/projectPlan";

/** The app's words for the two moves that make a claim the other side may dispute (project_plan_page.dart's
 *  _StageNotePrompt): the contractor's submission, and the customer's send-back. */
export const SUBMIT_TITLE = "ماذا أنجزت؟";
export const SUBMIT_LEDE = "اكتب سطرًا عما تم إنجازه. سيظهر للعميل مع المرحلة، ويبقى مسجلًا للطرفين.";
export const SEND_BACK_TITLE = "ما الذي ينقص؟";
export const SEND_BACK_LEDE = "وضّح للمقاول سبب إعادة المرحلة للتنفيذ. سيظهر له مع المرحلة.";
export const NOTE_HINT = "اختياري";
/** The submission's photographs (_StageEvidencePrompt), and the button that files it. */
export const EVIDENCE_TITLE = "صور الإنجاز";
export const EVIDENCE_LEDE = "اختياري — صورة واحدة تغني العميل عن السؤال، وتبقى مرفقة بالمرحلة بعد اعتمادها";
export const SUBMIT_LABEL = "تأكيد الإنجاز";
/** The app picker's own button (site_photos.dart, SitePhotoPicker). */
export const ADD_PHOTO = "أضف صورة";
export const SEND_BACK_LABEL = "متابعة";

/** The types `fullOnlyPhoto` turns into a photo, as the chat's picker offers them: a GIF is refused there. */
const EVIDENCE_TYPES = "image/jpeg,image/png,image/webp";

/** One evidence photograph uploaded: the id E5 attaches, and the bytes drawn as its preview (a private object has no
 *  address of its own until it is attached). */
export interface Evidence {
  id: string;
  full: Blob;
}

/**
 * Picked files, each made one size (`fullOnlyPhoto`) and uploaded as `stage_evidence`, in order, up to `room` of them:
 * what went up, and the first refusal in the photo's words (`photoMessage`), after which nothing more is sent.
 */
export async function uploadEvidence(
  files: readonly Blob[],
  room: number,
  upload: (photo: DocumentBytes) => Promise<ApiResult<{ id: string }>> = uploadStageEvidence,
  shrink: typeof fullOnlyPhoto = fullOnlyPhoto,
): Promise<{ added: Evidence[]; error: string | null }> {
  const added: Evidence[] = [];
  for (const file of files.slice(0, Math.max(0, room))) {
    const photo = await shrink(file);
    if (!photo.ok) return { added, error: photoMessage({ code: photo.code }) };
    const up = await upload({ contentType: photo.contentType, full: photo.full });
    if (!up.ok) return { added, error: photoMessage(up.error as ApiError) };
    added.push({ id: up.data.id, full: photo.full });
  }
  return { added, error: null };
}

/**
 * The note — and, for a submission on the new backend, the photographs — a move carries, asked before it is made, as
 * the app asks in its two dialogs: «ماذا أنجزت؟» then «صور الإنجاز» for «تم إنجاز المرحلة», «ما الذي ينقص؟» for
 * «لم تكتمل بعد». Both are optional: an empty note and no photograph is a real answer ("continue without"), and only
 * «إلغاء» cancels the move. Nothing is filed while a photograph is still going up.
 */
export function StageStepForm({
  submitting,
  uploads,
  busy,
  onCancel,
  onConfirm,
}: {
  /** The contractor's submission; otherwise the customer's send-back. */
  submitting: boolean;
  /** Whether the submission attaches photographs here (the new backend's E5: checked uploads). */
  uploads: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (step: { note: string; uploads: string[] }) => void;
}) {
  const [note, setNote] = useState("");
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Every preview address made, revoked when the form goes: a picked photograph's bytes are not kept past it.
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function pick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setSending(true);
    setError(null);
    try {
      const { added, error: refused } = await uploadEvidence([...files], MAX_STAGE_PHOTOS - evidence.length);
      const shown: Record<string, string> = {};
      for (const e of added) {
        shown[e.id] = URL.createObjectURL(e.full);
        made.current.push(shown[e.id]);
      }
      setPreviews((p) => ({ ...p, ...shown }));
      setEvidence((now) => [...now, ...added].slice(0, MAX_STAGE_PHOTOS));
      setError(refused);
    } catch {
      setError(photoMessage({ code: "upload_failed" }));
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || sending) return;
        onConfirm({ note: note.trim(), uploads: submitting && uploads ? evidence.map((x) => x.id) : [] });
      }}
    >
      <h3 className="font-bold">{submitting ? SUBMIT_TITLE : SEND_BACK_TITLE}</h3>
      <p className="text-sm text-ink-muted">{submitting ? SUBMIT_LEDE : SEND_BACK_LEDE}</p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={MAX_NOTE}
        placeholder={NOTE_HINT}
        aria-label={submitting ? SUBMIT_TITLE : SEND_BACK_TITLE}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
      />
      {submitting && uploads && (
        <div className="flex flex-col gap-2">
          <span className="font-semibold">{EVIDENCE_TITLE}</span>
          <span className="text-sm text-ink-muted">{EVIDENCE_LEDE}</span>
          {evidence.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {evidence.map((x) => (
                <li key={x.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previews[x.id]} alt="صورة إنجاز المرحلة" className="size-20 rounded-lg object-cover" />
                  <button
                    type="button"
                    disabled={busy || sending}
                    onClick={() => setEvidence((now) => now.filter((y) => y.id !== x.id))}
                    className="absolute -top-2 -left-2 grid size-6 place-items-center rounded-full bg-ink text-xs text-white disabled:opacity-60"
                    aria-label="حذف الصورة"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {evidence.length < MAX_STAGE_PHOTOS && (
            <label className="self-start cursor-pointer rounded-pill border border-line px-4 py-2 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
              {sending ? "..." : ADD_PHOTO}
              <input
                type="file"
                accept={EVIDENCE_TYPES}
                multiple
                className="sr-only"
                disabled={busy || sending}
                onChange={(e) => {
                  void pick(e.target.files);
                  // Cleared so the same file, picked again after a failure, fires `change` again.
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || sending} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
          {busy ? "..." : submitting ? SUBMIT_LABEL : SEND_BACK_LABEL}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-pill border border-line px-3 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
