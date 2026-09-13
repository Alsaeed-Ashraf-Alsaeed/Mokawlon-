// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import {
  attachComplaintEvidence,
  fileToBase64,
  type EvidenceFile,
} from "@/lib/complaints";
import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  EVIDENCE_TYPES,
} from "@/lib/models/complaint";

/**
 * Attaching documents to a registered case.
 *
 * Used twice — on the receipt straight after filing, and on the tracking page
 * afterwards — because evidence rarely arrives at the same moment as the
 * grievance. Someone reports a misleading listing now and finds the contract
 * an hour later, and a register that cannot take it then is one that pushes
 * the important half of the complaint into a phone call.
 *
 * The bytes go through the Cloud Function rather than to Cloud Storage
 * directly: the complainant may be signed out, and `storage.rules` cannot
 * authorise an anonymous write to one specific case's prefix. The function can,
 * because it checks the case number against the phone the case was filed
 * under. See `attachComplaintEvidence` in `backend/functions/complaints.js`.
 */
export function EvidenceUploader({
  caseNumber,
  phone,
  alreadyAttached,
  onAttached,
}: {
  caseNumber: string;
  phone: string;
  alreadyAttached: number;
  onAttached?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);

  const remaining = EVIDENCE_MAX_FILES - alreadyAttached - done;

  async function upload(list: FileList | null) {
    if (!list || !list.length) return;
    const files = Array.from(list);

    if (files.length > remaining) {
      setError(`يمكنك إرفاق ${remaining} ملفات على الأكثر`);
      return;
    }
    // Checked here as well as on the server so the refusal names the file the
    // person just chose, rather than arriving after a four-megabyte upload.
    for (const f of files) {
      if (!(EVIDENCE_TYPES as readonly string[]).includes(f.type)) {
        setError(`نوع الملف غير مدعوم: ${f.name} — استخدم صورة أو ملف PDF`);
        return;
      }
      if (f.size > EVIDENCE_MAX_BYTES) {
        setError(`حجم الملف كبير: ${f.name} — الحد الأقصى ٤ ميجابايت`);
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      // One request per file, in order, rather than one request carrying all
      // of them. Base64 inflates bytes by about a third, so five files at the
      // four-megabyte ceiling would be a ~27 MB request — close enough to the
      // platform's limit to fail on a bad day, and failing there loses every
      // file rather than one. Sequential also means a partial success is a
      // real partial success: the files that landed stay landed.
      for (const f of files) {
        const payload: EvidenceFile[] = [
          { name: f.name, contentType: f.type, data: await fileToBase64(f) },
        ];
        const res = await attachComplaintEvidence(caseNumber, phone, payload);
        if (!res.success) {
          setError(res.message);
          return;
        }
        setDone((n) => n + res.attached);
      }
      onAttached?.();
    } catch {
      setError("تعذر قراءة الملف، برجاء المحاولة مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  if (remaining <= 0) {
    return (
      <p className="text-sm text-ink-faint">
        بلغت الحد الأقصى للمرفقات ({EVIDENCE_MAX_FILES}).
      </p>
    );
  }

  return (
    <div>
      <label className="block">
        <span className="sr-only">إرفاق مستندات</span>
        <input
          type="file"
          multiple
          accept={EVIDENCE_TYPES.join(",")}
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files);
            // Cleared so choosing the same file twice still fires a change.
            e.target.value = "";
          }}
          className="block w-full text-sm file:me-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-accent-soft file:px-5 file:py-2.5 file:font-semibold file:text-accent hover:file:bg-tint disabled:opacity-60"
        />
      </label>

      <p className="mt-2 text-xs text-ink-faint">
        صور أو ملفات PDF · حتى ٤ ميجابايت للملف · {remaining} متبقية
      </p>

      {busy && <p className="mt-2 text-sm text-ink-muted">جارٍ رفع المستندات...</p>}

      {done > 0 && !busy && (
        <p className="mt-2 text-sm font-medium text-accent">
          تم إرفاق {done} مستند وتسجيله في سجل الشكوى.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
