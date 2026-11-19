// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What «انشر مشروعك» opens with when it is reached from an idea or from a book — the app's RequestFormPage's
// initialDetails, initialServices, initialInspiration and inspirationSource, as idea_photo_page.dart's
// _requestLikeThis and ideabook_page.dart's _requestFromBook hand them over. The site carries only the idea's or the
// book's id to the form, whose page reads them as the visitor (`requestStartFor`), so a crafted address cannot carry a
// foreign picture, or a foreign line, into a customer's project.

/** The app's buttons and their lines, word for word. */
export const REQUEST_LIKE_THIS = "اطلب عرض سعر لعمل مثل هذا";
export const REQUEST_FROM_BOOK = "اطلب عروض أسعار من هذا الدفتر";
export const SIGN_IN_TO_POST = "الرجاء تسجيل الدخول لنشر طلب";
export const CUSTOMERS_ONLY = "نشر الطلبات متاح لحسابات العملاء فقط";
export const ACCOUNT_UNREAD = "تعذر تحميل حسابك، حاول مرة أخرى";
export const BOOK_EMPTY = "أضف صورًا إلى الدفتر أولاً";

/** The form's gallery of them (request_form_page.dart): drawn only while it holds a photograph. */
export const INSPIRATION_LABEL = "صور مرجعية — الشكل المطلوب";
export const inspirationHint = (source: string | null): string => (source === null ? "من دفتر أفكارك" : `من ${source}`);

/** kMaxIdeaReferenceImages: what a book contributes to a request. */
export const MAX_IDEA_REFERENCE_IMAGES = 6;
/** The trades each door preselects: an idea's first three, a book's five most represented. */
export const IDEA_TRADES = 3;
export const BOOK_TRADES = 5;

export interface RequestStart {
  details: string | null;
  services: string[];
  inspiration: string[];
  /** Whose the photographs are, for the gallery's hint; none for the customer's own book of ideas. */
  source: string | null;
}

/** «اطلب عرض سعر لعمل مثل هذا»: the photograph, its first three trades, and «أعمال <contractor>» when it has a name. */
export function startFromIdea(p: { imageUrl: string; trades: readonly string[]; contractorName: string }): RequestStart {
  return {
    details: null,
    services: p.trades.slice(0, IDEA_TRADES),
    inspiration: [p.imageUrl],
    source: p.contractorName.trim() === "" ? null : `أعمال ${p.contractorName}`,
  };
}

interface BookItem {
  imageUrl: string;
  trades: readonly string[];
  /** The saver's own note (core's `note`, never the photograph's `photoNote`). */
  note: string;
}

/** Ideabook.trades: every trade in the book, most common first (a tie in the book's order). */
export function bookTrades(items: readonly BookItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const trade of item.trades) {
      const key = trade.trim();
      if (key === "") continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
}

/** Ideabook.referenceImages: the book's photographs, newest first, at most six. */
export const bookImages = (items: readonly { imageUrl: string }[]): string[] =>
  items.map((i) => i.imageUrl).filter((u) => u !== "").slice(0, MAX_IDEA_REFERENCE_IMAGES);

/** «اطلب عروض أسعار من هذا الدفتر»: the customer's own notes as the details, the book's five most represented trades,
 *  its newest six photographs, and its title as their source (_requestFromBook, _draftDetails). */
export function startFromBook(book: { title: string; items: readonly BookItem[] }): RequestStart {
  const notes = book.items.map((i) => i.note.trim()).filter((n) => n !== "");
  return {
    details: notes.length === 0 ? null : notes.join("\n"),
    services: bookTrades(book.items).slice(0, BOOK_TRADES),
    inspiration: bookImages(book.items),
    source: book.title,
  };
}

/** The line under the book's button (_requestBar). */
export function bookAttachLine(photos: number, count: number): string {
  return count > photos ? `سيُرفق أحدث ${photos} صور من ${count} مع طلبك` : `ستُرفق ${photos} صور مع طلبك ليراها المقاولون`;
}

/** Where each door opens the form: by the id of what it starts from. */
export const REQUEST_FORM = "/me/requests/new";
export const formFromIdea = (id: string) => `${REQUEST_FORM}?idea=${encodeURIComponent(id)}`;
export const formFromBook = (id: string) => `${REQUEST_FORM}?ideabook=${encodeURIComponent(id)}`;

/** An idea page's id from its canonical path (`/ideas/<id>`, the segment encoded once), or none. */
export function ideaIdOf(path: string): string | null {
  const m = /^\/ideas\/([^/?#]+)$/.exec(path);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/**
 * A tap on either door, as _requestLikeThis and _requestFromBook decide it: a guest is asked to sign in and nothing is
 * read; a signed-in visitor's account is read once (busy meanwhile), and one that cannot be read, or is not a
 * customer's, is told so in the app's words and stays; a customer's opens the form. A Firebase build has no role to
 * read here and opens the form, whose page decides.
 */
export async function startRequest(o: {
  signedIn: boolean;
  api: boolean;
  readRole: () => Promise<{ ok: true; role: unknown } | { ok: false }>;
  askSignIn: () => void;
  busy: (on: boolean) => void;
  say: (message: string, tone: "error" | "info") => void;
  open: () => void;
}): Promise<void> {
  if (!o.signedIn) {
    o.askSignIn();
    return;
  }
  o.busy(true);
  if (o.api) {
    const me = await o.readRole();
    if (!me.ok) {
      o.busy(false);
      o.say(ACCOUNT_UNREAD, "error");
      return;
    }
    if (me.role !== "customer") {
      o.busy(false);
      o.say(CUSTOMERS_ONLY, "info");
      return;
    }
  }
  // Busy until the form's page takes over.
  o.open();
}
