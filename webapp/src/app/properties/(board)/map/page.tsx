// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { PropertiesMap } from "@/components/map/PropertiesMap";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";
import { boardFiltersFrom } from "@/lib/models/boardFilters";

export const metadata: Metadata = {
  title: "خريطة العقارات",
  description:
    "كل العقارات المعروضة للبيع والإيجار في السعودية على خريطة واحدة — تصفح حسب المنطقة واضغط على أي تجمّع لرؤية الإعلانات فيه.",
  alternates: { canonical: "/properties/map" },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * The map board: the whole screen under the site's header, no masthead and no title row (3eb0ef22; owner, 17 Nov
 * 2026: «remove the properties title on top, the map should cover the whole page»). The heading stays for a crawler
 * and a screen reader. The board's own filters arrive in the query string, the same string the list reads, so
 * «القائمة» and the list's «خريطة» carry them both ways.
 *
 * Pins come from `/api/properties/pins` in the browser, so this shell paints at once and the map fills in beneath it.
 */
export default async function PropertiesMapPage({ searchParams }: { searchParams: Search }) {
  const filters = boardFiltersFrom(await searchParams);
  return (
    <main>
      <h1 className="sr-only">{`عقارات ${OFFER_GROUP_LABEL[filters.offerGroup]} على الخريطة`}</h1>
      <PropertiesMap filters={filters} />
    </main>
  );
}
