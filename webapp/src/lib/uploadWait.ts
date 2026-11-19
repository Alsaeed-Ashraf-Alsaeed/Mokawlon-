// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A form's send waits while one of its photos is still uploading (the app's 931ad3dd for the project form, 10875792
 * for the goods, property, sponsored-ad and portfolio forms). A photo joins the form's list only once its upload is
 * done, so a send made meanwhile goes without it: the owner's project of 18 Nov 2026 was posted at 14:33:33, its
 * photo's upload began at 14:33:37, and it went out with none.
 *
 * So, as each Dart form does: the send reads «جارٍ رفع الصور…» while a photo is on its way; a tap then sends nothing
 * and says the form's own line («انتظر حتى يكتمل رفع الصور ثم …»); and the line goes by itself when the last photo
 * lands (the Dart clears its `_error` when it is still the wait's text), or when a later tap goes through.
 */
import { useState, type Dispatch, type SetStateAction } from "react";

/** The send's label while a photo is still uploading — every waiting form's, word for word. */
export const PHOTOS_UPLOADING = "جارٍ رفع الصور…";

/** What each form says when its send is tapped meanwhile, word for word from the Dart. */
export const UPLOAD_WAIT = {
  /** request_form_page.dart, `RequestFormPageWait.text`. */
  request: "انتظر حتى يكتمل رفع الصور ثم انشر طلبك",
  /** listing_form_page.dart, `ListingFormPageWait.text`. */
  listing: "انتظر حتى يكتمل رفع الصور ثم أرسل عرضك للمراجعة",
  /** sponsored_ad_form_page.dart, `SponsoredAdFormPageWait.text`. */
  advert: "انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة",
  /** property_form_page.dart, `PropertyFormPageWait.text`. */
  property: "انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة",
  /** profile_sheets.dart, `kAddProjectWaitText` («إضافة مشروع سابق»). */
  portfolio: "انتظر حتى يكتمل رفع الصور ثم أضف المشروع",
} as const;

/** What a waiting form draws: how many photos are on their way, whether its line is said, and each held tap. */
export interface UploadWaitState {
  readonly uploading: number;
  readonly said: boolean;
  /** One more for every tap held, so a second tap on a line already said still answers (it nudges again). */
  readonly taps: number;
}

export const NOTHING_UPLOADING: UploadWaitState = { uploading: 0, said: false, taps: 0 };

/** The photos on their way across the form's galleries changed: when none is left, the line goes. */
export function uploadsCounted(state: UploadWaitState, uploading: number): UploadWaitState {
  return { ...state, uploading, said: state.said && uploading > 0 };
}

/** The send was tapped: held, and the line said, while a photo is on its way; let through, the line gone, otherwise. */
export function sendTapped(state: UploadWaitState, uploading: number): { state: UploadWaitState; held: boolean } {
  return uploading > 0
    ? { state: { uploading, said: true, taps: state.taps + 1 }, held: true }
    : { state: { ...state, uploading: 0, said: false }, held: false };
}

/** The send's label: «جارٍ رفع الصور…» while a photo is on its way, the form's own otherwise. */
export function sendLabel(state: UploadWaitState, label: string): string {
  return state.uploading > 0 ? PHOTOS_UPLOADING : label;
}

const sum = (counts: ReadonlyMap<string, number>): number => [...counts.values()].reduce((all, n) => all + n, 0);

/**
 * A form's counts and the two functions it hands out, made once for the form's life. Kept in a lazy `useState` rather
 * than refs: the cheapest stable object React has, and the forms' tests that call a form as a function, with only
 * `useState` stood in, still can.
 */
function waitBox(setState: Dispatch<SetStateAction<UploadWaitState>>) {
  const counts = new Map<string, number>();
  const reporters = new Map<string, (n: number) => void>();
  return {
    reporter(gallery: string): (n: number) => void {
      let report = reporters.get(gallery);
      if (!report) {
        report = (n: number) => {
          counts.set(gallery, n);
          const now = sum(counts);
          setState((s) => uploadsCounted(s, now));
        };
        reporters.set(gallery, report);
      }
      return report;
    },
    holds(): boolean {
      const now = sum(counts);
      setState((s) => sendTapped(s, now).state);
      return sendTapped(NOTHING_UPLOADING, now).held;
    },
  };
}

/**
 * The wait, for one form with any number of galleries (the project form has two, its site photos and its references,
 * and waits for both together as the Dart sums `_uploadingSite + _uploadingInspiration`).
 *
 * `reporter(gallery)` is the picker's `onUploadingChanged`, the same function on every render; `holds()` is asked first
 * thing at the send and answers true when it must send nothing. The counts are the box's, not the last render's, so a
 * tap in the same moment a photo lands is judged by what is true now.
 */
export function useUploadWait() {
  const [state, setState] = useState<UploadWaitState>(NOTHING_UPLOADING);
  const [box] = useState(() => waitBox(setState));
  return { ...state, reporter: box.reporter, holds: box.holds, label: (own: string) => sendLabel(state, own) };
}
