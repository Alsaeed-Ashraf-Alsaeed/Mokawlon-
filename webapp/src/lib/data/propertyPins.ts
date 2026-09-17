// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Every live, pinned listing — the map's data.
 *
 * ## Why one bounded read and not a paged walk
 *
 * A map is not a list. A list can show fifteen and offer more; a map that
 * shows fifteen of eighty pins draws clusters that lie about how many
 * listings a district has, which is worse than no map. So the map takes every
 * live pin in one read, capped at `PIN_LIMIT`, and the cap is the cost
 * ceiling: today the collection holds a handful, and at five hundred the
 * section will have outgrown one-shot loading and need a viewport query — a
 * different index and a different day, not a reason to page now.
 *
 * Liveness and the pin are filtered after the fetch, as everywhere else in
 * this file's neighbours: neither can share a range slot with the `date`
 * ordering the only index serves.
 *
 * Cached for five minutes and shared by every visitor — the map is the one
 * page on the site where a hundred people looking at the same thing at once
 * is the expected case, not the exception.
 */
import { adminDb } from "@/lib/firebase/admin";
import { cachedListing } from "@/lib/data/cached";
import { insideKingdom } from "@/lib/maps";
import {
  isLive,
  offerLabel,
  priceLabel,
  priceUnitLabel,
  propertyFromJson,
  typeLabel,
  type Property,
} from "@/lib/models/property";
import { safeImageUrl } from "@/lib/safe";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { places } from "./placeCatalogue";
import { pinsFromPostgres } from "./propertySurfacesPostgres";
import { makeHeld } from "./held";

export const PIN_LIMIT = 500;

/** What one pin carries to the browser: enough for a popup and a card, and
 *  nothing a listing page would need — that is one click away. */
export interface PropertyPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  price: string;
  priceUnit: string;
  offer: string;
  type: string;
  city: string;
  district: string;
  thumb: string;
  offerGroup: string;
}

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

export function toPin(p: Property): PropertyPin | null {
  if (!isLive(p) || !insideKingdom(p.lat, p.lng)) return null;
  return {
    id: p.id,
    lat: p.lat as number,
    lng: p.lng as number,
    title: p.title,
    price: priceLabel(p),
    priceUnit: p.price > 0 ? priceUnitLabel(p) : "",
    offer: offerLabel(p),
    type: typeLabel(p),
    city: p.city,
    district: p.district,
    thumb: p.images[0] ? safeImageUrl(p.images[0]) : "",
    offerGroup: p.offerGroup,
  };
}

async function livePins(): Promise<PropertyPin[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("properties")
    .where("status", "==", "approved")
    .orderBy("date", "desc")
    .limit(PIN_LIMIT)
    .get();
  const pins: PropertyPin[] = [];
  for (const d of snap.docs) {
    const pin = toPin(propertyFromJson(d.data() as Record<string, unknown>, d.id));
    if (pin) pins.push(pin);
  }
  return pins;
}

export const livePinsCached = cachedListing<Record<string, never>, PropertyPin[]>(
  "propertyPins",
  livePins,
  300,
);

/** The pins as the GeoJSON FeatureCollection Mapbox GL clusters natively. */
export function pinsToGeoJson(pins: PropertyPin[]) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => ({
      type: "Feature" as const,
      id: p.id,
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      properties: { ...p },
    })),
  };
}

/**
 * The map's pins from the database public pages read (5f). Postgres answers with G3,
 * held for five minutes per process as the Firestore pins are cached for five.
 */
const heldPostgresPins = makeHeld(async () => pinsFromPostgres(await publicReader(), places()), 300_000);

export function livePropertyPins(): Promise<PropertyPin[]> {
  return publicReadsFrom(process.env) === "postgres" ? heldPostgresPins() : livePinsCached();
}

