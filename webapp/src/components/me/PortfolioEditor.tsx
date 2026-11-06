// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BusyLabel } from "@/components/Busy";
import { ACCEPTED } from "@/lib/imageAccept";
import { apiMessage, photoMessage } from "@/lib/api/messages";
import { addProject, removeProject } from "@/lib/api/portfolio";
import { uploadPhoto } from "@/lib/api/uploads";
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import { ladderPhoto } from "@/lib/photoLadder";
import { safeImageUrl } from "@/lib/safe";

/** One project as the page reads it (core's readPortfolio, the API's GET /me/portfolio): hidden rows included. */
export interface PortfolioRow {
  id: string;
  title: string;
  note: string;
  imageUrl: string;
  /** Taken off the public pages by a moderator; still the owner's to see and to remove. */
  isHidden: boolean;
}

/** The app's caps on the add sheet (profile_sheets.dart `_Limits.goodName`, `_Limits.projectComment`); B4 takes 200/2000. */
export const PROJECT_TITLE_MAX = 100;
export const PROJECT_NOTE_MAX = 600;

/** The app's sentences, word for word (profile_sheets.dart, profile_sub_pages.dart). */
export const PORTFOLIO_COPY = {
  required: "يجب وضع أسم و وصف للمشروع مع إرفاق صوره له",
  imageFailure: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى",
  added: "تم إضافة المشروع",
  removed: "تم حذف المشروع",
  removeFailure: "تعذر حذف المشروع, برجاء المحاولة مرة أخرى",
  hidden: "مخفي عن الزوار",
  empty: "لم تضف أي مشروع بعد",
  emptyWhy: "صور أعمالك السابقة تعطي العميل سبباً لاختيارك.",
  confirm: (title: string) => `هل تريد حذف "${title}" من أعمالك السابقة ؟`,
} as const;

const FIELD =
  "w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

/**
 * «أعمالي السابقة» on the new backend (PORTFOLIO-site; owner, 3 Nov): the contractor's own projects, and the add form —
 * a name, details and one picture, all three asked for, as the app's add sheet asks. The picture goes up as it is
 * picked, at the app's three sizes (`@/lib/photoLadder`), through U1, the store and U2; B4 takes its upload id. After an
 * add or a removal the page is read again (`router.refresh()`), so the list is the server's, as the app reads it every
 * visit; a removed row leaves the list at once, before that read lands.
 */
export function PortfolioEditor({ initial }: { initial: PortfolioRow[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<{ url: string; upload: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());

  const rows = initial.filter((r) => !gone.has(r.id));

  async function pickPhoto(file: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    setNotice(null);
    try {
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
      setPhoto({ url: up.data.url, upload: up.data.id });
    } catch {
      setError(PORTFOLIO_COPY.imageFailure);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function add() {
    setNotice(null);
    if (!title.trim() || !note.trim() || !photo) {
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
      const done = await addProject({ uploadId: photo.upload, title: title.trim(), note: note.trim() });
      if (!done.ok) {
        // B4 refuses by name: the two hundredth project, a picture already in the portfolio, one never finished.
        setError(apiMessage(done.error));
        return;
      }
      setTitle("");
      setNote("");
      setPhoto(null);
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
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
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
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="card flex items-start gap-4 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={safeImageUrl(r.imageUrl)} alt="" className="size-17 shrink-0 rounded-xl bg-black/5 object-cover" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{r.title}</p>
                {r.isHidden && <p className="mt-1 text-xs text-red-600">{PORTFOLIO_COPY.hidden}</p>}
                <p className="mt-1 line-clamp-3 text-sm text-ink-muted">{r.note}</p>
              </div>
              <button
                type="button"
                onClick={() => remove(r)}
                disabled={removing !== null || busy}
                className="shrink-0 rounded-xl border border-line px-3 py-2 text-sm text-red-600 disabled:opacity-60"
              >
                <BusyLabel busy={removing === r.id} busyText="جارٍ الحذف…">حذف</BusyLabel>
              </button>
            </li>
          ))}
        </ul>
      )}

      <section className="card p-6">
        <h2 className="font-bold">إضافة مشروع سابق</h2>
        <p className="mt-1 text-sm text-ink-muted">أعمالك السابقة هي أفضل دعاية لك</p>

        <label className="mt-5 block text-sm font-medium">
          اسم المشروع
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={PROJECT_TITLE_MAX}
            className={`mt-2 ${FIELD}`}
          />
        </label>

        <label className="mt-4 block text-sm font-medium">
          تفاصيل المشروع
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={PROJECT_NOTE_MAX}
            rows={5}
            className={`mt-2 leading-relaxed ${FIELD}`}
          />
        </label>

        <div className="mt-4 flex items-center gap-3">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={safeImageUrl(photo.url)} alt="" className="size-17 rounded-xl object-cover" />
          ) : (
            <div className="size-17 rounded-xl bg-black/5" />
          )}
          <label className="cursor-pointer rounded-xl border border-line px-3.5 py-2 text-sm">
            {photoBusy ? "جارٍ الرفع…" : photo ? "تغيير الصورة" : "صورة المشروع"}
            <input
              type="file"
              accept={ACCEPTED}
              className="hidden"
              disabled={photoBusy || busy}
              onChange={(e) => {
                pickPhoto(e.target.files?.[0] ?? null);
                // Cleared so re-picking the same file fires `change` again: a picture whose upload failed is picked
                // again as it is (rev11's FEATURE REVIEW 22, F-2; ImagePicker and EvidenceUploader clear theirs too).
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={add}
          disabled={busy || photoBusy}
          className="btn btn-primary mt-6 disabled:opacity-60"
        >
          <BusyLabel busy={busy} busyText="جارٍ الإضافة…">أضف المشروع</BusyLabel>
        </button>
      </section>
    </div>
  );
}
