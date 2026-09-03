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
        className="group block overflow-hidden rounded-card border border-card-edge bg-card"
      >
        <Image
          src={safeImageUrl(photo.imageUrl)}
          alt={photo.title || "صورة عمل"}
          width={480}
          height={480}
          className="aspect-square w-full bg-tint object-cover transition-transform duration-slow group-hover:scale-[1.03]"
        />
        <div className="p-2.5">
          {photo.title && (
            <p className="truncate text-sm font-medium">{photo.title}</p>
          )}
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-faint">
            {photo.contractorName || photo.contractorPhone}
            {photo.contractorVerified && <VerifiedBadge />}
          </p>
        </div>
      </CardLink>
    </li>
  );
}
