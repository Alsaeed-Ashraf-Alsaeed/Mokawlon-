// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Where a district is, and whether a pin belongs to the place it was filed under: the site half of the app's
 * `PlaceGeo` and `PlaceSearch` (mobile-app/lib/data/properties/place_geo.dart; pathwalk F25, 23 Nov 2026: «after
 * choosing «الرياض / حي الملقا» the map opens over the city centre, and a tap there pins the ad in the wrong district
 * with no warning»; the owner: «this is very important it has to work perfectly the whole map thing»).
 *
 * ## Why a lookup and not a table
 *
 * `CENTRES` knows the cities, and a table of 1,300 district centres would rot: nobody here can check them. Mapbox's
 * geocoder already names most of the Riyadh, Jeddah and Dammam neighbourhoods, in Arabic, with a point. So the
 * district's spot is asked of it ONCE per district per page load (one request, cached: a miss is cached too), with the
 * same public token the address search already uses.
 *
 * ## What is NOT done, and why
 *
 * The district does not follow the pin. That needs «which district is this point in», and the geocoder cannot say: its
 * neighbourhoods are single points, not outlines (reverse-geocoding the middle of الملقا returns nothing, and a point in
 * الورود comes back as المرقب, measured 23 Nov 2026). A district written from that would file ads under the wrong one,
 * which is worse than the warning. So a pin that is far from the picked place is TOLD to the author and asked about
 * (`verdict`); the author decides, because the author is the only one who knows.
 *
 * No SQL, no server: the browser's own `fetch`, as the Search Box calls are.
 */
import { toLatinDigits } from "@/lib/digits";
import { CENTRES } from "@/lib/generated/places";
import { PLACES, districtsOf, isRegion, ownCentre, placeCentre, placeCentreFor, regionOf, type Centre } from "@/lib/cities";
import { insideKingdom, MAPBOX_TOKEN, mapsConfigured, MAP_LANGUAGE } from "@/lib/maps";
import { normalizeArabic } from "@/lib/moderation/contentFilter";

/** What a pin dropped on the map says about the place the author already picked above it. */
export type PinVerdict =
  /** Close enough to the picked district (or city, when the district's own spot is not known) to be believed. */
  | "fits"
  /** Farther from the picked district's centre than a district reaches. */
  | "farFromDistrict"
  /** Farther from the picked city than a city reaches (no district spot to compare with); or, for a province picked as
   *  the place, in another province. */
  | "farFromCity";

/**
 * How far from a district's spot a pin may be and still be taken as in it. A Riyadh district is two to five kilometres
 * across and the geocoder's point is not always its middle (الملقا's is about four kilometres from it), so this is
 * generous on purpose: the question is only asked about a pin that is plainly elsewhere.
 */
export const DISTRICT_RADIUS_KM = 7;

/**
 * How far from a city's centre a pin may be and still be taken as in that city.
 *
 * By the frame `CENTRES` gives the place (a wider frame is a wider place): a region-sized one 250 km, the
 * capital-sized ones 60, the rest 35. A coarse rule, for a coarse question: «is this the right city at all».
 */
export function cityRadiusKm(centre: Centre): number {
  if (centre[2] <= 9.0) return 250;
  if (centre[2] <= 10.8) return 60;
  return 35;
}

/** Great-circle distance in kilometres. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthKm = 6371.0088;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * A place's name as the geocoder and the vocabulary may each have spelled it: folded the way search folds Arabic
 * (ة/ه, أ/إ/ا, ى/ي, no marks) and without the «حي » the geocoder sometimes puts in front.
 */
export function nameKey(name: string): string {
  const folded = normalizeArabic(name).replace(/\s+/g, " ").trim();
  return folded.startsWith("حي ") ? folded.slice(3).trim() : folded;
}

/**
 * The geocoder's forward-search address for `query`.
 *
 * The text goes in the PATH, encoded ONCE, here. The app's `Uri.https(host, '/…/${Uri.encodeComponent(q)}.json')`
 * encoded its path again, so every `%` became `%25` and the geocoder was asked for the literal text «%D8%A7%D9%84…»: an
 * Arabic search found NOTHING (found 23 Nov 2026 by calling the geocoder both ways). Built as a string here, so no URL
 * class can encode it a second time; `encodeURIComponent` also keeps a «/» in the typed text out of the address.
 */
