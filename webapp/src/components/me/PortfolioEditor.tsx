// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { projectPhotosLabel } from "@/lib/projectPhotos";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BusyLabel } from "@/components/Busy";
import { UploadWaitLine } from "@/components/UploadWaitLine";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { SendButton, sendPhase } from "./SendButton";
import { MORPH_HOLD } from "@/components/ui/MorphButton";
import { ACCEPTED } from "@/lib/imageAccept";
import { apiMessage, photoMessage } from "@/lib/api/messages";
import { addProject, PROJECT_PHOTOS_MAX, removeProject } from "@/lib/api/portfolio";
import { uploadPhoto } from "@/lib/api/uploads";
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import { ladderPhoto } from "@/lib/photoLadder";
import { safeImageUrl } from "@/lib/safe";
import { EDIT_PHOTOS_COPY, ProjectPhotosEditor, type GalleryPhoto } from "@/components/me/ProjectPhotosEditor";

/** One project as the page reads it (core's readPortfolio, the API's GET /me/portfolio): hidden rows included. */
export interface PortfolioRow {
  id: string;
  title: string;
  note: string;
  imageUrl: string;
  /** How many pictures the project holds, the cover among them (0365). */
  photoCount: number;
  /** Its pictures in order with the upload behind each, for «تعديل الصور» (GALLERY-EDIT, 0368). */
  gallery: GalleryPhoto[];
  /** Taken off the public pages by a moderator; still the owner's to see and to remove. */
  isHidden: boolean;
}

/** The app's caps on the add sheet (profile_sheets.dart `_Limits.goodName`, `_Limits.projectComment`); B4 takes 200/2000. */
export const PROJECT_TITLE_MAX = 100;
export const PROJECT_NOTE_MAX = 600;

/** The app's sentences, word for word (profile_sheets.dart, profile_sub_pages.dart; and site_photos.dart, the photo
 *  row the app's add sheet draws since its gallery, whose sentence for an upload that failed outright is this one). */
export const PORTFOLIO_COPY = {
  required: "يجب وضع أسم و وصف للمشروع مع إرفاق صوره له",
  imageFailure: "تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى",
  added: "تم إضافة المشروع",
  /** The sheet's title, as the Dart writes it, its leading space and all (`title: ' أضافة مشروع سابق'`; a heading
   *  drops the space as it lays the line out). */
  heading: " أضافة مشروع سابق",
  /** The sheet's send, as the Dart spells it (`text: uploading > 0 ? 'جارٍ رفع الصور…' : 'تاكيد'`). */
  send: "تاكيد",
  /** The add sheet's two hints, in its boxes (CustomField `hint`), as the Dart writes them — «أسم», the dots and all;
   *  the site keeps its labels over them (the lead, 19 Nov 2026). */
  titleHint: "أسم المشروع......",
  noteHint: "أضف تفاصيل أكثر عن المشروع......",
  removed: "تم حذف المشروع",
  removeFailure: "تعذر حذف المشروع, برجاء المحاولة مرة أخرى",
  hidden: "مخفي عن الزوار",
  empty: "لم تضف أي مشروع بعد",
  emptyWhy: "صور أعمالك السابقة تعطي العميل سبباً لاختيارك.",
  confirm: (title: string) => `هل تريد حذف "${title}" من أعمالك السابقة ؟`,
} as const;

/** The site's own words for the gallery (PORTFOLIO-GALLERY, 0365), not the app's: the app's sheet has its own. */
export const GALLERY_COPY = {
  /** Ten pictures a project, B4's cap. */
  tooMany: `يمكنك إرفاق ${PROJECT_PHOTOS_MAX} صور كحد أقصى للمشروع الواحد`,
  /** One phrase for both pages (lib/projectPhotos.ts). */
  photos: projectPhotosLabel,
} as const;

const FIELD =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

/**
 * «أعمالي السابقة» on the new backend (PORTFOLIO-site; owner, 3 Nov): the contractor's own projects, and the add form —
 * a name, details and pictures, all three asked for, as the app's add sheet asks. ONE project holds up to ten pictures,
 * in the order they were picked, the first its cover (PORTFOLIO-GALLERY, owner 6 Nov; 0365), where each picture made a
 * project of its own. Each goes up as it is picked, at the app's three sizes (`@/lib/photoLadder`), through U1, the
 * store and U2; B4 takes their upload ids in one call. After an
 * add or a removal the page is read again (`router.refresh()`), so the list is the server's, as the app reads it every
 * visit; a removed row leaves the list at once, before that read lands.
 */
