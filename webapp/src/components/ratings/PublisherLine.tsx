// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import type { ReactNode } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import type { RatingSummary } from "@/lib/models/ratings";
import { safeImageUrl } from "@/lib/safe";
import { PublisherRatingLine } from "./PublisherRatingLine";

/** What holds the photo's place when the publisher set none: the goods' shop (listing_page.dart's storefront icon), or the
 *  person (RemoteAvatar's Icons.person, the property page's). */
export type PublisherMark = "shop" | "person";

function PublisherFace({ url, size, mark }: { url: string; size: number; mark: PublisherMark }) {
  if (url !== "") {
    return (
      <Image
        src={safeImageUrl(url)}
        alt=""
        width={size}
        height={size}
        sizes={`${size}px`}
        data-publisher-photo
        className="shrink-0 rounded-full bg-tint object-cover ring-2 ring-white shadow-soft transition-transform duration-fast group-hover:scale-110"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-publisher-mark={mark}
      className="flex shrink-0 items-center justify-center rounded-full bg-tint text-accent transition-transform duration-fast group-hover:scale-110"
      style={{ width: size, height: size }}
    >
      {mark === "shop" ? (
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 10l1.6-5.2A1 1 0 0 1 5.6 4h12.8a1 1 0 0 1 1 .8L21 10M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 20v-5h4v5" />
        </svg>
      ) : (
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2.2c-4.1 0-8 2.1-8 5v1.3h16v-1.3c0-2.9-3.9-5-8-5z" />
        </svg>
      )}
    </span>
  );
}

/**
 * An ad's publisher on the ad's own page, with their photo and their stars under the name, the whole row a way to their public
 * profile THROUGH the ad (listing_page.dart's _sellerLine, the door `by-listing`; property_page.dart's «المعلن» row, `by-property`;
 * the owner, 12 Nov 2026: «the property details page should have the avatar of the user who published it, tappable»). The photo is
 * the ad's own copy of it (S-C3: the detail's sellerImageUrl / advertiserImageUrl), sized to the row. `href` null draws the same
 * row with no way through (adPublisherHref: the door answers live ads only). `children` is the line's words; `after` stands
 * beside them (the official marks, on the property page).
 */
export function PublisherLine({
  href, imageUrl, size, mark, stars, after, children,
}: {
  href: string | null;
  imageUrl: string;
  size: number;
  mark: PublisherMark;
  stars: RatingSummary | null;
  after?: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      <PublisherFace url={imageUrl.trim()} size={size} mark={mark} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span data-publisher-name className={href ? "transition-colors duration-fast group-hover:text-accent" : undefined}>
            {children}
          </span>
          {after}
        </span>
        {stars && <PublisherRatingLine summary={stars} />}
      </span>
      {href && (
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="mt-1 shrink-0 text-ink-faint opacity-60 transition-[transform,opacity] duration-fast group-hover:-translate-x-1 group-hover:text-accent group-hover:opacity-100"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
      )}
    </>
  );
  if (href === null) {
    return (
      <div data-publisher-line="still" className="flex items-start gap-2.5">
        {body}
      </div>
    );
  }
  return (
    <Link
      href={href}
      data-publisher-line="link"
      className="group -mx-2 flex items-start gap-2.5 rounded-2xl px-2 py-1.5 transition-colors duration-fast hover:bg-tint/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99]"
    >
      {body}
    </Link>
  );
}
