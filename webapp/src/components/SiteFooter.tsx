// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { PLACES } from "@/lib/cities";
import { TOP_TRADES } from "@/lib/generated/services";
import Image from "next/image";
import { AppStoreBadges } from "@/components/AppStoreBadges";
import { SBC_SEAL_CLEARANCE } from "@/lib/sbcSeal";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import type { ReactNode } from "react";

/**
 * Whether a footer link is prefetched. Next prefetches every link that scrolls into view, and the complaints pages are
 * still Firebase's: in a build for the new backend, prefetching /complaints brought the build's Firestore chunk — about
 * 570 KB, 170 KB gzipped — onto every page whose footer came into view (the W-2o review's O1). Not prefetched there until
 * those pages move; a tap still opens them. A Firebase build reads Firestore everywhere and prefetches as before.
 */
export function footerPrefetch(href: string): false | undefined {
  return builtSignIn === "api" && (href === "/complaints" || href.startsWith("/complaints/")) ? false : undefined;
}

/**
 * The footer.
 *
 * What it replaced was one line: a copyright string and five links in a row,
 * 32px of padding, on white. That is the footer of an app's "about" screen —
 * on a phone there is nothing below the fold to put in a footer, so it holds
 * the legal minimum and stops.
 *
 * On the web the footer is load-bearing twice over. It is where a visitor who
 * scrolled to the bottom without finding what they came for gets a second
 * chance at the whole site, and it is the densest internal-linking surface
 * there is — every page linking to the main city and trade landing pages is
 * most of how those pages get crawled at all. The sitemap already lists them;
 * a link from every page is what gives them weight.
 *
 * Four columns, then the city and trade strips, then the brand's name set
 * large and fading into the ground, then the legal row — on the deep mesh with
 * a grain, so the page has a visible, lit end rather than a dark rectangle.
 *
 * On a phone the six link groups fold (worker V12, 19 Nov 2026): each is a
 * `<details>` (globals.css `.footer-fold`), one row that opens on a tap, so the
 * footer is the brand, six rows and the legal line instead of 1,700px of links.
 * Closed, a group's links are still the page's markup: a crawler follows them
 * and find-in-page opens the row that holds a match. From sm the summary goes
 * and the group is the open column it always was, through `::details-content`.
 */

const SUPPORT_PHONE = "+966559020008";
const SUPPORT_PHONE_DISPLAY = "‎+966 55 902 0008";

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "العقارات",
    links: [
      { href: "/properties", label: "كل العقارات" },
      { href: "/properties?offer=sale", label: "عقارات للبيع" },
      { href: "/properties?offer=rent", label: "عقارات للإيجار" },
      { href: "/properties?offer=wanted", label: "مطلوب عقار" },
      { href: "/me/properties/new", label: "أضف عقارك" },
    ],
  },
  {
    title: "المقاولون",
    links: [
      { href: "/contractors", label: "دليل المقاولين" },
      { href: "/trades", label: "التخصصات" },
      { href: "/ideas", label: "أفكار وأعمال سابقة" },
      { href: "/request-quote", label: "اطلب عروض أسعار" },
      { href: "/requests", label: "طلبات المشاريع" },
    ],
  },
  {
    title: "أدوات وخدمات",
    links: [
      { href: "/marketplace", label: "سوق المواد والمعدات" },
    ],
  },
  {
    title: "المنصة",
    links: [
      { href: "/support", label: "الدعم والمساعدة" },
      // Reachable from every page of the site, which is the point: a
      // complaints channel a visitor has to go looking for is one REGA counts
      // as absent. See webapp/src/app/complaints/page.tsx.
      { href: "/complaints", label: "تقديم شكوى" },
      { href: "/complaints/track", label: "متابعة شكوى" },
      { href: "/complaints/policy", label: "سياسة معالجة الشكاوى" },
      { href: "/join", label: "إنشاء حساب" },
      { href: "/login", label: "تسجيل الدخول" },
      { href: "/terms", label: "الشروط والأحكام" },
      { href: "/privacy", label: "سياسة الخصوصية" },
    ],
  },
];

/** The cities worth a link from every page. Ordered as `PLACES` is, capped —
 *  a footer that lists all 200 is a footer nobody reads and a link graph with
 *  no signal in it. */
