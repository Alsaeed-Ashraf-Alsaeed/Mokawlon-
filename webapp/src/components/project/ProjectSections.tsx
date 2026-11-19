// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The blocks of a project's page in design F, drawn on the server for both of its pages (the customer's own and the
 * public one), in the app's order: the words on the top photo (`HeroWords`), the publisher under it, «وصف المشروع»,
 * «مواصفات المشروع», the reference photos, and «أضف صور الموقع» to a customer whose project has no site photo
 * (full_asked_service_page.dart). Every word is `PROJECT_PAGE`'s; the cards rise in one after another.
 */
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { safeImageUrl } from "@/lib/safe";
import { PROJECT_PAGE, referenceTitle, startLine } from "@/lib/models/projectPage";
import type { RequestBrief } from "@/lib/models/requestDetail";
import { READINESS_HINT, READINESS_LABEL, type RequestReadiness } from "@/lib/models/completeness";

type GlyphName =
  "description" | "specs" | "bulb" | "users" | "eye" | "calendar" | "clock" | "camera" | "bolt" | "verified" | "info";

const PATHS: Record<GlyphName, string> = {
  description: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  specs: "M9 11l2 2 4-4M5 4h14v16H5z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z",
  users: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M21 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  verified: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5M12 8h.01",
};

