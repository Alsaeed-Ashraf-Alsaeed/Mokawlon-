// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { projectPhotosLabel } from "@/lib/projectPhotos";
import { safeImageUrl } from "@/lib/safe";
import { agoLabel } from "@/lib/models/time";
import { AppLink as Link } from "@/components/nav/AppLink";
import type { PortfolioView } from "@/lib/models/contractorDetail";

/**
 * The grid the works sit in, on the profile and on the list of every work. A grid, not the phone's horizontal shelf:
 * a shelf exists because a phone has one column and no hover; on a desktop it hides most of the portfolio behind a
 * scroll gesture nobody performs with a mouse. Three up, with the images at a fixed ratio so mixed portrait and
 * landscape photos still align.
 */
export const WORKS_GRID = "grid grid-cols-2 gap-4 sm:grid-cols-3";

/** One past work: its cover, how many pictures it holds, its title, its note and when, as the app's PortfolioTile. */
export function WorkTile({ work: w }: { work: PortfolioView }) {
  return (
    <li className="panel lift relative overflow-hidden">
      {/* The project's page draws its album (C8). A stretched link, so the tile stays one target. */}
      {w.href && (
        <Link href={w.href} spinner={false} className="absolute inset-0 z-10" aria-label={w.title || "عمل سابق"} />
      )}
      {w.imageUrl && (
        <div className="relative">
          {/* Storage URLs live outside next/image's remotePatterns — same trade-off as the chat photos. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={safeImageUrl(w.imageUrl)}
            alt={w.title || "عمل سابق"}
            loading="lazy"
            className="aspect-[4/3] w-full bg-tint object-cover"
          />
          {/* One project, many pictures (PORTFOLIO-GALLERY, 0365): the cover, and how many it holds. */}
          {w.photoCount > 1 && (
            <span className="absolute bottom-2 start-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white tabular-nums">
              {projectPhotosLabel(w.photoCount)}
            </span>
          )}
        </div>
      )}
      <div className="p-4">
        {w.title && <p className="truncate text-sm font-bold">{w.title}</p>}
        {w.note && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">{w.note}</p>}
        {agoLabel(w.when) && <p className="mt-2 text-xs text-ink-faint">{agoLabel(w.when)}</p>}
      </div>
    </li>
  );
}
