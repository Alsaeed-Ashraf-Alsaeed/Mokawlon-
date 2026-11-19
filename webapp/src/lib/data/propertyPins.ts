// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import { heldPins, pinsFor, type PinsPage } from "./propertySurfacesPostgres";
import type { BoardFilters } from "@/lib/models/boardFilters";

export const PIN_LIMIT = 500;

/** What one pin carries to the browser: enough for a popup and a card, and
 *  nothing a listing page would need — that is one click away. */
export interface PropertyPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  /** The price as the card prints it: grouped digits, or «على السوم». */
  price: string;
  /** The same price as a number, `null` when none is stated: what the map's list orders by under a price order. */
  amount: number | null;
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
    amount: p.price > 0 ? p.price : null,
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

/** The pins as the GeoJSON FeatureCollection Mapbox GL clusters natively, and whether the cap was reached. */
export function pinsToGeoJson(pins: PropertyPin[], truncated = false) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => ({
      type: "Feature" as const,
      id: p.id,
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      properties: { ...p },
    })),
    truncated,
  };
}

/**
 * Firestore's pins for the board's filters: the five-minute set above, narrowed to the board's offer — what the
 * Firestore map always asked. Its other filters are Postgres's (core G3): phase 2 does not extend the Firebase side,
 * and the pins Firestore holds carry neither a type key nor an area to narrow by.
 */
async function firestorePins(f: BoardFilters): Promise<PinsPage> {
  return { pins: (await livePinsCached()).filter((p) => p.offerGroup === f.offerGroup), truncated: false };
}

/**
 * The map's pins from the database public pages read (5f), for the board's filters (3eb0ef22). Which database, and
 * that the Postgres pins are HELD under the filters, is decided in `propertySurfacesPostgres.ts`; this file only
 * wires it, and its lines are pinned by text there.
 */
const postgresPins = heldPins(publicReader, places);

export function livePropertyPins(f: BoardFilters): Promise<PinsPage> {
  return pinsFor(process.env, postgresPins, firestorePins, f);
}
