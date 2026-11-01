// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myProperties } from "@/lib/data/properties";
import { myProperties as myPropertiesOnTheNewBackend } from "../../../../../backend/core/src/property-write.ts";
import { PropertyCard } from "@/components/PropertyCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { MeShell, Empty } from "@/components/me/MeShell";
import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import { Notice } from "@/components/me/Notice";
import { isLicenceExpired, isLive, isRunEnded, ownerStatusOf, propertyFromJson, PROPERTY_STATUS_LABEL, type Property } from "@/lib/models/property";
import type { MyPropertyRow } from "@/components/properties/myPropertyEngine";

export const dynamic = "force-dynamic";

/**
 * «عقاراتي»: this account's listings in every status — the rejected ones
 * carry the review note, which is the only thing a moderator writes for the
 * author specifically, and the lapsed-licence ones carry the renewal
 * warning, because a listing that quietly stopped showing reads as the app
 * having eaten it.
 */
/** One of the owner's ads, from whichever sign-in this build runs: the ad, where its card links, and its view count. */
interface Mine {
  property: Property;
  href: string;
  views: number | null;
}

async function firebaseMine(): Promise<Mine[] | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return (await myProperties(phone)).map((p) => ({ property: p, href: cardFromProperty(p).href, views: p.views }));
}

/**
 * The same on the new backend (W-2f): the owner's ads in every status, newest first, read as the signed-in visitor
 * (core's myProperties, the API's GET /me/properties), each read into the site's own model as the app's API build reads
 * it (propertyJsonFromMine): no place, rooms or views come with the owner's list, so the card shows none and the count
 * is left out; a price of none is «على السوم» (0). A card the board shows links by the ad's slug, its public address; any
 * other by its id, which the page answers to its owner alone with the ad and why the board does not show it
 * (propertyPage.ts, PILL-SIBLINGS c) — the board also asks `owner_visible`, which the site's model does not hold. The licence's
 * date comes as the day alone (core's to_char, Riyadh's), which is no stamp parseStamp reads, so a lapsed notice would
 * show on every ad: it is read as the start of that day in Riyadh, the instant core's own licence_lapsed turns at (an
 * expiry on or before Riyadh's today), and none as lapsed, as core reads none.
 */
async function apiMine(): Promise<Mine[] | null> {
  const found = await asVisitor((tx) => myPropertiesOnTheNewBackend(tx, 50));
  if (!found) return null;
  return found.value.map((m) => {
    const property = propertyFromJson({
      title: m.title, propertyType: m.propertyType, offerType: m.offerType, offerGroup: m.offerGroup, price: m.price ?? 0,
      status: m.status, dealStatus: m.dealStatus, reviewNote: m.reviewNote, isActive: m.isActive,
      adLicenseNumber: m.adLicenseNumber, adLicenseExpiry: m.adLicenseExpiry ? `${m.adLicenseExpiry}T00:00:00+03:00` : "",
      images: m.coverImage ? [m.coverImage] : [],
      date: m.postedAt, expiresAt: m.expiresAt ?? "",
    }, m.id);
    const onTheBoard = m.ownerVisible && isLive(property);
    return { property, href: `/properties/${encodeURIComponent(onTheBoard ? m.slug : m.id)}`, views: null };
  });
}

/** What the owner's controls are handed of an ad. */
const rowOf = (m: Mine): MyPropertyRow => ({
  id: m.property.id, status: m.property.status, isActive: m.property.isActive, dealStatus: m.property.dealStatus, views: m.views,
  runOver: m.property.status === "approved" && m.property.dealStatus !== "closed"
    && (isLicenceExpired(m.property) || isRunEnded(m.property)),
});

export default async function MyPropertiesPage() {
  const mine = signInFrom(process.env) === "api" ? await apiMine() : await firebaseMine();
  if (!mine) redirect("/login?next=%2Fme%2Fproperties");

  const properties = mine.map((m) => m.property);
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
          {mine.map((m, i) => (
            <li key={m.property.id} className="flex flex-col gap-3">
              <ul>
                <PropertyCard property={{ ...cardFromProperty(m.property), href: m.href }} index={i} status={ownerStatusOf(m.property)} />
              </ul>
              <MyPropertyActions property={rowOf(m)} />
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
