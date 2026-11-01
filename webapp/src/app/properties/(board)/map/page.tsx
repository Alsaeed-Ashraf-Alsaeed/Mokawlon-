// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PropertiesMap } from "@/components/map/PropertiesMap";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";

export const metadata: Metadata = {
  title: "خريطة العقارات",
  description:
    "كل العقارات المعروضة للبيع والإيجار في السعودية على خريطة واحدة — تصفح حسب المنطقة واضغط على أي تجمّع لرؤية الإعلانات فيه.",
  alternates: { canonical: "/properties/map" },
};

type Search = Promise<{ offer?: string }>;

/**
 * The map board.
 *
 * No `PageHero` here, deliberately: a map is a workspace, not an article, and
 * a 380px masthead above it pushed the in-view list off the bottom of the
 * screen — the one panel that tells you what you are looking at. The page is
 * the map, full height, with the offer tabs and the way back to the list
 * riding on the map's own control bar. The heading stays for a crawler and a
 * screen reader; it just does not take a third of the viewport to say it.
 *
 * Pins come from `/api/properties/pins` in the browser, so this shell paints
 * at once and the map fills in beneath it.
 */
export default async function PropertiesMapPage({ searchParams }: { searchParams: Search }) {
  const { offer } = await searchParams;
  const group = offer && offer in OFFER_GROUP_LABEL ? offer : undefined;

  return (
    <main className="px-3 pb-3 pt-3 sm:px-5">
      <h1 className="sr-only">
        {group ? `عقارات ${OFFER_GROUP_LABEL[group]} على الخريطة` : "كل العقارات على الخريطة"}
      </h1>
      <PropertiesMap
        offerGroup={group}
        tabs={
          <>
            {([["", "الكل"], ["sale", OFFER_GROUP_LABEL.sale], ["rent", OFFER_GROUP_LABEL.rent]] as const).map(
              ([v, label]) => (
                <Link
                  key={v}
                  href={v ? `/properties/map?offer=${v}` : "/properties/map"}
                  spinner={false}
                  className={`rounded-full px-3.5 py-2 text-[13px] font-bold shadow-lift backdrop-blur-sm transition-colors duration-fast ${
                    (group ?? "") === v
                      ? "bg-accent text-white"
                      : "border border-line bg-surface/95 text-ink-muted hover:text-accent"
                  }`}
                >
                  {label}
                </Link>
              ),
            )}
            <Link
              href="/properties"
              spinner={false}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3.5 py-2 text-[13px] font-bold text-ink-muted shadow-lift backdrop-blur-sm transition-colors duration-fast hover:text-accent"
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              القائمة
            </Link>
          </>
        }
      />
    </main>
  );
}