const FOOTER_CITIES = PLACES.slice(0, 12);

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mesh-deep grain relative isolate mt-auto overflow-hidden">
      {/* A hairline of light along the top edge, where the page meets the ground. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgb(187_222_192/0.45),transparent)]"
      />

      <Container width="wide" className="pb-10 pt-[var(--section-y-tight)]">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_2.6fr]">
          {/* Brand */}
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <Image
                src="/brand/icon_logo.png"
                alt=""
                width={38}
                height={38}
                className="size-9 rounded-xl bg-white/10 object-contain p-1 ring-1 ring-white/15"
              />
              <span className="text-lg font-extrabold text-white">مقاولون</span>
            </div>
            <p className="mt-4 leading-relaxed text-white/60">
              منصة سعودية تجمع العقارات المرخّصة والمقاولين الموثوقين في مكان
              واحد — اعرض عقارك، اعثر على مشتري أو مستأجر، واطلب عروض أسعار من
              مقاولين في مدينتك.
            </p>

            <dl className="glass-deep mt-7 space-y-2.5 rounded-2xl p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <dt className="text-white/45">الدعم:</dt>
                <dd>
                  <a
                    href={`tel:${SUPPORT_PHONE}`}
                    className="relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] font-semibold text-white transition-colors hover:text-tint"
                    dir="ltr"
                  >
                    {SUPPORT_PHONE_DISPLAY}
                  </a>
                </dd>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <dt className="text-white/45">أوقات العمل:</dt>
                <dd className="text-white/70">الأحد – الخميس، 9 ص – 6 م</dd>
              </div>
            </dl>

            {/* The store badge and the support line share one row wherever the column holds both (364px: a 412px
                Android's 372px column does, the desktop's 384px does; a 390px phone's 350px wraps them), so the brand
                block is a row shorter there; the row's gap is the only space between them, on one line or two. */}
            <div data-footer-reach="" className="mt-7 flex flex-wrap items-center gap-3">
              <AppStoreBadges tone="light" />

              <a
                href={`https://wa.me/${SUPPORT_PHONE.replace("+", "")}`}
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-4 py-2 text-sm max-sm:min-h-11 font-semibold text-white transition-[background-color,border-color,transform,translate] duration-fast hover:-translate-y-0.5 hover:border-white/50 hover:bg-white/10"
              >
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.45 1.32 4.95L2 22l5.22-1.37a9.9 9.9 0 0 0 4.82 1.23h.01c5.5 0 9.96-4.46 9.96-9.96 0-2.66-1.04-5.16-2.92-7.04A9.88 9.88 0 0 0 12.04 2zm0 1.82c2.18 0 4.23.85 5.77 2.39a8.1 8.1 0 0 1 2.39 5.77c0 4.5-3.66 8.15-8.16 8.15a8.15 8.15 0 0 1-4.15-1.14l-.3-.18-3.1.81.83-3.02-.19-.31a8.11 8.11 0 0 1-1.25-4.32c0-4.5 3.66-8.15 8.16-8.15zm-2.4 4.1c-.16 0-.42.06-.64.3-.22.24-.85.83-.85 2.02 0 1.19.87 2.34.99 2.5.12.16 1.7 2.6 4.13 3.64.58.25 1.03.4 1.38.51.58.19 1.11.16 1.53.1.47-.07 1.43-.58 1.63-1.15.2-.57.2-1.05.14-1.15-.06-.1-.22-.16-.46-.28-.24-.12-1.43-.71-1.65-.79-.22-.08-.38-.12-.54.12-.16.24-.62.79-.76.95-.14.16-.28.18-.52.06-.24-.12-1.02-.38-1.94-1.2-.72-.64-1.2-1.43-1.34-1.67-.14-.24-.02-.37.1-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.53-1.31-.74-1.79-.19-.46-.39-.4-.53-.41h-.5z" />
                </svg>
                راسلنا على واتساب
              </a>
            </div>
          </div>

          {/* Sitemap */}
          <nav aria-label="خريطة الموقع" className="grid border-t border-white/10 sm:grid-cols-4 sm:gap-x-6 sm:gap-y-9 sm:border-t-0">
            {COLUMNS.map((col) => (
              <details key={col.title} className="footer-fold group/fold border-b border-white/10 sm:border-b-0">
                <FoldSummary>{col.title}</FoldSummary>
                <h2 className="footer-fold-title items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-tint">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-tint shadow-[0_0_10px_rgba(187,222,192,0.8)]" />
                  {col.title}
                </h2>
                <ul className="grid grid-cols-2 gap-x-4 pb-4 text-sm sm:mt-4 sm:block sm:space-y-2.5 sm:pb-0">
                  {col.links.map((l) => (
                    <li key={l.href + l.label}>
                      <Link
                        href={l.href}
                        prefetch={footerPrefetch(l.href)}
                        spinner={false}
                        className="inline-block py-3 text-white/65 transition-[color,transform,translate] duration-fast hover:-translate-x-0.5 hover:text-white sm:py-0"
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </nav>
        </div>

        {/* The internal-link strips. Two rows of quiet links that give every
            city and trade landing page an inbound link from every page on the
            site — the cheapest ranking work there is, and it costs a reader
            nothing because it sits below everything they came for. */}
        <div className="sm:mt-14 sm:space-y-6 sm:border-t sm:border-white/10 sm:pt-9">
          <LinkStrip
            title="مقاولون حسب المدينة"
            links={FOOTER_CITIES.map((c) => ({
              href: `/contractors/${encodeURIComponent(c)}`,
              label: c,
            }))}
          />
          <LinkStrip
            title="أشهر التخصصات"
            links={TOP_TRADES.map((t) => ({
              href: `/trades/${encodeURIComponent(t)}`,
              label: t,
            }))}
          />
        </div>
        {/* The name, set large and fading into the ground: decoration, the
            brand's own word, read once already in the column above. */}
        <p
          aria-hidden="true"
          className="pointer-events-none mt-14 select-none bg-[linear-gradient(180deg,rgb(255_255_255/0.2),rgb(255_255_255/0.02)_78%)] bg-clip-text text-center text-[clamp(4.5rem,17vw,14rem)] font-extrabold leading-[0.95] tracking-tight text-transparent"
        >
          مقاولون
        </p>
      </Container>

      {/* The last row of every page, and the Saudi Business Center's badge is fixed over its corner: the
          padding below keeps the row, «تقديم شكوى» in it, clear of the badge where no scroll can move it. */}
      <div data-seal-clearance="" className="border-t border-white/10" style={{ paddingBottom: SBC_SEAL_CLEARANCE }}>
        <Container width="wide" className="flex flex-wrap items-center justify-between gap-4 pt-6 text-[13px]">
          <p className="text-white/45">
            © {year} مقاولون. جميع الحقوق محفوظة.
          </p>
          <nav aria-label="روابط قانونية" className="flex flex-wrap gap-x-6 gap-y-2 max-sm:gap-y-6">
            <Link href="/terms" spinner={false} className="relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] text-white/55 transition-colors hover:text-white">
              الشروط والأحكام
            </Link>
            <Link href="/privacy" spinner={false} className="relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] text-white/55 transition-colors hover:text-white">
              سياسة الخصوصية
            </Link>
            <Link href="/support" spinner={false} className="relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] text-white/55 transition-colors hover:text-white">
              الدعم
            </Link>
            {/* In the legal strip as well as the sitemap above. This is the
                row a regulator's eye goes to, and the complaints channel
                belongs beside the terms it is the remedy for. */}
            <Link href="/complaints" prefetch={footerPrefetch("/complaints")} spinner={false} className="relative before:absolute before:-inset-x-2 before:inset-y-[calc(50%-1.375rem)] before:content-[''] text-white/55 transition-colors hover:text-white">
              تقديم شكوى
            </Link>
          </nav>
        </Container>
      </div>
    </footer>
  );
}

/** A fold's row on a phone: the group's name with the columns' lit dot, and a chevron that turns over as it opens.
 *  Gone from sm, where the group's heading stands in its place (globals.css `.footer-fold`). */
function FoldSummary({ children }: { children: ReactNode }) {
  return (
    <summary className="footer-fold-summary items-center justify-between gap-3 py-4 text-[13px] font-bold tracking-wider text-tint">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-tint shadow-[0_0_10px_rgba(187,222,192,0.8)]" />
        {children}
      </span>
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-white/50 transition-transform duration-medium ease-emphasized group-open/fold:rotate-180"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </summary>
  );
}

function LinkStrip({
  title,
  links,
}: {
  title: string;
  links: { href: string; label: string }[];
}) {
  return (
    <details className="footer-fold group/fold border-b border-white/10 sm:border-b-0">
      <FoldSummary>{title}</FoldSummary>
      <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-baseline sm:gap-6 sm:pb-0">
        <h2 className="footer-fold-title shrink-0 text-[13px] font-bold text-white/40">{title}</h2>
        <ul className="flex flex-wrap gap-x-1 gap-y-1.5">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                spinner={false}
                className="inline-block rounded-full border border-transparent px-2.5 py-1 text-[13px] max-sm:py-[11px] text-white/55 transition-colors duration-fast hover:border-white/15 hover:bg-white/10 hover:text-white"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
