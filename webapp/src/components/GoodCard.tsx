import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { goodSlug, numericPrice, type GoodModel } from "@/lib/models/good";
import { safeImageUrl } from "@/lib/safe";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";

/**
 * One marketplace listing, matching `lib/ui/widgets/good_card.dart`.
 *
 * The price is shown as the seller wrote it, not as a parsed number: sellers
 * write "قابل للتفاوض" or "من ٥٠٠ إلى ١٠٠٠", and rewriting that into a figure
 * would invent a precision the listing does not have. `numericPrice` exists for
 * sorting, not for display.
 */
export function GoodCard({ good, index = 0 }: { good: GoodModel; index?: number }) {
  const hasFigure = numericPrice(good) !== null;
  // The document id *is* the creation date — see the model note.
  const posted = agoLabel(parseStamp(good.date));

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={`/marketplace/${goodSlug(good)}`}
        className="card flex h-full gap-3 p-3 transition-shadow duration-fast hover:shadow-md"
      >
        <Image
          src={safeImageUrl(good.imagesUrl)}
          alt=""
          width={72}
          height={72}
          className="size-18 shrink-0 rounded-xl bg-tint object-cover"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-ink">{good.name || "بدون اسم"}</h3>
          {(good.location || posted) && (
            <p className="mt-0.5 truncate text-sm text-ink-muted">
              {good.location}
              {good.location && posted && " · "}
              {posted && <span className="text-ink-faint">{posted}</span>}
            </p>
          )}
          {good.price && (
            <p
              className={`mt-1 truncate text-sm ${hasFigure ? "font-semibold text-accent" : "text-ink-muted"}`}
            >
              {good.price}
            </p>
          )}
          {good.wasLargeEquipment && (
            <span className="mt-1.5 inline-block rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
              معدات ثقيلة
            </span>
          )}
          {!good.isAvailable && (
            <span className="mt-1.5 ms-1.5 inline-block rounded-pill bg-black/5 px-2 py-0.5 text-xs text-ink-faint">
              غير متاح
            </span>
          )}
        </div>
      </CardLink>
    </li>
  );
}
