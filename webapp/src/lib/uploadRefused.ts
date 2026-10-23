// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A refusal an uploader has already worded for the person picking (W-2h): the new backend's codes in the app's
 * sentences — a type it does not take, a file too large, the day's cap — which the picker shows as they are. Any other
 * failure reads as the picker's own line, as every failure did before.
 */
export class UploadRefused extends Error {
  constructor(message: string) {
    super(message);
    // Read by name as well as by class: a second copy of this module (another bundle, another layer) makes a second
    // class, and `instanceof` would miss its refusals.
    this.name = "UploadRefused";
  }
}

/** The picker's line for a failed upload, as it always read. */
export const UPLOAD_FAILED = "تعذر رفع الصورة، برجاء المحاولة مرة أخرى";

/** What the picker shows for a failed upload: the uploader's own sentence when it worded one, else its line. */
export function uploadFailureLine(e: unknown): string {
  return e instanceof Error && e.name === "UploadRefused" && e.message ? e.message : UPLOAD_FAILED;
}
