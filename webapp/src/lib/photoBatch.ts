// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The photo picker's uploads, as the app's `SitePhotoPicker` sends them since 931ad3dd and 10875792: the files picked
 * together go up one after another, each joins the list the moment ITS upload lands, and the form is told how many are
 * still on their way, so it can hold its send until they are in. A photo joins the list only once uploaded, and the
 * owner's project of 18 Nov 2026 was posted while its photo was still going up: it went out with none.
 *
 * Pure, so the order the form hears things in is tested without a browser: the photo first, then the count (the form
 * never sees «nothing uploading» before the photo is in its list); a failed photo still brings the count down; a
 * picker that leaves mid-upload says «0» once and nothing after (the Dart's dispose), so no form waits for good on a
 * picker that is gone.
 */

/** How many of a picker's photos are still uploading, told to its form each time the number changes. */
export interface UploadCounter {
  /** The number now. */
  readonly left: number;
  /** False once the picker is gone: nothing it was sending lands after that. */
  readonly live: boolean;
  set(n: number): void;
  /** The picker leaves: «0» once if photos were still on their way, and the counter says nothing after. */
  gone(): void;
}

export function uploadCounter(report: (n: number) => void): UploadCounter {
  let left = 0;
  let live = true;
  return {
    get left() {
      return left;
    },
    get live() {
      return live;
    },
    set(n: number) {
      if (!live || n === left) return;
      left = n;
      report(n);
    },
    gone() {
      if (!live) return;
      live = false;
      if (left > 0) {
        left = 0;
        report(0);
      }
    },
  };
}

/**
 * Each item sent in turn, in the order picked (`site_photos.dart`'s loop: over a Saudi mobile connection an upload is
 * seconds a photo, and one landing after another is the difference between «it is working» and «it has frozen»).
 * `send` answers the photo's address, or null when its upload failed (it says why itself). `settled` hears each item
 * once, with its address or null, BEFORE the counter comes down; after the picker is gone it hears nothing.
 */
export async function uploadInTurn<T>(
  items: readonly T[],
  send: (item: T) => Promise<string | null>,
  settled: (item: T, url: string | null) => void,
  counter: UploadCounter,
): Promise<void> {
  counter.set(counter.left + items.length);
  for (const item of items) {
    let url: string | null = null;
    try {
      url = await send(item);
    } catch {
      url = null;
    }
    if (!counter.live) return;
    settled(item, url || null);
    counter.set(Math.max(0, counter.left - 1));
  }
}

/** The list with a landed photo at its end, never past the picker's ceiling (the server refuses one more). */
export function withLanded(list: readonly string[], url: string, max: number): string[] {
  return list.length >= max ? [...list] : [...list, url];
}