export function PortfolioEditor({ initial }: { initial: PortfolioRow[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<Array<{ url: string; upload: string }>>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  /** Pictures still uploading (the app's 10875792): «تاكيد» reads «جارٍ رفع الصور…», and a tap meanwhile is held. */
  const wait = useUploadWait();
  const uploadingNow = wait.reporter("photos");
  const [busy, setBusy] = useState(false);
  /** Just added: «تاكيد» shows its ✓ «تم إضافة المشروع» for the shared button's hold, then reads as before. */
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const settle = setTimeout(() => setAdded(false), MORPH_HOLD);
    return () => clearTimeout(settle);
  }, [added]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  // The list a save sent, per project, until the page's refresh brings the server's: reopening the editor before it
  // arrives starts from what was saved, not from the list before it (REVIEW-GE F7).
  const [saved, setSaved] = useState<Readonly<Record<string, { from: string; list: GalleryPhoto[] }>>>({});

  const rows = initial.filter((r) => !gone.has(r.id));
  /** What the server read, unless a save since has not come back from the refresh yet. */
  const keyOf = (g: GalleryPhoto[]) => g.map((x) => x.uploadId ?? `keep:${x.url}`).join("|");
  const galleryOf = (r: PortfolioRow): GalleryPhoto[] => {
    const mine = saved[r.id];
    // Still the list the save replaced: the refresh has not arrived. Anything else is the server's newer word.
    return mine && mine.from === keyOf(r.gallery) ? mine.list : r.gallery;
  };

  /** The picked files, one after another in the order picked, up to the project's ten. */
  async function pickPhotos(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setNotice(null);
    const room = PROJECT_PHOTOS_MAX - photos.length;
    if (room <= 0 || files.length > room) setError(GALLERY_COPY.tooMany);
    const take = files.slice(0, Math.max(0, room));
    if (take.length === 0) return;
    setPhotoBusy(true);
    uploadingNow(take.length);
    try {
      for (const file of take) {
        const laddered = await ladderPhoto(file);
        if (!laddered.ok) {
          setError(photoMessage({ code: laddered.code }));
          return;
        }
        const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
        if (!up.ok) {
          setError(photoMessage(up.error));
          return;
        }
        const done = { url: up.data.url, upload: up.data.id };
        setPhotos((now) => (now.length < PROJECT_PHOTOS_MAX ? [...now, done] : now));
      }
    } catch {
      setError(PORTFOLIO_COPY.imageFailure);
    } finally {
      setPhotoBusy(false);
      uploadingNow(0);
    }
  }

  async function add() {
    // A picture joins the list only once its upload is done, so a save now would go without it — or, with none landed
    // yet, be told to attach one (profile_sheets.dart's _save): nothing is sent, and the line under the button says wait.
    if (wait.holds()) return;
    setNotice(null);
    if (!title.trim() || !note.trim() || photos.length === 0) {
      setError(PORTFOLIO_COPY.required);
      return;
    }
    // The name and the details are one post; the first problem in either stops it (the app's ContentFilter).
    const blocked = rejectionReasonForAll([title.trim(), note.trim()]);
    if (blocked) {
      setError(blocked);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const done = await addProject({ uploadIds: photos.map((p) => p.upload), title: title.trim(), note: note.trim() });
      if (!done.ok) {
        // B4 refuses by name: the two hundred and first project, a picture already in the portfolio, one never
        // finished, an eleventh picture.
        setError(apiMessage(done.error));
        return;
      }
      setTitle("");
      setNote("");
      setPhotos([]);
      setAdded(true);
      setNotice(PORTFOLIO_COPY.added);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: PortfolioRow) {
    if (!window.confirm(PORTFOLIO_COPY.confirm(row.title))) return;
    setRemoving(row.id);
    setError(null);
    setNotice(null);
    try {
      const done = await removeProject(row.id);
      if (!done.ok) {
        setError(done.error.code === "network" ? PORTFOLIO_COPY.removeFailure : apiMessage(done.error));
        return;
      }
      setGone((g) => new Set(g).add(row.id));
      setNotice(PORTFOLIO_COPY.removed);
      router.refresh();
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-xl bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent">
          {notice}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-bold">{PORTFOLIO_COPY.empty}</p>
          <p className="mt-1 text-sm text-ink-muted">{PORTFOLIO_COPY.emptyWhy}</p>
        </div>
      ) : (
        <ul className="stagger-in flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="card p-4">
              <div className="flex items-start gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={safeImageUrl(r.imageUrl)} alt="" className="size-17 shrink-0 rounded-xl bg-black/5 object-cover" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{r.title}</p>
                {r.photoCount > 1 && <p className="mt-1 text-xs text-ink-faint tabular-nums">{GALLERY_COPY.photos(r.photoCount)}</p>}
                {r.isHidden && <p className="mt-1 text-xs text-danger">{PORTFOLIO_COPY.hidden}</p>}
                <p className="mt-1 line-clamp-3 text-sm text-ink-muted">{r.note}</p>
              </div>
              <button
                type="button"
                onClick={() => remove(r)}
                disabled={removing !== null || busy}
                className="shrink-0 rounded-xl border border-line px-3 py-2 text-sm text-danger max-sm:min-h-11 disabled:opacity-60"
              >
                <BusyLabel busy={removing === r.id} busyText="جارٍ الحذف…">حذف</BusyLabel>
              </button>
              </div>
              {editing === r.id ? (
                <ProjectPhotosEditor
                  projectId={r.id}
                  initial={galleryOf(r)}
                  onDone={(list) => {
                    setEditing(null);
                    if (list) { setSaved((m) => ({ ...m, [r.id]: { from: keyOf(r.gallery), list } })); setError(null); setNotice(EDIT_PHOTOS_COPY.saved); }
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => { setEditing(r.id); setNotice(null); }}
                  disabled={editing !== null || removing !== null || busy}
                  className="mt-3 rounded-xl border border-line px-3 py-2 text-sm max-sm:min-h-11 disabled:opacity-60"
                >
                  {EDIT_PHOTOS_COPY.open}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <section className="card p-6">
        <h2 className="font-bold">{PORTFOLIO_COPY.heading}</h2>
        <p className="mt-1 text-sm text-ink-muted">أعمالك السابقة هي أفضل دعاية لك</p>

        <label className="mt-5 block text-sm font-medium">
          اسم المشروع
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={PROJECT_TITLE_MAX}
            placeholder={PORTFOLIO_COPY.titleHint}
            className={`mt-2 ${FIELD}`}
          />
        </label>

        <label className="mt-4 block text-sm font-medium">
          تفاصيل المشروع
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={PROJECT_NOTE_MAX}
            placeholder={PORTFOLIO_COPY.noteHint}
            rows={5}
            className={`mt-2 leading-relaxed ${FIELD}`}
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {photos.length === 0 && <div className="size-17 rounded-xl bg-black/5" />}
          {photos.map((p, i) => (
            <div key={p.upload} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={safeImageUrl(p.url)} alt="" className="size-17 rounded-xl object-cover" />
              {i === 0 && (
                <span className="absolute bottom-1 start-1 rounded bg-black/60 px-1 text-[10px] text-white">الغلاف</span>
              )}
              <button
                type="button"
                onClick={() => setPhotos((now) => now.filter((x) => x.upload !== p.upload))}
                disabled={photoBusy || busy}
                aria-label="إزالة الصورة"
                className="absolute -top-2 -end-2 grid size-6 place-items-center rounded-full bg-surface text-sm shadow-soft disabled:opacity-60"
              >
                ×
              </button>
            </div>
          ))}
          <label className={`cursor-pointer inline-flex items-center max-sm:min-h-11 rounded-xl border border-line px-3.5 py-2 text-sm ${photos.length >= PROJECT_PHOTOS_MAX ? "pointer-events-none opacity-60" : ""}`}>
            {photoBusy ? "جارٍ الرفع…" : photos.length > 0 ? "إضافة صور" : "صور المشروع"}
            <input
              type="file"
              accept={ACCEPTED}
              multiple
              className="hidden"
              disabled={photoBusy || busy || photos.length >= PROJECT_PHOTOS_MAX}
              onChange={(e) => {
                pickPhotos(Array.from(e.target.files ?? []));
                // Cleared so re-picking the same file fires `change` again: a picture whose upload failed is picked
                // again as it is (rev11's FEATURE REVIEW 22, F-2; ImagePicker and EvidenceUploader clear theirs too).
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {/* Never held for a picture on its way: the press is what says to wait. */}
        <SendButton
          type="button"
          onClick={add}
          phase={sendPhase({ sent: added, busy, uploading: wait.uploading > 0 })}
          label={PORTFOLIO_COPY.send}
          busyLabel="جارٍ الإضافة…"
          doneLabel={PORTFOLIO_COPY.added}
          className="mt-6"
        />
        <div className="mt-3">
          <UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.portfolio}</UploadWaitLine>
        </div>
      </section>
    </div>
  );
}
