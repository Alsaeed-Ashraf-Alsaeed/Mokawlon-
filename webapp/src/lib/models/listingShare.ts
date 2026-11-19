// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What «مشاركة» on a good's page sends: the app's `_share` (listing_page.dart), line for line — the market's name, the
// title, where it is, the price, and the page's address, so whoever receives it lands on the listing rather than on a
// paragraph. listingShare.test.ts holds the words to the Dart.

export interface ShareFacts {
  title: string;
  city: string | null;
  district: string | null;
  /** The price as the page draws it (`cardPriceLabel`). */
  priceLabel: string;
}

/** The message, its lines joined by a newline, ending in [url]. */
export function listingShareText(l: ShareFacts, url: string): string {
  const lines = ["عرض من سوق مقاولون:", ""];
  lines.push(l.title);
  const city = l.city?.trim() ?? "";
  if (city) {
    const district = l.district?.trim() ?? "";
    lines.push(`الموقع: ${l.city}${district ? ` — ${l.district}` : ""}`);
  }
  lines.push(`السعر: ${l.priceLabel}`);
  lines.push("");
  lines.push(url);
  return lines.join("\n");
}
