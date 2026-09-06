import type { Metadata } from "next";
import { cache } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getProperty, similarProperties } from "@/lib/data/properties";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import {
  ADVERTISER_ROLE_LABEL,
  isLive,
  mapsHref,
  metaLine,
  offerLabel,
  priceLabel,
  priceUnitLabel,
  typeLabel,
  type Property,
} from "@/lib/models/property";
import { fieldsFor, typeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { decodeSegment, jsonLdScript, safeImageUrl, safeMapsUrl } from "@/lib/safe";
import { staticMapUrl } from "@/lib/maps";
import { ogImages } from "@/lib/og";
import { PropertyCard } from "@/components/PropertyCard";
import { BumpPropertyViews } from "@/components/BumpPropertyViews";
import { ShareButton } from "@/components/ShareButton";
import { SavePropertyToggle } from "@/components/properties/SavePropertyToggle";

export const revalidate = 900;

type Params = { params: Promise<{ id: string }> };

/** Memoised for the request — Next dedupes `fetch`, not Admin SDK calls. */
const load = cache((id: string) => getProperty(decodeSegment(id)));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await load((await params).id);
  // A pending, rejected, paused or licence-lapsed listing is readable by id
  // but must never be indexed — review is the whole point of the collection.
  if (!p || !isLive(p)) {
    return { title: "إعلان غير متاح", robots: { index: false } };
  }
  return {
    title: p.title,
    description: p.description.slice(0, 155) || p.title,
    alternates: { canonical: `/properties/${encodeURIComponent(p.id)}` },
    openGraph: {
      title: p.title,
      images: ogImages(p.images[0] ? safeImageUrl(p.images[0]) : null),
    },
  };
}

/** The answered questions, in the catalogue's own order. Booleans render
 *  only when true — "لا" rows are noise the absence already carries. */
function answeredSpecs(p: Property): { field: SpecField; value: string }[] {
  const spec = typeSpec(p.propertyType);
  if (!spec) return [];
  const rows: { field: SpecField; value: string }[] = [];
  for (const field of fieldsFor(spec, p.offerType)) {
    const raw = p.specs[field.key];
    if (raw === null || raw === undefined) continue;
    if (typeof raw === "boolean") {
      if (raw) rows.push({ field, value: "نعم" });
      continue;
    }
    if (Array.isArray(raw)) {
      const joined = raw.filter((v) => typeof v === "string").join("، ");
      if (joined) rows.push({ field, value: joined });
      continue;
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
      rows.push({
        field,
        value: `${raw}${field.unit ? ` ${field.unit}` : ""}`,
      });
      continue;
    }
    const text = String(raw).trim();
    if (text) rows.push({ field, value: text });
  }
  return rows;
}

