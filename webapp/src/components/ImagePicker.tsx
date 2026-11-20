// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ACCEPTED } from "@/lib/imageAccept";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { uploadFailureLine } from "@/lib/uploadRefused";
import { uploadCounter, uploadInTurn, withLanded, type UploadCounter } from "@/lib/photoBatch";
import { EASE, MEDIUM, seconds } from "@/lib/motion";

/**
 * Firebase's upload, for a form that hands the picker none (W-2h): fetched when that form's first photo is sent, not
 * with the picker, so a form that hands its own — the property composer's, in a build for the new backend — does not
 * bring Firebase's storage with it. A build for the new backend has no Firebase upload to fetch.
 */
export function uploadToFirebase(file: File): Promise<{ url: string }> {
  return builtSignIn === "api"
    ? Promise.reject(new Error("a build for the new backend has no Firebase upload"))
    : import("@/lib/uploadImage").then((m) => m.uploadPublicImage(file));
}

/** A picked file on its way: its tile, drawn at once from the file itself, until its upload lands. */
interface Picked {
  key: number;
  file: File;
  preview: string | null;
}

/** The file's own picture for its tile, before a byte is uploaded; none where the browser cannot make one. */
function previewOf(file: File): string | null {
  try {
    return typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null;
  } catch {
    return null;
  }
}

/**
 * Pick, upload and reorder a bounded set of photos.
 *
 * Extracted from `AdForm`, which had the only copy of this. The quote-request
 * form wrote `images: []` unconditionally with no way to add any — the field
 * and the rule that bounds it both existed, and nothing filled them, so a
 * customer describing a job could not show it.
 *
 * `max` is the caller's, because the ceiling belongs to whatever is being
 * photographed and the Firestore rule enforces the same number one layer down.
 * A form that accepts more than the rule allows fails at the final write with
 * nothing useful to say to the person who just filled it in.
 *
 * Since the app's 931ad3dd and 10875792 (`site_photos.dart`): each picked photo is a tile at once, its own picture
 * under a ring that turns until its upload lands; the photos go up one after another and each joins the list as ITS
 * upload is done; and the form hears how many are still on their way (`onUploadingChanged`), so its send can wait for
 * them — a photo joins the list only once uploaded, and a send made meanwhile would go without it. A failed photo
 * still brings the count down; a picker that leaves mid-upload says «0» once and nothing after (`@/lib/photoBatch`).
 * While photos are on their way none is removed and none added, as the app's picker does.
 */
