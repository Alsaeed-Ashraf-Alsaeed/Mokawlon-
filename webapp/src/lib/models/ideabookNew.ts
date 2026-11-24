// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * «دفتر جديد» ON THE SHELF PAGE (round 18, batch I): the app's `_create` (ideabooks_page.dart) and its title prompt
 * (`showIdeabookTitleDialog` over `showIdeaTextPrompt`), word for word, and the app's cleaning of the name (`Ideabook.cleanTitle`,
 * idea_model.dart). No React in it, so a test drives every line.
 *
 * The prompt is titled «دفتر جديد» with the hint «مثلا: تشطيب الدور الأرضي», starts with the name «أفكاري» in the field, takes at most 60
 * units, and answers «إلغاء» (nothing is made) or «حفظ» (also the return key). An empty name is not refused: it is «أفكاري».
 */
import { cutText } from "./chatOpen";

/** `showIdeabookTitleDialog` for a new book: its title, the field's hint and the two answers. */
export const NEW_BOOK_WORDS = {
  title: "دفتر جديد",
  hint: "مثلا: تشطيب الدور الأرضي",
  cancel: "إلغاء",
  save: "حفظ",
} as const;

/** `Ideabook.defaultTitle`: what the prompt starts with and what an empty name becomes. */
export const DEFAULT_BOOK_TITLE = "أفكاري";

/** `kMaxIdeabookTitleLength`: the prompt's `maxLength` and the cut of the name. */
export const MAX_BOOK_TITLE = 60;

/**
 * `Ideabook.cleanTitle`: trimmed, runs of white space collapsed to one space, an empty name the default, and cut to at most 60 UTF-16 units
 * without splitting a letter (`cutText`).
 */
export function cleanBookTitle(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed === "") return DEFAULT_BOOK_TITLE;
  return cutText(trimmed, MAX_BOOK_TITLE);
}
