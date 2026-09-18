// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import type { IdeaTileView } from "@/lib/models/ideaView";
import { safeImageUrl } from "@/lib/safe";
import { VerifiedBadge } from "@/components/ContractorCard";

/**
 * One photograph in a gallery. It takes an `IdeaTileView` (10), which both databases map
 * into — never the Firestore photo, which carries its maker's phone.
 */
export function IdeaTile({ photo, index = 0 }: { photo: IdeaTileView; index?: number }) {
  return (
    <li className="rise-in" style={{ "--i": index % 6 } as React.CSSProperties}>
      <CardLink
        href={photo.href}
        className="panel lift group block h-full overflow-hidden"
      >
        <Image
          src={safeImageUrl(photo.imageUrl)}
          alt={photo.title || "صورة عمل"}
          width={480}
          height={480}
          className="aspect-square w-full bg-tint object-cover transition-transform duration-slow group-hover:scale-[1.05]"
        />
        <div className="p-4">
          {photo.title && (
            <p className="truncate text-sm font-bold">{photo.title}</p>
          )}
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-ink-faint">
            {photo.maker}
            {photo.verified && <VerifiedBadge />}
          </p>
        </div>
      </CardLink>
    </li>
  );
}
