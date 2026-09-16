// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myProperties } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import { Notice } from "@/components/me/Notice";
import { isLicenceExpired, ownerStatusOf, PROPERTY_STATUS_LABEL } from "@/lib/models/property";

export const dynamic = "force-dynamic";

/**
 * «عقاراتي»: this account's listings in every status — the rejected ones
 * carry the review note, which is the only thing a moderator writes for the
 * author specifically, and the lapsed-licence ones carry the renewal
 * warning, because a listing that quietly stopped showing reads as the app
 * having eaten it.
 */
export default async function MyPropertiesPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fproperties");

  const properties = await myProperties(phone);
  const rejected = properties.filter(
    (p) => p.status === "rejected" && p.reviewNote,
  );
  const lapsed = properties.filter(
    (p) =>
      p.status === "approved" &&
      p.offerGroup !== "wanted" &&
      isLicenceExpired(p),
  );

  return (
    <MeShell
      title="عقاراتي"
      action={
        <Link href="/me/properties/new" className="btn btn-primary px-5 py-2.5 text-sm">
          إضافة عقار
        </Link>
      }
    >
      {rejected.length > 0 && (
        <section className="flex flex-col gap-3">
          {rejected.map((p) => (
            <Notice
              key={p.id}
              tone="danger"
              title={`${PROPERTY_STATUS_LABEL.rejected}: ${p.title}`}
              body={`سبب الرفض: ${p.reviewNote}`}
              action={{
                href: `/me/properties/new?edit=${encodeURIComponent(p.id)}`,
                label: "تعديل وإعادة الإرسال",
              }}
            />
          ))}
        </section>
      )}

      {lapsed.length > 0 && (
        <section className="mt-4 flex flex-col gap-3">
          {lapsed.map((p) => (
            <Notice
              key={p.id}
              tone="warn"
              title={`انتهت صلاحية ترخيص «${p.title}» فتوقف عرضه`}
              body="أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار ثم جدّد الإعلان — الترخيص يصدر لكل إعلان على حدة."
              action={{
                href: `/me/properties/new?edit=${encodeURIComponent(p.id)}`,
                label: "تجديد بترخيص جديد",
              }}
            />
          ))}
        </section>
      )}

      {properties.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان عقاري بعد — يظهر إعلانك بعد مراجعته واعتماده."
          cta={
            <Link href="/me/properties/new" className="btn btn-primary">
              أضف عقارك الأول
            </Link>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {properties.map((p, i) => (
            <li key={p.id} className="flex flex-col gap-3">
              <ul>
                <PropertyCard property={cardFromProperty(p)} index={i} status={ownerStatusOf(p)} />
              </ul>
              <MyPropertyActions property={p} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