export default async function PropertyPage({ params }: Params) {
  const p = await load((await params).id);
  if (!p || !isLive(p)) notFound();

  const posted = agoLabel(parseStamp(p.date));
  const specs = answeredSpecs(p);
  const maps = mapsHref(p, safeMapsUrl(p.locationUrl));
  const mapImage = staticMapUrl({ lat: p.lat, lng: p.lng });
  const similar = await similarProperties(p);
  const expiry = parseStamp(p.adLicenseExpiry);
  const expiryLabel = expiry
    ? `${expiry.getFullYear()}-${String(expiry.getMonth() + 1).padStart(2, "0")}-${String(expiry.getDate()).padStart(2, "0")}`
    : "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: p.title,
    description: p.description || undefined,
    image: p.images[0] ? safeImageUrl(p.images[0]) : undefined,
    ...(p.price > 0
      ? {
          offers: {
            "@type": "Offer",
            price: Math.trunc(p.price),
            priceCurrency: "SAR",
          },
        }
      : {}),
  };

  const contact = (p.contactPhone || p.ownerPhone).trim();

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <BumpPropertyViews propertyId={p.id} ownerPhone={p.ownerPhone} />

      <p className="text-xs text-ink-faint">
        {typeLabel(p)} · {offerLabel(p)}
        {posted && <> · {posted}</>}
      </p>
      <div className="mt-1 flex items-start justify-between gap-3">
        <h1 className="text-2xl font-bold">{p.title}</h1>
        <span className="flex shrink-0 items-center gap-2">
          <SavePropertyToggle propertyId={p.id} />
          <ShareButton title={p.title} />
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-lg font-bold text-accent">{priceLabel(p)}</span>
        {p.price > 0 && (
          <span className="text-xs text-ink-faint">{priceUnitLabel(p)}</span>
        )}
        {p.priceNegotiable && (
          <span className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
            قابل للتفاوض
          </span>
        )}
        {p.dealStatus === "reserved" && (
          <span className="rounded-pill bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
            محجوز
          </span>
        )}
        {metaLine(p) && <span className="text-ink-muted">{metaLine(p)}</span>}
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
        <span>
          {p.city}
          {p.district && <> — {p.district}</>}
        </span>
        {maps && (
          <a
            href={maps}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent"
          >
            افتح في الخرائط
          </a>
        )}
      </p>

      {mapImage && (
        /* The pin, drawn — see `lib/maps.ts` for why this is a rendered image
           and not an embedded map. Wrapped in the same "open in maps" link the
           row above carries, because a picture of a map invites a click. */
        <a
          href={maps || undefined}
          target={maps ? "_blank" : undefined}
          rel={maps ? "noopener noreferrer" : undefined}
          className="mt-4 block overflow-hidden rounded-xl border border-line/70"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={mapImage}
            alt={`موقع ${p.title} على الخريطة`}
            width={640}
            height={320}
            loading="lazy"
            className="h-auto w-full"
          />
        </a>
      )}

      {p.images.length > 0 && (
        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {p.images.map((src, i) => (
            <li
              key={src}
              className="rise-in"
              style={{ "--i": i } as React.CSSProperties}
            >
              <Image
                src={safeImageUrl(src)}
                alt=""
                width={600}
                height={450}
                className="aspect-[4/3] w-full rounded-card bg-tint object-cover"
                priority={i === 0}
              />
            </li>
          ))}
        </ul>
      )}

      {/* The REGA disclosure strip — Art. 5 requires the advertiser named and
          the licence number shown prominently with its expiry, so it is a
          bordered block above the description, not a footnote. */}
      <section className="card mt-5 p-4 text-sm">
        <dl className="space-y-1.5">
          <div className="flex gap-2">
            <dt className="shrink-0 font-semibold text-ink-muted">المعلن:</dt>
            <dd>
              {p.ownerName || "أحد المستخدمين"} —{" "}
              {ADVERTISER_ROLE_LABEL[p.advertiserRole]}
            </dd>
          </div>
          {p.offerGroup !== "wanted" && p.adLicenseNumber && (
            <div className="flex gap-2">
              <dt className="shrink-0 font-semibold text-ink-muted">
                رقم ترخيص الإعلان:
              </dt>
              <dd>
                <span dir="ltr">{p.adLicenseNumber}</span>
                {expiryLabel && <> — ينتهي في {expiryLabel}</>}
              </dd>
            </div>
          )}
          {p.falLicenseNumber && (
            <div className="flex gap-2">
              <dt className="shrink-0 font-semibold text-ink-muted">
                رخصة فال:
              </dt>
              <dd dir="ltr">{p.falLicenseNumber}</dd>
            </div>
          )}
          {p.extraLicenseNumber && (
            <div className="flex gap-2">
              <dt className="shrink-0 font-semibold text-ink-muted">
                ترخيص النشاط:
              </dt>
              <dd dir="ltr">{p.extraLicenseNumber}</dd>
            </div>
          )}
        </dl>
        <p className="mt-2 text-xs text-ink-faint">
          المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر.
        </p>
      </section>

      {p.hasDisputes && (
        <section className="card mt-4 border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {p.rightsNotes
            ? `نزاع أو حقوق على العقار: ${p.rightsNotes}`
            : "أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار."}
        </section>
      )}

      {specs.length > 0 && (
        <section className="card mt-5 p-4">
          <h2 className="font-bold">المواصفات</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {specs.map(({ field, value }) => (
              <div
                key={field.key}
                className="flex items-baseline justify-between gap-3 border-b border-edge/60 pb-1.5"
              >
                <dt className="text-ink-muted">{field.label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {p.description && (
        <section className="card mt-5 p-4">
          <h2 className="font-bold">الوصف</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-muted">
            {p.description}
          </p>
        </section>
      )}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <a
          href={`tel:${contact}`}
          className="flex-1 rounded-card border border-accent px-6 py-3 text-center font-semibold text-accent"
        >
          اتصال
        </a>
        <a
          href={`https://wa.me/${contact.replace(/\D/g, "")}?text=${encodeURIComponent(`مرحبا، أتواصل معك بخصوص «${p.title}» عبر منصة مقاولون`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-card bg-accent px-6 py-3 text-center font-semibold text-white"
        >
          واتساب
        </a>
      </div>

      <p className="mt-3 text-center text-xs text-ink-faint">
        {p.views} مشاهدة
      </p>

      {similar.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold">عقارات مشابهة</h2>
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {similar.map((s, i) => (
              <PropertyCard key={s.id} property={s} index={i} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
