import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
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
 * The map board. The pins come from `/api/properties/pins` in the browser, so
 * this shell is static and paints at once; the map fills in beneath it.
 */
export default async function PropertiesMapPage({ searchParams }: { searchParams: Search }) {
  const { offer } = await searchParams;
  const group = offer && offer in OFFER_GROUP_LABEL ? offer : undefined;

  return (
    <main>
      <PageHero
        width="wide"
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "العقارات", href: "/properties" },
          { label: "الخريطة" },
        ]}
        eyebrow="خريطة العقارات"
        title={group ? `عقارات ${OFFER_GROUP_LABEL[group]} على الخريطة` : "كل العقارات على الخريطة"}
        lede="اضغط على أي تجمّع لرؤية الإعلانات فيه، أو على دبوس واحد لفتح إعلانه."
        action={
          <Link href="/properties" className="btn btn-outline">
            عرض القائمة
          </Link>
        }
        aside={
          <nav aria-label="نوع العرض" className="flex gap-1.5">
            {[["", "الكل"], ["sale", OFFER_GROUP_LABEL.sale], ["rent", OFFER_GROUP_LABEL.rent]].map(([v, label]) => (
              <Link
                key={v}
                href={v ? `/properties/map?offer=${v}` : "/properties/map"}
                spinner={false}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-fast ${
                  (group ?? "") === v ? "bg-accent text-white" : "bg-card text-ink-muted shadow-soft hover:text-accent"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>
        }
      />
      <Container width="wide" className="py-6">
        <PropertiesMap offerGroup={group} />
      </Container>
    </main>
  );
}
