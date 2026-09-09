// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Refuses obviously objectionable text before it is written anywhere — the web
 * half of `mobile-app/lib/logic/moderation/content_filter.dart`.
 *
 * **Why this exists on the site at all.** App Store Guideline 1.2 asks a
 * user-generated-content app for a filter, and the Flutter app has had one for
 * a while. The site had none — so the same account, posting the same request,
 * was filtered on the phone and unfiltered in the browser. That was already
 * wrong when the site could only post a paragraph through `/request-quote`;
 * `RequestForm` widened it to a brief with free text in several places, which
 * is what made porting this the cheaper option than continuing to explain it.
 *
 * ## What this is not
 *
 * A word list is not moderation. It cannot read intent, it cannot judge a
 * photo, and anyone determined to get a slur through will space it out. The
 * real safety net is still the reports collection and a human reading it. This
 * stops casual abuse at the point of typing, which is where most of it happens.
 *
 * ## Matching
 *
 * Arabic is folded first — أ/إ/آ, ة/ه and ى/ي variants and any harakat cannot
 * slip a term past the list. Latin is lowercased and common letter-for-digit
 * substitutions undone, so `sh1t` reads as `shit`.
 *
 * Matching is on whole words, not substrings, and that distinction is the whole
 * difference between a filter people tolerate and one they route around: the
 * English `ass` sits inside "assessment", "class" and "passage", and the Arabic
 * نيك inside "الأمريكنيك". A substring match would reject all of them and teach
 * users the filter is broken.
 *
 * The blocked list is pinned against the Dart's by `contentFilter.test.ts`: two
 * lists that drift are one product with two standards.
 */

/** Folds the spelling variants Arabic input actually varies in. Mirrors
 *  `normalizeArabic` in `mobile-app/lib/data/arabic_text.dart`. */
export function normalizeArabic(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0)!;
    if (code === 0x0640) continue; // tatweel
    if (code >= 0x064b && code <= 0x0652) continue; // harakat through sukun
    out += FOLDINGS[code] ?? ch;
  }
  return out.trim();
}

const FOLDINGS: Record<number, string> = {
  0x0623: "ا", // أ
  0x0625: "ا", // إ
  0x0622: "ا", // آ
  0x0671: "ا", // ٱ
  0x0629: "ه", // ة
  0x0649: "ي", // ى
  0x0626: "ي", // ئ
  0x0624: "و", // ؤ
  0x0621: "ا", // ء
};

/** Longest first, so "وال" is tried before "و". */
const PROCLITICS = ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ل", "ك"];

const fold = (words: string[]) => words.map((w) => normalizeArabic(w.toLowerCase()));

/**
 * Terms rejected outright. KEEP IN SYNC with `_blocked` in the Dart.
 *
 * Deliberately short and unambiguous. Every entry is a word with no innocent
 * reading in a construction marketplace. Borderline words are left out on
 * purpose: a false positive on a legitimate project description costs a real
 * user a sale and teaches them to distrust the app, while a false negative is
 * still caught by the report button. كلب, حمار, غبي, مص and ابن are all absent
 * for exactly that reason.
 */
export const BLOCKED: ReadonlySet<string> = new Set([
  ...fold([
    "كس", "كسم", "كسمك", "طيز", "زبر", "نيك", "ناك", "انيك", "ينيك",
    "متناك", "متناكه", "شرموط", "شرموطه", "شراميط", "عاهر", "عاهره",
    "قحبه", "قحاب", "خول", "لوطي", "زاني", "زانيه", "سكس", "عرص", "معرص",
    "منيك", "منيوك", "اغتصاب",
  ]),
  "fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch",
  "bastard", "cunt", "dick", "cock", "pussy", "whore", "slut", "porn",
  "porno", "sex", "anal", "blowjob", "nigger", "nigga", "faggot", "retard",
  "rape", "rapist", "asshole",
]);

/** Splits text into comparable words. */
function tokenize(text: string): string[] {
  const folded = normalizeArabic(text.toLowerCase());
  const deLeetified = folded
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");
  // Defined by what a separator is NOT, so Arabic survives the split.
  return deLeetified.split(/[^؀-ۿa-z0-9]+/).filter(Boolean);
}

/**
 * Whether a token is blocked, allowing for Arabic proclitics.
 *
 * Arabic joins the definite article and several one-letter particles to the
 * word, so "القحبه" is one token where English would have given two — comparing
 * the bare token let every blocked word through simply by being written with
 * "ال", which is how it is normally written.
 *
 * Only the prefix is stripped, never a suffix, and the remainder must match a
 * full entry. That keeps real construction vocabulary safe: "الكسارة" strips to
 * "كساره", which is not "كس", so it posts.
 */
function matches(token: string): boolean {
  if (BLOCKED.has(token)) return true;
  for (const prefix of PROCLITICS) {
    if (token.length > prefix.length && token.startsWith(prefix)) {
      if (BLOCKED.has(token.slice(prefix.length))) return true;
    }
  }
  return false;
}

/**
 * Null when the text may be posted, or a ready-to-show Arabic message.
 *
 * The message deliberately does not repeat the matched word back: quoting a
 * slur into an alert puts it on screen, which is what we are preventing.
 */
export function rejectionReason(text: string | null | undefined): string | null {
  if (!text || !text.trim()) return null;
  for (const token of tokenize(text)) {
    if (matches(token)) {
      return "تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.";
    }
  }
  return null;
}

/** Several fields as one submission, returning the first problem. A request is
 *  one post from the user's point of view, so a description that passes and a
 *  title that does not is a single rejection, not two. */
export function rejectionReasonForAll(
  fields: (string | null | undefined)[],
): string | null {
  for (const field of fields) {
    const reason = rejectionReason(field);
    if (reason) return reason;
  }
  return null;
}
