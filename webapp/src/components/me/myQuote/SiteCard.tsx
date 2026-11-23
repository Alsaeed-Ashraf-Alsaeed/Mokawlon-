// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «موقع المشروع», the page's last card, to the contractor whose offer the customer accepted and to nobody else (the
 * owner, 16 Nov 2026, first-hand: «the location should be available only after the offer accepted and the location
 * should be displayed by a mapbox card with the details and location address below it»; 17 Nov: «the map card put it in
 * the bottom of that page»). The app's project_site_map_card.dart: why it shows, the map where a pin inside the Kingdom
 * can be drawn (a picture of it that opens the map, read-only, in Arabic, when pressed: `SavedLocationMap`), then the city, the district, the customer's notes on getting there, and
 * «افتح في الخرائط». Who sees it is the server's answer (D2's siteLocation) and the page's (`siteCardOf`), never this
 * card's.
 */
import type { CSSProperties } from "react";
import { mapsConfigured } from "@/lib/maps";
import type { SiteCardView } from "./myQuotePage";
import { SectionGlyph } from "./icons";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";

export const SITE_CARD = {
  title: "موقع المشروع",
  why: "يظهر لك لأن العميل قبل عرضك",
  city: "المدينة",
  district: "الحي",
  access: "ملاحظات الوصول",
  open: "افتح في الخرائط",
} as const;

export function SiteCard({ site, index }: { site: SiteCardView; index: number }) {
  return (
    <section
      aria-labelledby="project-site-title"
      data-card="site"
      className="in-view rounded-panel border border-card-edge bg-card p-5 shadow-soft sm:p-6"
      style={{ "--i": index } as CSSProperties}
    >
      <header className="flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <SectionGlyph icon="location" className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 id="project-site-title" className="text-lg font-extrabold text-ink">
            {SITE_CARD.title}
          </h2>
          <p className="text-sm text-ink-muted">{SITE_CARD.why}</p>
        </div>
      </header>

      {/* The picture of the pin, and a press that opens the map, read-only, in Arabic, titled «موقع المشروع»: the one widget the
          advert's page draws too (project_site_map_card.dart's `SavedLocationMap(subject: 'المشروع')`). Light on the first
          paint: one lazy picture, Mapbox GL only once it is pressed. */}
      {site.pin && mapsConfigured() && (
        <SavedLocationMap
          lat={site.pin.lat}
          lng={site.pin.lng}
          mapsUrl={site.mapsUrl}
          subject="المشروع"
          className="mt-4"
        />
      )}

      <dl className="mt-4 space-y-2">
        <Line label={SITE_CARD.city} value={site.city} />
        {site.district && <Line label={SITE_CARD.district} value={site.district} />}
        {site.access && <Line label={SITE_CARD.access} value={site.access} />}
      </dl>

      {site.mapsUrl && (
        <a
          href={site.mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline mt-5 w-full py-3 text-sm sm:w-auto"
        >
          <SectionGlyph icon="map" className="size-[18px]" />
          {SITE_CARD.open}
        </a>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 text-sm">
      <dt className="w-28 shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 flex-1 font-bold leading-relaxed text-ink">{value}</dd>
    </div>
  );
}
