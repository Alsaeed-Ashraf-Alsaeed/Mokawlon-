import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myProperties } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import { isLicenceExpired, PROPERTY_STATUS_LABEL } from "@/lib/models/property";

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
        <Link
          href="/me/properties/new"
          className="shrink-0 rounded-pill bg-accent px-3.5 py-1.5 text-sm font-semibold text-white"
        >
          إضافة عقار
        </Link>
      }
    >
      {rejected.length > 0 && (
        <section className="mt-6 flex flex-col gap-2">
          {rejected.map((p) => (
            <div key={p.id} className="card border-red-200 p-4">
              <p className="text-sm font-semibold">
                {PROPERTY_STATUS_LABEL.rejected}: {p.title}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                سبب الرفض: {p.reviewNote}
              </p>
              <Link
                href={`/me/properties/new?edit=${encodeURIComponent(p.id)}`}
                className="mt-2 inline-block text-sm font-semibold text-accent"
              >
                تعديل وإعادة الإرسال
              </Link>
            </div>
          ))}
        </section>
      )}

      {lapsed.length > 0 && (
        <section className="mt-4 flex flex-col gap-2">
          {lapsed.map((p) => (
            <div key={p.id} className="card border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">
                انتهت صلاحية ترخيص «{p.title}» فتوقف عرضه
              </p>
              <p className="mt-1 text-sm text-amber-800">
                أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار ثم جدّد
                الإعلان — الترخيص يصدر لكل إعلان على حدة.
              </p>
              <Link
                href={`/me/properties/new?edit=${encodeURIComponent(p.id)}`}
                className="mt-2 inline-block text-sm font-semibold text-accent"
              >
                تجديد بترخيص جديد
              </Link>
            </div>
          ))}
        </section>
      )}

      {properties.length === 0 ? (
        <Empty
          text="لم تنشر أي إعلان عقاري بعد"
          cta={
            <Link href="/me/properties/new" className="text-accent">
              أضف عقارك الأول — يظهر بعد مراجعته واعتماده
            </Link>
          }
        />
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {properties.map((p, i) => (
            <li key={p.id} className="flex flex-col gap-2">
              <ul>
                <PropertyCard property={p} index={i} showStatus />
              </ul>
              <MyPropertyActions property={p} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
