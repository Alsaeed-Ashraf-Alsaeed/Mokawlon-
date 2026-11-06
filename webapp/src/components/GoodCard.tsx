// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { goodPriceLabel, goodSlug, numericPrice, type GoodModel } from "@/lib/models/good";
import { safeImageUrl } from "@/lib/safe";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";

/**
 * One marketplace listing, as `lib/ui/widgets/good_card.dart` drew it (the app's Firebase build, removed in API-ONLY f4894927).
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
        className="panel lift flex h-full gap-4 p-5"
      >
        <Image
          src={safeImageUrl(good.imagesUrl)}
          alt=""
          width={96}
          height={96}
          className="size-20 shrink-0 rounded-2xl bg-tint object-cover"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-bold leading-snug text-ink">
            {good.name || "بدون اسم"}
          </h3>
          {(good.location || posted) && (
            <p className="mt-1 truncate text-sm text-ink-muted">
              {good.location}
              {good.location && posted && " · "}
              {posted && <span className="text-ink-faint">{posted}</span>}
            </p>
          )}
          {good.price && (
            <p
              className={`mt-2 truncate ${hasFigure ? "text-lg font-extrabold text-accent" : "text-sm text-ink-muted"}`}
            >
              {goodPriceLabel(good)}
            </p>
          )}
          {good.wasLargeEquipment && (
            <span className="mt-3 inline-block rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
              معدات ثقيلة
            </span>
          )}
          {!good.isAvailable && (
            <span className="ms-1.5 mt-3 inline-block rounded-full bg-black/5 px-2.5 py-1 text-xs text-ink-faint">
              غير متاح
            </span>
          )}
        </div>
      </CardLink>
    </li>
  );
}