export function Glyph({ name, className = "size-4" }: { name: GlyphName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

const CARD = "rise-in rounded-3xl border border-card-edge bg-card p-5 shadow-soft sm:p-6";
const at = (i: number) => ({ "--i": i }) as React.CSSProperties;

function CardHeading({ icon, title }: { icon: GlyphName; title: string }) {
  return (
    <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
      <span className="grid size-8 place-items-center rounded-xl bg-tint text-accent"><Glyph name={icon} /></span>
      {title}
    </h2>
  );
}

/** The words on the top photo: the urgency while open, the status, «صور مرجعية» when the top shows those, the title
 *  (where the page has no heading of its own above it), the contract and the place, and the price. */
export function HeroWords({
  urgent, status, reference, title, place, price, onPhoto,
}: {
  urgent: boolean; status: React.ReactNode; reference: boolean; title?: string; place: string; price: string | null; onPhoto: boolean;
}) {
  return (
    <div className="flex max-w-3xl flex-col items-start gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
        {urgent && (
          <span className="flex items-center gap-1 rounded-full bg-[#C62828] px-2.5 py-1 text-white"><Glyph name="bolt" className="size-3.5" />{PROJECT_PAGE.urgent}</span>
        )}
        {status}
        {reference && (
          <span data-top-is-reference className="flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-white backdrop-blur-sm">
            <Glyph name="bulb" className="size-3.5" />{PROJECT_PAGE.reference}
          </span>
        )}
      </div>
      {title && <h1 className="text-balance text-h2 font-extrabold leading-tight drop-shadow-sm">{title}</h1>}
      <p className="text-sm text-white/80">{place}</p>
      <p
        data-project-price
        className={`rounded-xl px-3.5 py-1.5 text-base font-extrabold tabular-nums shadow-soft ${
          price === null ? "bg-black/35 text-white" : onPhoto ? "bg-accent text-white" : "bg-white text-accent"
        }`}
      >
        {price ?? PROJECT_PAGE.noBudget}
      </p>
    </div>
  );
}

/** Who posted it, right under the photo (the owner, 16 Nov 2026: «put the publisher avatar to the top below the
 *  image»), and the counts under them: offers, views, the start, and its age at the end. On a row the API answered it
 *  opens the publisher's public profile through the project (`href`: projectOwnerHref, the door `by-request`), and says
 *  so: «صاحب المشروع · عرض الملف» and a chevron, as the app's `opens`. */
export function PublisherBlock({
  heading, picture, offers, views, start, posted, href,
}: {
  heading: string; picture: string | null; offers: string; views: number; start: string | null; posted: string | null;
  href?: string | null;
}) {
  const shown = picture ? safeImageUrl(picture, "") : "";
  const who = (
    <>
        <span className="relative size-12 shrink-0 overflow-hidden rounded-full bg-tint ring-[3px] ring-tint/70">
          {shown ? (
            <Image src={shown} alt="" fill sizes="48px" className="object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-lg font-extrabold text-accent">{heading.trim().charAt(0)}</span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-extrabold text-ink">{heading}</p>
          <p className="text-sm text-ink-muted">{href ? PROJECT_PAGE.publisherOpens : PROJECT_PAGE.publisher}</p>
        </div>
        {href && (
          <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0 text-ink-faint transition-transform duration-fast group-hover/who:-translate-x-1" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        )}
    </>
  );
  return (
    <section data-publisher className={`${CARD} p-0 sm:p-0`} style={at(0)}>
      {href ? (
        <Link
          href={href}
          data-publisher-opens
          className="group/who flex items-center gap-3.5 rounded-t-[inherit] px-5 py-4 transition-colors duration-fast hover:bg-tint/50 sm:px-6"
        >
          {who}
        </Link>
      ) : (
        <div className="flex items-center gap-3.5 px-5 py-4 sm:px-6">{who}</div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/60 px-5 py-3 text-sm sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="flex items-center gap-1.5 font-bold text-accent"><Glyph name="users" />{offers}</span>
          {/* Older projects predate the counter and read 0: no count rather than a zero that says «ignored». */}
          {views > 0 && <span className="flex items-center gap-1.5 tabular-nums text-ink-muted"><Glyph name="eye" />{views}</span>}
          {start && <span className="flex items-center gap-1.5 text-ink-muted"><Glyph name="calendar" />{startLine(start)}</span>}
        </div>
        {posted && <span className="flex items-center gap-1.5 text-ink-faint"><Glyph name="clock" />{posted}</span>}
      </div>
    </section>
  );
}

/** The customer's words, and the trades it was filed under at their foot (eight at most, as the app's chips). */
export function DescriptionCard({ details, trades, tradeHref }: { details: string; trades: string[]; tradeHref?: (t: string) => string }) {
  return (
    <section data-description className={CARD} style={at(1)}>
      <CardHeading icon="description" title={PROJECT_PAGE.description} />
      {details && <p className="mt-4 whitespace-pre-line leading-relaxed text-ink">{details}</p>}
      {trades.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {trades.slice(0, 8).map((t) => (
            <li key={t}>
              {tradeHref ? (
                <Link href={tradeHref(t)} spinner={false} className="lift relative inline-block rounded-full bg-tint px-3 py-1 text-sm font-medium text-accent before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']">
                  {t}
                </Link>
              ) : (
                <span className="inline-block rounded-full bg-tint px-3 py-1 text-sm font-medium text-accent">{t}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The catalogue's answers, grouped as the form asked them; none where the project type is not the catalogue's. */
export function SpecsCard({ brief }: { brief: RequestBrief | null }) {
  if (!brief || brief.sections.length === 0) return null;
  return (
    <section data-specs className={CARD} style={at(2)}>
      <CardHeading icon="specs" title={PROJECT_PAGE.specs} />
      <p className="mt-1.5 text-sm text-ink-faint">{brief.typeLabel} · {brief.scopeLabel}</p>
      <div className="mt-3 space-y-5">
        {brief.sections.map((section) => (
          <div key={section.title}>
            <h3 className="mb-1.5 text-sm font-bold text-ink-muted">{section.title}</h3>
            <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {section.rows.map((row) => (
                <div key={row.label} className="flex justify-between gap-4 border-b border-line/60 py-2">
                  <dt className="text-sm text-ink-faint">{row.label}</dt>
                  <dd className="text-end text-sm font-semibold text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}

/** What the customer wants it to look like (the app's SitePhotoStrip over the reference photos). */
export function ReferenceStrip({ photos }: { photos: string[] }) {
  if (photos.length === 0) return null;
  return (
    <section data-reference className={CARD} style={at(3)}>
      <CardHeading icon="bulb" title={referenceTitle(photos.length)} />
      <ul className="-mx-1 mt-4 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
        {photos.map((src, i) => (
          <li key={`${src}:${i}`} className="rise-in shrink-0 snap-start" style={at(i)}>
            <a href={safeImageUrl(src)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl">
              <Image
                src={safeImageUrl(src)}
                alt={PROJECT_PAGE.referenceOne}
                width={220}
                height={165}
                className="aspect-[4/3] h-36 w-auto bg-tint object-cover transition-transform duration-slow hover:scale-105"
              />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-faint">{PROJECT_PAGE.referenceHint}</p>
    </section>
  );
}

/** To a customer whose project carries no site photo: a contractor who can see the site prices it (the app's
 *  `_addPhotosPrompt`). A suggestion, never a requirement; its button opens the project's form. */
export function AddSitePhotos({ href }: { href: string }) {
  return (
    <section data-add-photos className="rise-in flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-accent/35 bg-tint/60 p-5 sm:p-6" style={at(4)}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-accent shadow-soft"><Glyph name="camera" className="size-5" /></span>
        <div className="min-w-0">
          <p className="font-bold text-accent-strong">{PROJECT_PAGE.addPhotosTitle}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink">{PROJECT_PAGE.addPhotosBody}</p>
        </div>
      </div>
      <Link href={href} className="btn rounded-xl bg-white px-4 py-2 text-sm font-bold text-accent shadow-soft transition-transform duration-fast hover:-translate-y-0.5">
        {PROJECT_PAGE.addPhotosButton}
      </Link>
    </section>
  );
}

/** A band across the page under the top: «تم إلغاء هذا المشروع» to its parties, «مشروعك» to its publisher. */
export function PageBand({ tone, children }: { tone: "cancelled" | "own"; children: string }) {
  return (
    <p
      data-band={tone}
      className={`rise-in rounded-2xl px-4 py-2.5 text-center text-sm font-bold ${
        tone === "cancelled" ? "bg-red-50 text-red-800" : "bg-accent-soft text-accent-strong"
      }`}
    >
      {children}
    </p>
  );
}

/**
 * The app's readiness card (`_readinessCard`, «2-yes»: a contractor keeps it): how ready the project is to be priced, its
 * label over its hint, a check when it is «جاهز للتسعير». The page draws it to everyone but the project's publisher
 * (the owner, 16 Nov 2026: «remove the ready for deciding»).
 */
export function ReadinessCard({ readiness }: { readiness: RequestReadiness }) {
  const quotable = readiness === "quotable";
  return (
    <div data-readiness={readiness} className="flex items-start gap-3">
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-xl transition-colors duration-fast ${
          quotable ? "bg-tint text-accent" : "bg-black/5 text-ink-faint"
        }`}
      >
        <Glyph name={quotable ? "verified" : "info"} className="size-[1.125rem]" />
      </span>
      <div className="min-w-0">
        <p className={`font-bold ${quotable ? "text-accent" : "text-ink"}`}>{READINESS_LABEL[readiness]}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-ink-faint">{READINESS_HINT[readiness]}</p>
      </div>
    </div>
  );
}
