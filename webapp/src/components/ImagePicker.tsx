// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { ACCEPTED } from "@/lib/imageAccept";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { uploadFailureLine } from "@/lib/uploadRefused";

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
 */
export function ImagePicker({
  value,
  onChange,
  max,
  label = "إضافة صورة",
  hint,
  disabled = false,
  upload = uploadToFirebase,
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
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = max - value.length;
    if (room <= 0) {
      setError(`الحد الأقصى ${max} صور`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const picked = Array.from(files).slice(0, room);
      const urls = await Promise.all(picked.map((f) => upload(f)));
      // Read from `value` rather than a stale closure copy: two pickers
      // resolving out of order would otherwise drop the earlier one's result.
      onChange([...value, ...urls.map((u) => u.url)]);
      if (files.length > room) {
        setError(`تمت إضافة ${room} فقط — الحد الأقصى ${max} صور`);
      }
    } catch (e) {
      setError(uploadFailureLine(e));
    } finally {
      setUploading(false);
    }
  }

  const full = value.length >= max;

  return (
    <div>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((url, i) => (
            // By position, not by address: a list may hold one address twice (a migrated ad's repeat), and a key or a
            // removal by address treats the two as one (the W-2j review's F1).
            <li key={`${i}:${url}`} className="relative">
              {/* A Storage download URL, not a known host, so `next/image`
                  would need every bucket in `remotePatterns`. A plain <img> is
                  correct here and the file is already downscaled on upload. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`صورة ${i + 1}`}
                loading="lazy"
                className="size-20 rounded-2xl border border-line object-cover"
              />
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                aria-label={`حذف صورة ${i + 1}`}
                className="absolute -top-1.5 -left-1.5 grid size-6 place-items-center rounded-full bg-ink text-white shadow"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <label
          className={`mt-2 inline-flex items-center gap-2 rounded-card border border-accent px-4 py-2 text-sm font-medium text-accent ${
            uploading || disabled ? "cursor-default opacity-60" : "cursor-pointer"
          }`}
        >
          {uploading && (
            <span
              aria-hidden="true"
              className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          )}
          {uploading ? "جاري الرفع…" : label}
          <input
            type="file"
            accept={ACCEPTED}
            multiple
            hidden
            disabled={uploading || disabled}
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
        <p role="alert" className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
