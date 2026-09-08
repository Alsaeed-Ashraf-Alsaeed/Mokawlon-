// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A marketplace listing, ported from
 * `mobile-app/lib/data/models/good_model.dart`.
 *
 * Stored at `users/{sellerPhone}/goods/{date}` and read through a
 * **collection-group** query, so the document id is a date string and the
 * seller is `phone` inside the document rather than the parent path.
 */
import { asBool, asString } from "./parse";
import { decodeSegment } from "@/lib/safe";

export interface GoodModel {
  /** The parent document's id — the seller's phone. Not in the payload. */
  sellerPhone: string;
  /** Document id: the creation date string, used as the sort key. */
  date: string;
  name: string;
  comment: string;
  /** Semantically numeric but stored as text — production documents hold both
   *  numbers and free text ("قابل للتفاوض", "٥٠٠٠ ريال"). Parsing this eagerly
   *  used to take the whole goods page down. See {@link numericPrice}. */
  price: string;
  imagesUrl: string;
  /** The seller's phone as written into the document. */
  phone: string;
  user: string;
  wasLargeEquipment: boolean;
  /** Null means "unfiltered", not "unknown" — the UI treats it that way. */
  location: string | null;
  isAvailable: boolean;
}

export function goodFromJson(
  e: Record<string, unknown>,
  opts: { id?: string; sellerPhone?: string } = {},
): GoodModel {
  return {
    sellerPhone: opts.sellerPhone ?? asString(e.phone),
    date: opts.id ?? asString(e.date),
    name: asString(e.name),
    comment: asString(e.comment),
    price: asString(e.price),
    imagesUrl: asString(e.imagesUrl),
    phone: asString(e.phone),
    user: asString(e.user),
    wasLargeEquipment: asBool(e.wasLargeEquipment),
    location: e.location === null || e.location === undefined ? null : asString(e.location),
    // Absent field means available.
    isAvailable: asBool(e.isAvailable, true),
  };
}

/**
 * The numeric price, or null when the field holds no usable number.
 *
 * Ported line for line from `parseLoosePrice` in
 * `mobile-app/lib/data/models/json_parsing.dart`. Sellers type prices in
 * Arabic-Indic digits, with Arabic separators, as ranges, or as words, and the
 * app reads them all rather than rejecting the listing or crashing the page.
 *
 * "5,000 ريال" → 5000 · "٥٠٠٠ ريال" → 5000 · "من 500 إلى 1000" → 500
 * (a range sorts by its lower bound) · "حسب الطلب" → null (sorts last, not free).
 */
export function parseLoosePrice(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Fold Arabic-Indic (٠-٩) and Eastern Arabic (۰-۹) digits into ASCII, and the
  // Arabic decimal/thousands separators into their ASCII equivalents.
  let folded = "";
  for (const ch of trimmed) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0660 && c <= 0x0669) folded += String.fromCharCode(c - 0x0660 + 0x30);
    else if (c >= 0x06f0 && c <= 0x06f9) folded += String.fromCharCode(c - 0x06f0 + 0x30);
    else if (c === 0x066b) folded += "."; // ٫ Arabic decimal separator
    else if (c === 0x066c || c === 0x0027) folded += ","; // ٬ Arabic thousands separator
    else folded += ch;
  }

  const match = folded.match(/\d+(?:[.,]\d+)*/);
  if (!match) return null;
  let number = match[0];

  // Every comma with a three-digit group after it is a thousands mark; anything
  // else comma-shaped is a decimal comma.
  if (number.includes(",")) {
    const thousands = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number);
    number = thousands ? number.replaceAll(",", "") : number.replaceAll(",", ".");
  }

  // "5.000.000" is European-style thousands; "1.2.3" is not a number at all.
  if ((number.match(/\./g) ?? []).length > 1) {
    if (!/^\d{1,3}(?:\.\d{3})+$/.test(number)) return null;
    number = number.replaceAll(".", "");
  }

  const parsed = Number(number);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export const numericPrice = (g: GoodModel): number | null =>
  parseLoosePrice(g.price);

/**
 * The price as it should be *shown*.
 *
 * `price` is free text and stays that way — sellers write "قابل للتفاوض" or
 * "من ٥٠٠ إلى ١٠٠٠", and rewriting that into a figure would invent a precision
 * the listing does not have. But a seller who typed just "120" produced a
 * listing whose price rendered as a bare "120" at heading size: a number with
 * no unit, which on a marketplace is worse than no price at all.
 *
 * So the unit is appended in exactly one case — when the seller wrote digits
 * and nothing else. Any letter in the string means they chose their own
 * wording (including "٥٠٠٠ ريال", which must not become "٥٠٠٠ ريال ريال"), and
 * their wording wins.
 *
 * `\p{L}` needs the `u` flag and covers Arabic and Latin alike; testing for
 * `[a-zA-Z]` would have let "قابل للتفاوض" through as "digits only".
 */
export function goodPriceLabel(g: GoodModel): string {
  const raw = g.price.trim();
  if (!raw) return "";
  if (/\p{L}/u.test(raw)) return raw;
  return parseLoosePrice(raw) === null ? raw : `${raw} ريال`;
}

/** A stable URL id from the two values that key a listing document. */
export const goodSlugFor = (sellerPhone: string, date: string): string =>
  `${encodeURIComponent(sellerPhone)}__${encodeURIComponent(date)}`;

/** A stable URL id for a listing: the seller and the date that key it. */
export const goodSlug = (g: GoodModel): string =>
  goodSlugFor(g.sellerPhone, g.date);

export function parseGoodSlug(
  slug: string,
): { sellerPhone: string; date: string } | null {
  const i = slug.indexOf("__");
  if (i <= 0) return null;
  return {
    sellerPhone: decodeSegment(slug.slice(0, i)),
    date: decodeSegment(slug.slice(i + 2)),
  };
}
