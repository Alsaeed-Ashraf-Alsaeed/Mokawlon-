// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BusyLabel } from "@/components/Busy";
import { ACCEPTED } from "@/lib/imageAccept";
import { apiMessage, photoMessage } from "@/lib/api/messages";
import { photoToSend, PROJECT_PHOTOS_MAX, setProjectPhotos } from "@/lib/api/portfolio";
import { uploadPhoto } from "@/lib/api/uploads";
import { ladderPhoto } from "@/lib/photoLadder";
import { safeImageUrl } from "@/lib/safe";

/** One picture of the project as the owner's list reads it (core's readPortfolio `gallery`): `uploadId` null is the migration's. */
export type GalleryPhoto = { uploadId: string | null; url: string };

/** The site's words for editing a project's pictures (GALLERY-EDIT; sent to the app's lane for the same sheet). */
export const EDIT_PHOTOS_COPY = {
  open: "تعديل الصور",
  cover: "الغلاف",
  makeCover: "اجعلها الغلاف",
  earlier: "تقديم",
  later: "تأخير",
  remove: "إزالة",
  add: "إضافة صور",
  save: "حفظ الصور",
  saving: "جارٍ الحفظ…",
  cancel: "إلغاء",
  saved: "تم حفظ صور المشروع",
  lastOne: "يبقى للمشروع صورة واحدة على الأقل، ولحذفه كله استخدم «حذف»",
  tooMany: `يمكنك إرفاق ${PROJECT_PHOTOS_MAX} صور كحد أقصى للمشروع الواحد`,
  uploadFailure: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى",
} as const;

/** Moves the item at `i` by `by` places, inside the list. */
export function moved<T>(list: readonly T[], i: number, by: number): T[] {
  const j = i + by;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** The item at `i` first, the rest in their order: «اجعلها الغلاف». */
export function asCover<T>(list: readonly T[], i: number): T[] {
  if (i <= 0 || i >= list.length) return [...list];
  return [list[i], ...list.slice(0, i), ...list.slice(i + 1)];
}

/**
 * A published project's pictures, edited in place (GALLERY-EDIT, owner 6 Nov; B6, 0368): drop one, add more up to
 * ten, reorder, pick the cover. Nothing is sent until «حفظ الصور», and then the whole ordered list in one call, so a
 * half-edit is never published. The last picture cannot be dropped here: a project is at least its cover, and B5
 * removes one.
 */
export function ProjectPhotosEditor({ projectId, initial, onDone }: {
  projectId: string;
  initial: GalleryPhoto[];
  /** The list as saved, or null when cancelled: the page shows it until its refresh arrives. */
  onDone: (saved: GalleryPhoto[] | null) => void;
}) {
  const router = useRouter();
  const [photos, setPhotos] = useState<GalleryPhoto[]>(initial);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = uploading || saving;

  async function pick(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    const room = PROJECT_PHOTOS_MAX - photos.length;
    if (room <= 0 || files.length > room) setError(EDIT_PHOTOS_COPY.tooMany);
    const take = files.slice(0, Math.max(0, room));
    if (take.length === 0) return;
    setUploading(true);
    try {
      for (const file of take) {
        const laddered = await ladderPhoto(file);
        if (!laddered.ok) { setError(photoMessage({ code: laddered.code })); return; }
        const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
        if (!up.ok) { setError(photoMessage(up.error)); return; }
        const done: GalleryPhoto = { uploadId: up.data.id, url: up.data.url };
        setPhotos((now) => (now.length < PROJECT_PHOTOS_MAX ? [...now, done] : now));
      }
    } catch {
      setError(EDIT_PHOTOS_COPY.uploadFailure);
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const done = await setProjectPhotos(projectId, photos.map(photoToSend));
      if (!done.ok) {
        // B6 refuses by name: an eleventh, one twice, one in another project, a form older than the project.
        setError(apiMessage(done.error));
        return;
      }
      router.refresh();
      onDone(photos);
    } finally {
      setSaving(false);
    }
  }

  // A finger, not a cursor: each control is at least 36px tall on a phone.
  const small = "min-h-9 rounded-lg border border-line bg-surface px-2 py-1.5 text-xs disabled:opacity-50";
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="flex flex-wrap gap-3">
        {photos.map((p, i) => (
          <li key={p.uploadId ?? `keep:${p.url}`} className="flex w-28 flex-col gap-1.5">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={safeImageUrl(p.url)} alt={`الصورة ${i + 1}`} className="size-28 rounded-xl bg-black/5 object-cover" />
              {i === 0 && (
                <span className="absolute bottom-1 start-1 rounded bg-black/60 px-1 text-[10px] text-white">{EDIT_PHOTOS_COPY.cover}</span>
              )}
            </div>
            {i > 0 && (
              <button type="button" className={small} disabled={busy} aria-label={`${EDIT_PHOTOS_COPY.makeCover}: الصورة ${i + 1}`} onClick={() => setPhotos((now) => asCover(now, i))}>
                {EDIT_PHOTOS_COPY.makeCover}
              </button>
            )}
            <div className="flex gap-1">
              <button type="button" className={`${small} flex-1`} disabled={busy || i === 0} aria-label={`${EDIT_PHOTOS_COPY.earlier}: الصورة ${i + 1}`} onClick={() => setPhotos((now) => moved(now, i, -1))}>
                {EDIT_PHOTOS_COPY.earlier}
              </button>
              <button type="button" className={`${small} flex-1`} disabled={busy || i === photos.length - 1} aria-label={`${EDIT_PHOTOS_COPY.later}: الصورة ${i + 1}`} onClick={() => setPhotos((now) => moved(now, i, 1))}>
                {EDIT_PHOTOS_COPY.later}
              </button>
            </div>
            <button
              type="button"
              className={`${small} text-red-600`}
              disabled={busy || photos.length === 1}
              title={photos.length === 1 ? EDIT_PHOTOS_COPY.lastOne : undefined}
              aria-label={`${EDIT_PHOTOS_COPY.remove}: الصورة ${i + 1}`}
              onClick={() => setPhotos((now) => now.filter((_, k) => k !== i))}
            >
              {EDIT_PHOTOS_COPY.remove}
            </button>
          </li>
        ))}
      </ul>
      {photos.length === 1 && <p className="mt-2 text-xs text-ink-faint">{EDIT_PHOTOS_COPY.lastOne}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className={`cursor-pointer rounded-xl border border-line px-3 py-2 text-sm ${photos.length >= PROJECT_PHOTOS_MAX || busy ? "pointer-events-none opacity-60" : ""}`}>
          {uploading ? "جارٍ الرفع…" : EDIT_PHOTOS_COPY.add}
          <input
            type="file"
            accept={ACCEPTED}
            multiple
            className="hidden"
            disabled={busy || photos.length >= PROJECT_PHOTOS_MAX}
            onChange={(e) => {
              pick(Array.from(e.target.files ?? []));
              // Cleared so re-picking the same file fires `change` again (the add form's rule).
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" onClick={save} disabled={busy} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
          <BusyLabel busy={saving} busyText={EDIT_PHOTOS_COPY.saving}>{EDIT_PHOTOS_COPY.save}</BusyLabel>
        </button>
        <button type="button" onClick={() => onDone(null)} disabled={saving} className="rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-60">
          {EDIT_PHOTOS_COPY.cancel}
        </button>
      </div>
    </div>
  );
}