export function geocodeUrl(query: string, params: Record<string, string>): string {
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json${qs ? `?${qs}` : ""}`;
}

const spots = new Map<string, Centre | null>();

/**
 * The lookups that are out, by district: a second ask while the first is out JOINS it instead of starting its own (place_geo.dart's
 * `_inFlight`; the review of the app's 2068655fd: a rebuild that removed the pin AND changed the place, and a place picked
 * while the map was still being made, each asked the geocoder twice for the same spot).
 */
const inFlight = new Map<string, Promise<Centre | null>>();

/** Bumped by `forgetDistrictSpots`: a lookup started before it must not write its answer into the cache after it. */
let generation = 0;

/** Forgets every answer; for tests. */
export function forgetDistrictSpots(): void {
  generation++;
  spots.clear();
  inFlight.clear();
}

const keyOf = (city: string, district: string) => `${city.trim()}|${district.trim()}`;

/** The district's spot if it has been looked up already and was found; never makes a request. */
export function cachedDistrictSpot(city: string | null | undefined, district: string | null | undefined): Centre | null {
  return spots.get(keyOf(city ?? "", district ?? "")) ?? null;
}

/** The first feature that is named `district` and lies inside `radius` of the city's centre. */
function pick(body: unknown, district: string, cityCentre: Centre, radius: number): Centre | null {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return null;
  const wanted = nameKey(district);
  for (const f of features as { text?: unknown; center?: unknown }[]) {
    if (!f || typeof f !== "object") continue;
    if (nameKey(typeof f.text === "string" ? f.text : "") !== wanted) continue;
    const at = f.center;
    if (!Array.isArray(at) || at.length < 2 || typeof at[0] !== "number" || typeof at[1] !== "number") continue;
    const [lng, lat] = at as [number, number];
    if (!insideKingdom(lat, lng)) continue;
    if (distanceKm(cityCentre[0], cityCentre[1], lat, lng) > radius * 0.6) continue;
    return [lat, lng, 13.4];
  }
  return null;
}

/**
 * The spot of `district` of `city`; null when it is not known (no centre for the city, the geocoder does not name it, it
 * answered a district of another place, or the request failed). Cached either way, except an outage.
 *
 * ONE request per district at a time: a second ask while the first is out joins it (`inFlight`) instead of starting its own, and
 * a lookup that ends, answered or failed, gives up its place in line, so the next ask after a failure asks again.
 */
export function districtCentre(city: string, district: string): Promise<Centre | null> {
  const c = city.trim();
  const d = district.trim();
  if (!c || !d || !mapsConfigured()) return Promise.resolve(null);
  const key = keyOf(c, d);
  if (spots.has(key)) return Promise.resolve(spots.get(key) ?? null);
  // Its own centre: boxing the search round the REGION's capital for a town the site has no centre for would look for
  // the district in the wrong place.
  const cityCentre = ownCentre(c);
  if (!cityCentre) return Promise.resolve(null);
  const joined = inFlight.get(key);
  if (joined) return joined;
  const lookup: Promise<Centre | null> = lookUp(c, d, key, cityCentre).finally(() => {
    // Only its OWN place in line: a lookup that outlived a `forget` must not take the place of the one started after it
    // (place_geo.dart's `identical(_inFlight[key], lookup)`; the app's review of 53d9fe11a, L1).
    if (inFlight.get(key) === lookup) inFlight.delete(key);
  });
  inFlight.set(key, lookup);
  return lookup;
}

/** One request for the spot of a district, asked once and answered once (`districtCentre` shares it). */
async function lookUp(c: string, d: string, key: string, cityCentre: Centre): Promise<Centre | null> {
  const started = generation;
  let found: Centre | null = null;
  let answered = false;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 6000);
  try {
    const radius = cityRadiusKm(cityCentre);
    const dLat = radius / 111.0;
    const dLng = radius / (111.0 * Math.cos((cityCentre[0] * Math.PI) / 180));
    const res = await fetch(
      geocodeUrl(`حي ${d}، ${c}`, {
        access_token: MAPBOX_TOKEN,
        country: "sa",
        language: MAP_LANGUAGE,
        limit: "5",
        types: "neighborhood,locality,district",
        // The box round the city, so a district of the same name in another city cannot answer.
        bbox: `${cityCentre[1] - dLng},${cityCentre[0] - dLat},${cityCentre[1] + dLng},${cityCentre[0] + dLat}`,
        proximity: `${cityCentre[1]},${cityCentre[0]}`,
      }),
      { signal: stop.signal },
    );
    answered = res.status === 200;
    if (answered) found = pick(await res.json(), d, cityCentre, radius);
  } catch {
    // No answer is no spot: the camera shows the city, as it did before the lookup existed.
  } finally {
    clearTimeout(timer);
  }
  // A failed request is not cached (the next try may answer); a «not named» answer is. Nor is the answer of a lookup that was
  // started before a `forget`: it would replace the newer one's.
  if (answered && started === generation) spots.set(key, found);
  return found;
}

/**
 * Where the camera should open for the picked place: the district's own spot when the geocoder found it, else the
 * city's frame — never the city's centre at a district's zoom, which said «here is the district» and was not.
 */
export async function centreFor(city: string, district: string): Promise<Centre | null> {
  const cityCentre = placeCentre(city);
  if (!district.trim()) return cityCentre;
  const found = await districtCentre(city, district);
  return found ?? placeCentreFor(city, district);
}

/**
 * How much nearer a pin must be to ANOTHER province's places than to the picked province's for it to be in another
 * province: the site has the places' centres, not the borders, so a pin near a border is given the benefit
 * (`PlaceGeo.provinceMarginKm`).
 */
export const PROVINCE_MARGIN_KM = 50;

/**
 * How far from a region-named city's centre a pin may be and still be taken as in that CITY (its seat), when the author
 * has said it is the city by picking a district of it (`PlaceGeo.seatRadiusKm`).
 */
export const SEAT_RADIUS_KM = 60;

let provinceOf: Map<string, string> | null = null;

/** The province each place with a centre belongs to (computed once; `regionOf` reads the vocabulary). */
function provinces(): Map<string, string> {
  return (provinceOf ??= new Map(Object.keys(CENTRES).map((key) => [key, regionOf(key)] as const)));
}

/**
 * Whether a pin is in a province OTHER than `province`: some place of another province is nearer to it than every place
 * of this one by more than `PROVINCE_MARGIN_KM`. ينبع is under المدينة المنورة and حفر الباطن under المنطقة الشرقية
 * because each is a place of its own province; جدة is not under الرياض (`PlaceGeo.inAnotherProvince`).
 */
export function inAnotherProvince(province: string, lat: number, lng: number): boolean {
  let own = Infinity;
  let other = Infinity;
  for (const [key, centre] of Object.entries(CENTRES)) {
    const of = provinces().get(key) ?? "";
    if (of === "") continue;
    const d = distanceKm(centre[0], centre[1], lat, lng);
    if (of === province) {
      if (d < own) own = d;
    } else if (d < other) {
      other = d;
    }
  }
  return own - other > PROVINCE_MARGIN_KM;
}

/**
 * Whether a pin at `lat`,`lng` sits with the place picked above it. Nothing to compare with is `fits`: the author is
 * never questioned over what the site cannot check. That is: no city; and a town the site has no centre OF ITS OWN for
 * (`ownCentre`), whose region's capital is not where it is.
 *
 * Each place is judged as what it is (`PlaceGeo.verdict`):
 *
 *  * a DISTRICT whose spot is known: against the district (`DISTRICT_RADIUS_KM`);
 *  * a city: against its centre (`cityRadiusKm`);
 *  * one of the 13 REGION-named places (الرياض, مكـة المكرمة, المدينة المنورة, المنطقة الشرقية…), which are one string for
 *    the province and its seat («الرياض (المدينة)», and a province can be chosen whole). With a district chosen it is the
 *    CITY (a province has no حي), judged as a city of `SEAT_RADIUS_KM`. Without one it is read the wider way, as the
 *    province: the pin is questioned only when it is in ANOTHER province (`inAnotherProvince`), so ينبع under المدينة
 *    المنورة (163 km from its centre) and حفر الباطن under المنطقة الشرقية (464 km) are taken, and جدة under الرياض is
 *    asked about. A region is never excluded by a «not a region» filter: the 13 regions ARE a city.
 */
export function verdict({
  city,
  district,
  lat,
  lng,
  districtSpot = null,
}: {
  city: string;
  district: string;
  lat: number;
  lng: number;
  districtSpot?: Centre | null;
}): PinVerdict {
  const hasDistrict = district.trim() !== "";
  if (hasDistrict && districtSpot) {
    return distanceKm(districtSpot[0], districtSpot[1], lat, lng) > DISTRICT_RADIUS_KM ? "farFromDistrict" : "fits";
  }
  const centre = ownCentre(city);
  if (!centre) return "fits";
  const region = isRegion(city.trim());
  if (region && !hasDistrict) return inAnotherProvince(city.trim(), lat, lng) ? "farFromCity" : "fits";
  const radius = region ? Math.min(cityRadiusKm(centre), SEAT_RADIUS_KM) : cityRadiusKm(centre);
  return distanceKm(centre[0], centre[1], lat, lng) > radius ? "farFromCity" : "fits";
}

/**
 * Whether a result at `lat`,`lng` belongs to `city`: the geocoder says it is in it (`cityName`, the city it wrote, folded
 * to the vocabulary's spelling), or it lies within the city's reach. Both, because the geocoder files الملقا under
 * «الدرعيه» though it is in Riyadh (22 km from the middle), and files «الروضة» of المجمعة under «المجمعه» (160 km from
 * الرياض's middle): the first is Riyadh's district, the second is not (`PlaceGeo.belongsTo`).
 */
export function belongsTo(city: string, cityName: string, lat: number, lng: number): boolean {
  const c = city.trim();
  if (c === "") return false;
  if (cityName !== "" && nameKey(cityName) === nameKey(c)) return true;
  const centre = ownCentre(c);
  if (!centre) return false;
  const radius = isRegion(c) ? Math.min(cityRadiusKm(centre), SEAT_RADIUS_KM) : cityRadiusKm(centre);
  return distanceKm(centre[0], centre[1], lat, lng) <= radius;
}

/** `verdict` for the place as the form holds it now, asking the geocoder for the district's spot when it is not yet known. */
export async function verdictFor(args: { city: string; district: string; lat: number; lng: number }): Promise<PinVerdict> {
  const spot = args.district.trim() === "" ? null : await districtCentre(args.city, args.district);
  return verdict({ ...args, districtSpot: spot });
}

// ---------------------------------------------------------------------------------------------------------------
// The two questions, in the app's words (location_picker.dart's `_askFar` and `_recheckPin`)
// ---------------------------------------------------------------------------------------------------------------

/** «بنحو 14 كم»: one decimal under ten kilometres, whole kilometres after (location_picker.dart's `_km`). */
export function kmText(km: number): string {
  return km < 10 ? `${km.toFixed(1).replace(".0", "")} كم` : `${Math.round(km)} كم`;
}

/** The question a tap, a dragged pin or a chosen search result far from the picked place raises. */
export const PIN_FAR = {
  title: "الموقع بعيد عن المكان المختار",
  /** «اختيار نقطة أخرى»: the pin is neither saved nor drawn. */
  elsewhere: "اختيار نقطة أخرى",
  /** «تثبيت هنا»: the author is the only one who knows. */
  keep: "تثبيت هنا",
} as const;

/** The question a change of the picked place raises about the pin that already stands. */
export const PIN_MOVED = {
  title: "الدبوس بعيد عن المكان الجديد",
  keep: "إبقاء الدبوس",
  remove: "إزالة الدبوس",
} as const;

/** The place the question names: «حي الملقا في الرياض» of a district, the city alone otherwise. */
function placeNamed(ofDistrict: boolean, city: string, district: string): string {
  return ofDistrict ? `حي ${district.trim()} في ${city}` : city;
}

/** The spot a pin is measured from: the district's looked-up spot, else the city's own centre; null for neither. */
export function referenceSpot(city: string, district: string): Centre | null {
  return cachedDistrictSpot(city, district) ?? ownCentre(city);
}

/** The body of `PIN_FAR`: how far, from what, and what to change (`_askFar`). `spot` is what the pin is measured from. */
export function farBody(a: {
  verdict: PinVerdict;
  city: string;
  district: string;
  lat: number;
  lng: number;
  subject: string;
  spot: Centre | null;
}): string {
  const ofDistrict = a.verdict === "farFromDistrict";
  const away = a.spot === null ? "" : ` بنحو ${kmText(distanceKm(a.spot[0], a.spot[1], a.lat, a.lng))}`;
  return (
    `الدبوس الذي حدّدته يبعد${away} عن ${placeNamed(ofDistrict, a.city, a.district)}. ` +
    `إن كان ${a.subject} هناك فعلًا فغيّر ${ofDistrict ? "الحي" : "المدينة"} أولًا، وإلا فاختر نقطة أقرب.`
  );
}

/** The body of `PIN_MOVED` (`_recheckPin`): `spot` is never null there, the pin was judged against it. */
export function movedBody(a: { verdict: PinVerdict; city: string; district: string; lat: number; lng: number; spot: Centre }): string {
  const ofDistrict = a.verdict === "farFromDistrict";
  const away = ` بنحو ${kmText(distanceKm(a.spot[0], a.spot[1], a.lat, a.lng))}`;
  return `الدبوس الحالي يبعد${away} عن ${placeNamed(ofDistrict, a.city, a.district)}. هل تريد إزالته وتحديد الموقع من جديد؟`;
}

/** A question for the author: the dialog's heading and sentence, `no` the safe answer (false) and `yes` the other (true). */
export interface PinQuestion {
  title: string;
  body: string;
  no: string;
  yes: string;
}

/**
 * The question a pin at `lat`,`lng` raises, or null when it fits the place picked (location_picker.dart's `_acceptPin`).
 * Only the district's spot already looked up is used, so a tap never waits on the network. «اختيار نقطة أخرى» (false)
 * leaves the pin unset; «تثبيت هنا» (true) takes it.
 */
export function farQuestion(a: { city: string; district: string; lat: number; lng: number; subject: string }): PinQuestion | null {
  const v = verdict({ city: a.city, district: a.district, lat: a.lat, lng: a.lng, districtSpot: cachedDistrictSpot(a.city, a.district) });
  if (v === "fits") return null;
  return {
    title: PIN_FAR.title,
    body: farBody({ ...a, verdict: v, spot: referenceSpot(a.city, a.district) }),
    no: PIN_FAR.elsewhere,
    yes: PIN_FAR.keep,
  };
}

/**
 * The question the place picked above changing raises about the pin that already stands, or null (location_picker.dart's
 * `_recheckPin`): the pin that fitted «الملقا» does not fit «الورود». The new district's spot is waited for (one request,
 * cached), and the answer is null when `same()` says the pin moved or the place changed again in the meantime: a newer
 * answer is the author's, not to be judged by this one's question. «إبقاء الدبوس» (false) keeps it; «إزالة الدبوس» (true)
 * removes it.
 */
export async function movedQuestion(a: {
  city: string;
  district: string;
  lat: number;
  lng: number;
  same: () => boolean;
}): Promise<PinQuestion | null> {
  const spot = a.district.trim() === "" ? null : await districtCentre(a.city, a.district);
  if (!a.same()) return null;
  const v = verdict({ city: a.city, district: a.district, lat: a.lat, lng: a.lng, districtSpot: spot });
  if (v === "fits") return null;
  const from = spot ?? ownCentre(a.city);
  if (!from) return null;
  return {
    title: PIN_MOVED.title,
    body: movedBody({ verdict: v, city: a.city, district: a.district, lat: a.lat, lng: a.lng, spot: from }),
    no: PIN_MOVED.keep,
    yes: PIN_MOVED.remove,
  };
}

/**
 * The full-screen map's heading, as the app's: «موقع المشروع في حي النرجس — الرياض», the district first when the form asks
 * for one (pin_map.dart's `_FullScreenPinMap`).
 */
export function fullScreenTitle(subject: string, city: string, district: string): string {
  const where = district.trim() ? `${district} — ${city}` : city;
  return where.trim() === "" ? `موقع ${subject}` : `موقع ${subject} في ${where}`;
}

/** The hint in the full-screen map (pin_map.dart): where to tap, or that another tap moves the pin. */
export function pinHint(subject: string, hasPin: boolean): string {
  return hasPin ? "اضغط في مكان آخر لنقل الدبوس" : `اضغط على الخريطة لتحديد موقع ${subject}`;
}

// ---------------------------------------------------------------------------------------------------------------
// The address search (place_geo.dart's `PlaceSearch`)
// ---------------------------------------------------------------------------------------------------------------

/**
 * What is asked: the author's words, with the picked city added when they did not name it. «النرجس» alone is the name of
 * a district in more than one city; «النرجس، الرياض» is one place (measured 23 Nov 2026). Latin digits, because a street
 * number typed on an Arabic keyboard is not one the geocoder reads.
 */
export function queryFor(typed: string, city: string): string {
  const q = toLatinDigits(typed.trim());
  const c = city.trim();
  if (c === "" || nameKey(q).includes(nameKey(c))) return q;
  return `${q}، ${c}`;
}

/**
 * Where the search leans: the picked district's spot when it is known, else the picked city's frame, else nowhere: the
 * caller then leans on Riyadh, as the app's search does (`near?.lng ?? MapsConfig.defaultLng`; `PlaceSearch.nearOf` is null
 * there too). It was Riyadh for everyone in the app, so «الملز» typed by someone in جدة found the Riyadh one (pathwalk F25/c).
 */
export function nearOf(city: string, district: string): Centre | null {
  return cachedDistrictSpot(city, district) ?? placeCentreFor(city, district);
}

/**
 * The vocabulary's own spelling of the first of `names` that is a district of `city`, or "". «حي النرجس» and «النرجس» and a
 * ة/ه spelling are one district; what is stored is the list's spelling, never the geocoder's (`PlaceSearch.districtIn`).
 */
export function districtIn(city: string, names: readonly string[]): string {
  for (const name of names) {
    const want = nameKey(name);
    for (const district of districtsOf(city)) {
      if (nameKey(district) === want) return district;
    }
  }
  return "";
}

/** The vocabulary's own spelling of `name` as a city or region, or "" (`PlaceSearch.cityIn`). */
export function cityIn(name: string): string {
  const want = nameKey(name);
  if (want === "") return "";
  for (const place of PLACES) {
    if (nameKey(place) === want) return place;
  }
  return "";
}

/** What a chosen search result tells the form: the pin, the city the geocoder put it in, and the district it named. */
export interface PickedResult {
  lat: number;
  lng: number;
  /** The city-level context name, when the geocoder named one («الدرعيه», «المجمعه»). */
  place?: string;
  /** The neighbourhood, when it named one. */
  neighborhood?: string;
}

/**
 * The place fields a chosen search result writes into the form (location_picker.dart's `_pickSuggestion`): the CITY
 * when the author had not picked one (the vocabulary's spelling of the result's city, or nothing when the vocabulary has
 * no such place), and the DISTRICT when none was picked, and only of the city the result is IN (`belongsTo`):
 * «الروضة، المجمعه» is not Riyadh's الروضة (the review of e8029e847: with الرياض picked, a result 160 km away filled
 * Riyadh's الروضة). The district is matched against the city the form holds after the fill, never the geocoder's.
 */
export function placeFilledBy(form: { city: string; district: string }, picked: PickedResult): { city: string; district: string } {
  const filled = form.city.trim() === "" ? cityIn(picked.place ?? "") : "";
  const city = filled !== "" ? filled : form.city;
  let district = form.district;
  if (district.trim() === "" && belongsTo(city, picked.place ?? "", picked.lat, picked.lng)) {
    district = districtIn(city, picked.neighborhood ? [picked.neighborhood] : []);
  }
  return { city, district };
}
