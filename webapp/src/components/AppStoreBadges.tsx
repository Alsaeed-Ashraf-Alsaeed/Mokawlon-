// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/appStore";

/**
 * The store badges.
 *
 * Drawn rather than served as Google's PNG artwork: the official badge asset is
 * a raster image in English with its own trademark rules, and on this site it
 * would be the only English, non-vector object on the page. This is the same
 * shape and the same information, in Arabic, at whatever size it is asked for.
 *
 * `rel="noopener"` because both open in a new tab — leaving the store and
 * coming back is not the flow anybody wants.
 */
export function AppStoreBadges({
  tone = "dark",
  className = "",
}: {
  /** `dark` for a light ground, `light` for the deep bands. */
  tone?: "dark" | "light";
  className?: string;
}) {
  const shell =
    tone === "light"
      ? "border-white/25 bg-white/10 text-white hover:border-white/60 hover:bg-white/15"
      : "border-line bg-card text-ink hover:border-accent/40 hover:shadow-lift";

  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <a
        href={PLAY_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`lift inline-flex items-center gap-3 rounded-2xl border px-5 py-3 transition-colors duration-fast ${shell}`}
      >
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" className="shrink-0">
          <path fill="#34a853" d="M3.6 2.1 14 12 3.6 21.9a1.9 1.9 0 0 1-.6-1.4V3.5c0-.55.23-1.05.6-1.4z" />
          <path fill="#4285f4" d="M14 12 3.6 2.1c.36-.34.85-.5 1.36-.36l11.2 6.4z" />
          <path fill="#fbbc04" d="M16.16 8.14 20.3 10.5c.9.52.9 1.82 0 2.34l-4.14 2.36L13.2 12z" />
          <path fill="#ea4335" d="M14 12 4.96 22.26c-.5.14-1 0-1.36-.36z" />
        </svg>
        <span className="text-start leading-tight">
          <span className={`block text-[11px] ${tone === "light" ? "text-white/60" : "text-ink-faint"}`}>
            حمّل التطبيق من
          </span>
          <span className="block text-[15px] font-bold">Google Play</span>
        </span>
      </a>

      {APP_STORE_URL && (
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`lift inline-flex items-center gap-3 rounded-2xl border px-5 py-3 transition-colors duration-fast ${shell}`}
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
            <path d="M16.4 12.5c0-2.2 1.8-3.3 1.9-3.3-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8-.7 0-1.8-.8-2.9-.8-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.1 9 .7 1.1 1.6 2.3 2.8 2.3 1.1 0 1.5-.7 2.9-.7 1.3 0 1.7.7 2.9.7 1.2 0 1.9-1.1 2.6-2.2.8-1.2 1.2-2.4 1.2-2.5-.1 0-2.2-.9-2.2-3.8zM14.2 5.9c.6-.8 1-1.8.9-2.9-.9 0-2 .6-2.6 1.4-.6.7-1.1 1.8-.9 2.8 1 .1 2-.5 2.6-1.3z" />
          </svg>
          <span className="text-start leading-tight">
            <span className={`block text-[11px] ${tone === "light" ? "text-white/60" : "text-ink-faint"}`}>
              حمّل التطبيق من
            </span>
            <span className="block text-[15px] font-bold">App Store</span>
          </span>
        </a>
      )}
    </div>
  );
}
