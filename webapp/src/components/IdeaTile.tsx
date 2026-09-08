// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import type { IdeaPhoto } from "@/lib/models/idea";
import { safeImageUrl } from "@/lib/safe";
import { VerifiedBadge } from "@/components/ContractorCard";

export function IdeaTile({ photo, index = 0 }: { photo: IdeaPhoto; index?: number }) {
  return (
    <li className="rise-in" style={{ "--i": index % 6 } as React.CSSProperties}>
      <CardLink
        href={`/ideas/${photo.id}`}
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
            {photo.contractorName || photo.contractorPhone}
            {photo.contractorVerified && <VerifiedBadge />}
          </p>
        </div>
      </CardLink>
    </li>
  );
}
