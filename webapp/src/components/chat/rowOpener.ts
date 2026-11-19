// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE TOP CARD'S TAPS, without React: the site's half of the app's `_openAdvert` and `_openOffer` (chat_room_page.dart). A row's
 * tap reads what it is about first (`RowOpen`, chatAbout.ts) and opens the page the first answering read names; when none answers —
 * gone, not this visitor's to read, or no answer — the room says «لم يعد هذا العنصر متاحا» in the site's toast and stays. One read
 * at a time per row, as the app's `_openingAdvert` and `_openingOffer` hold theirs: a second tap while one is out does nothing. A
 * click the browser keeps (a modifier, another button) opens the row's link as it is, in a new tab or window, and reads nothing.
 */
import { ADVERT_GONE, type RowOpen } from "@/lib/models/chatAbout";

/** The two rows that read before they open; the milestones row opens its page straight away, as the app's does. */
export type OpenRow = "about" | "offer";

/** A click the browser keeps for itself: with a modifier, or not the main button (next/link's own `isModifiedEvent`). */
export function keptByBrowser(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
}

/** What a tap needs from its page: the reads' reader (`firstThatOpens`), the way to the page, and the room's toast. */
export interface OpenWays {
  read: (reads: readonly RowOpen[]) => Promise<string | null>;
  go: (href: string) => void;
  say: (text: string) => void;
}

export class RowOpener {
  private readonly out = new Set<OpenRow>();
  private readonly changed: (reading: ReadonlySet<OpenRow>) => void;

  /** `changed` hears which rows are reading, each time that changes, for the row's spinner. */
  constructor(changed: (reading: ReadonlySet<OpenRow>) => void) {
    this.changed = changed;
  }

  /** The row is reading now. */
  reading(row: OpenRow): boolean {
    return this.out.has(row);
  }

  /** The tap: the reads, then the page, or ADVERT_GONE said and nothing opened. A throw anywhere says the same (the app's catch). */
  async open(row: OpenRow, reads: readonly RowOpen[], ways: OpenWays): Promise<void> {
    if (this.out.has(row)) return;
    this.out.add(row);
    this.changed(new Set(this.out));
    try {
      const href = reads.length === 0 ? null : await ways.read(reads);
      if (href === null) ways.say(ADVERT_GONE);
      else ways.go(href);
    } catch {
      ways.say(ADVERT_GONE);
    } finally {
      this.out.delete(row);
      this.changed(new Set(this.out));
    }
  }
}
