// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * Where to ask once more for a private photograph that failed to load: an API one (a milestone's evidence, E5; a
 * message's, J5) not yet asked again; none otherwise. Each rides on `mk_at`, which lapses at fifteen minutes while the
 * page stays open, so one that fails is asked once more after one refresh, at an address the browser has not seen fail
 * (the routes read no query). A Firebase address carries its own token.
 */
export function photoRetry(url: string, src: string): string | null {
  return src === url && url.startsWith("/api/v1/") ? `${url}?again=1` : null;
}