export function ImagePicker({
  value,
  onChange,
  max,
  label = "إضافة صورة",
  hint,
  disabled = false,
  upload = uploadToFirebase,
  onUploadingChanged,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  max: number;
  label?: string;
  hint?: string;
  disabled?: boolean;
  /**
   * What happens to a picked file. Defaults to uploading it at once, which is
   * right for every form behind a session. A form that runs BEFORE sign-in
   * (`QuoteRequestForm`) passes a stager that returns a local preview URL and
   * uploads later, once the bucket will accept the write. A refusal the
   * uploader words itself (`UploadRefused`) is shown as it is.
   */
  upload?: (file: File) => Promise<{ url: string }>;
  /** How many picked photos are still uploading, told each time it changes, so the form can hold its send. */
  onUploadingChanged?: (n: number) => void;
}) {
  const reduced = useReducedMotion();
  const [left, setLeft] = useState(0);
  const [pending, setPending] = useState<Array<Omit<Picked, "file">>>([]);
  const [error, setError] = useState<string | null>(null);
  const uploading = left > 0;

  // The list as it stands now, for each landing: two uploads landing before the form draws again would otherwise
  // both append to the same stale list, and the first photo would go (site_photos.dart's `accumulated`).
  const latest = useRef(value);
  const told = useRef({ onChange, onUploadingChanged });
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => {
    told.current = { onChange, onUploadingChanged };
  });

  const counter = useRef<UploadCounter | null>(null);
  const keys = useRef(0);
  /** Each landed photo's own picture, kept so its tile is not fetched again from the address it was just sent to. */
  const previews = useRef(new Map<string, string>());
  const made = useRef(new Set<string>());
  /** The photos that landed here and have not popped in yet. */
  const fresh = useRef(new Set<string>());
  useEffect(() => {
    const mine = uploadCounter((n) => {
      setLeft(n);
      told.current.onUploadingChanged?.(n);
    });
    counter.current = mine;
    const urls = made.current;
    return () => {
      // Gone with photos still on their way (its form dropped it): they go with it, and the form is told none is
      // uploading any more, so it is never held by a picker that no longer exists.
      mine.gone();
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  function settle(item: Picked, url: string | null) {
    setPending((now) => now.filter((p) => p.key !== item.key));
    if (!url) {
      if (item.preview) {
        URL.revokeObjectURL(item.preview);
        made.current.delete(item.preview);
      }
      return;
    }
    if (item.preview) previews.current.set(url, item.preview);
    fresh.current.add(url);
    // The photo first, then the count: the form never sees «nothing uploading» before the photo is in its list.
    const next = withLanded(latest.current, url, max);
    latest.current = next;
    told.current.onChange(next);
  }

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const sending = counter.current;
    if (!sending || sending.left > 0) return;
    const room = max - value.length;
    if (room <= 0) {
      setError(`الحد الأقصى ${max} صور`);
      return;
    }
    setError(files.length > room ? `تمت إضافة ${room} فقط — الحد الأقصى ${max} صور` : null);
    // Copied before anything is awaited: the input is cleared as soon as it hands the files over.
    const picked: Picked[] = Array.from(files).slice(0, room).map((file) => {
      const preview = previewOf(file);
      if (preview) made.current.add(preview);
      return { key: ++keys.current, file, preview };
    });
    setPending((now) => [...now, ...picked.map(({ key, preview }) => ({ key, preview }))]);
    // Each file through the form's upload, one after another; a refusal says why on its own line.
    const send = async (item: Picked): Promise<string | null> => {
      try {
        return (await upload(item.file)).url;
      } catch (e) {
        setError(uploadFailureLine(e));
        return null;
      }
    };
    await uploadInTurn(picked, send, settle, sending);
  }

  const full = value.length + pending.length >= max;
  const locked = uploading || disabled;

  return (
    <div>
      {(value.length > 0 || pending.length > 0) && (
        <ul className="flex flex-wrap gap-2">
          {value.map((url, i) => (
            // By position, not by address: a list may hold one address twice (a migrated ad's repeat), and a key or a
            // removal by address treats the two as one (the W-2j review's F1).
            <li key={`${i}:${url}`} className="relative">
              {/* A Storage download URL, not a known host, so `next/image`
                  would need every bucket in `remotePatterns`. A plain <img> is
                  correct here and the file is already downscaled on upload. */}
              <motion.img
                src={previews.current.get(url) ?? url}
                alt={`صورة ${i + 1}`}
                loading="lazy"
                // A photo that has just landed settles into its tile; the ones the form opened with are simply there.
                initial={!reduced && fresh.current.has(url) ? { opacity: 0.55, scale: 0.94 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: seconds(MEDIUM), ease: EASE.pop }}
                onAnimationComplete={() => fresh.current.delete(url)}
                className="size-20 rounded-2xl border border-line bg-tint object-cover"
              />
              {/* A finger gets 44px with the 24px dot unchanged: a hit area 2px past its outer edges (as far as the 8px gap
                  lets it go before the photo beside or above, which it would cover and delete in its place) and 18px
                  into its own photo's corner. */}
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                disabled={locked}
                aria-label={`حذف صورة ${i + 1}`}
                className="absolute -top-1.5 -left-1.5 grid size-6 place-items-center rounded-full bg-ink text-white shadow transition-[opacity,transform,scale] duration-fast before:absolute before:-top-0.5 before:-left-0.5 before:-right-4.5 before:-bottom-4.5 before:content-[''] hover:scale-110 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </svg>
              </button>
            </li>
          ))}
          {pending.map((p) => (
            <li key={`up:${p.key}`} className="relative" data-uploading="">
              <UploadingTile preview={p.preview} />
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <label
          className={`mt-2 inline-flex items-center gap-2 max-sm:min-h-11 rounded-card border border-accent px-4 py-2 text-sm font-medium text-accent transition-[opacity,transform,scale,background-color] duration-fast ${
            locked ? "cursor-default opacity-60" : "cursor-pointer hover:bg-tint active:scale-[0.97]"
          }`}
        >
          {uploading ? (
            <span
              aria-hidden="true"
              className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : (
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          )}
          <span aria-live="polite">{uploading ? "جاري الرفع…" : label}</span>
          <input
            type="file"
            accept={ACCEPTED}
            multiple
            hidden
            disabled={locked}
            onChange={(e) => {
              add(e.target.files);
              // Cleared so re-picking the same file fires `change` again.
              e.target.value = "";
            }}
          />
        </label>
      )}

      {hint && !error && (
        <p className="mt-1.5 text-xs text-ink-faint">
          {hint} ({value.length}/{max})
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * A photo on its way: the file's own picture, dimmed, under a ring that turns until the upload lands. The ring is an
 * arc on a faint track, turned by `transform` alone (`animate-spin`); under reduced motion the global rule stops it,
 * and the still arc on its track still reads as «uploading» (the app's `_UploadingThumb`, a progress ring on a tile).
 */
function UploadingTile({ preview }: { preview: string | null }) {
  return (
    <div className="relative grid size-20 place-items-center overflow-hidden rounded-2xl border border-accent/40 bg-tint">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-45"
          onError={(e) => {
            e.currentTarget.style.visibility = "hidden";
          }}
        />
      )}
      <svg viewBox="0 0 36 36" aria-hidden="true" className="relative size-9 animate-spin text-accent [animation-duration:1.1s]">
        <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3.5" />
        <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="26 88" />
      </svg>
    </div>
  );
}
