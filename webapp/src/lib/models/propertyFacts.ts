// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What an advert's page says about the property, in words: the rows of its «المواصفات» card, the price by the metre, the
 * count of openings — mobile-app/lib/ui/widgets/properties/property_facts.dart, ported function for function.
 *
 * THE OWNER'S RULE (23 Nov 2026, pathwalk items 18 and 20): «anything the user adds to the property has to be displayed — things
 * that have to be seen by the customers». The page drew the type's answered questions and nothing else, so the area the
 * publisher typed at the top of «المواصفات» (an advert's own `area`, not in `specs`) was never in the card; a new unit's «عمر
 * العقار» read «0 سنة»; the ground floor read «الدور: 0»; a yearly income read «1500000 ريال». Every one of those is said here,
 * once, for the viewer and for the owner alike, from the same catalogue the form asks its questions from (`askedFields`), so a
 * question added to a type is on its page the day it is asked.
 *
 * Pure: no React, no request. `propertyFacts.test.ts` walks every type under every offer it takes and holds that each question
 * the form asks is in them, in words, and holds the words to the Dart's.
 */
import { arabicCount } from "@/lib/arabicCount";
import { OFFER_TYPES, typeSpec, type PropertyTypeSpec, type SpecField } from "@/lib/generated/propertySchema";
import { LICENCE_SPEC_BADGES, licenceNumberGiven } from "@/lib/models/licenceBadges";
import { areaQuestion, askedFields, hasAreaQuestion, type AreaQuestion } from "@/lib/models/propertyAsked";

/** One line of «المواصفات»: `key` names it (`area`, or the question's own key), `label` is the question as the form asked it,
 *  `value` is the answer in words. */
export interface PropertyFact {
  key: string;
  label: string;
  value: string;
}

/** What the facts are made of: the part of an advert's view they read. */
export interface FactsOf {
  propertyType: string | null;
  offerType: string | null;
  offerGroup: string | null;
  /** The area the advert holds, 0 or null for none. */
  area: number | null;
  specs: Readonly<Record<string, unknown>>;
  /** An older advert's SPL short address, where one is held. */
  nationalAddress: string;
}

/**
 * `n` grouped in thousands, western digits, as the price is (`4722` → `4,722`, `1500000.5` → `1,500,000.5`; the Dart's
 * `groupThousands`): Arabic-Indic grouping rendered inconsistently across devices.
 */
export function groupThousands(n: number): string {
  const negative = n < 0;
  const text = String(negative ? -n : n);
  const dot = text.indexOf(".");
  const whole = dot < 0 ? text : text.slice(0, dot);
  const fraction = dot < 0 ? "" : text.slice(dot);
  const grouped = whole.replace(/(\d)(?=(\d{3})+$)/g, "$1,");
  return `${negative ? "-" : ""}${grouped}${fraction === ".0" ? "" : fraction}`;
}

/** The Dart's `_number`: whole numbers without a decimal point, grouped in thousands. */
const numberWords = (value: number): string => groupThousands(value);

/** Dart's `num.round()`: half away from zero (`Math.round` takes the half towards +∞, which differs below zero). */
const dartRound = (n: number): number => (n < 0 ? -Math.round(-n) : Math.round(n));

const YEAR_FORMS = { one: "سنة واحدة", two: "سنتان", few: "سنوات", many: "سنة" } as const;
const MONTH_FORMS = { one: "شهر واحد", two: "شهران", few: "أشهر", many: "شهرًا" } as const;

/**
 * «جديد» for a property whose age is 0, as the form's hint says to write it («اكتب 0 إن كان جديدًا»), and the years counted
 * the Arabic way otherwise («سنة واحدة»، «سنتان»، «5 سنوات»، «12 سنة»). «عمر العقار 0 سنة» was the walk's finding (F28, item 21).
 */
export function ageWords(years: number): string {
  return years <= 0 ? "جديد" : arabicCount(dartRound(years), YEAR_FORMS);
}

/**
 * What the answer to one question reads as on the page, or null when it is not drawn: a «لا», an empty text, an empty list.
 *
 * A «لا» is not drawn on purpose, as it always was: every yes/no question is a feature the property has, and its absence says
 * it. `field` gives the unit and the kind; a few keys have a word of their own where the number alone misleads (the form tells
 * the publisher to write 0 for the ground floor and for a new property). `used` is that the publisher called the property
 * «مستعمل»: a used property of age 0 is «أقل من سنة», never «جديد» beside «مستعمل». A minimum term of 0 months is no term, so it
 * is not drawn («0 شهر» says nothing a customer can use).
 */
export function specValueWords(field: Pick<SpecField, "key" | "unit">, value: unknown, used = false): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "نعم" : null;
  if (Array.isArray(value)) {
    const joined = value
      .filter((s): s is string => typeof s === "string")
      .map((s) => s.trim())
      .filter((s) => s !== "")
      .join("، ");
    return joined === "" ? null : joined;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (field.key === "ageYears") return value <= 0 && used ? "أقل من سنة" : ageWords(value);
    if (field.key === "floorNumber" && value === 0) return "الأرضي";
    if (field.unit === "شهر") return value <= 0 ? null : arabicCount(dartRound(value), MONTH_FORMS);
    return field.unit === undefined ? numberWords(value) : `${numberWords(value)} ${field.unit}`;
  }
  const text = String(value).trim();
  return text === "" ? null : text;
}

/** An offer type as the Dart reads it (`propertyOfferTypeFrom`): the key when it is one this build knows, else the first
 *  type of the stated group (say less rather than the opposite), else a sale. */
export function offerKeyOf(offerType: string | null, offerGroup: string | null): string {
  const raw = (offerType ?? "").trim();
  if (OFFER_TYPES.some((o) => o.key === raw)) return raw;
  const group = (offerGroup ?? "").trim();
  return OFFER_TYPES.find((o) => o.group === group)?.key ?? "sale";
}

/** The Dart's `kWantedArea` is `WANTED_AREA`; a type this build does not know is asked the plain «المساحة». */
const UNKNOWN_TYPE_AREA: AreaQuestion = { label: "المساحة", hint: "" };

/**
 * The area question this advert was asked: the type's own words, or «المساحة المطلوبة تقريبًا» for a «مطلوب» ad; null for a
 * type that asks none (a bed, a parking bay, an advertising board), whose area an older advert may still hold, unseen. A type
 * this build does not know is asked the plain «المساحة».
 */
export function areaQuestionOf(a: Pick<FactsOf, "propertyType" | "offerType" | "offerGroup">): AreaQuestion | null {
  const spec = a.propertyType ? typeSpec(a.propertyType) : undefined;
  if (!spec) return UNKNOWN_TYPE_AREA;
  return areaQuestion(spec, offerKeyOf(a.offerType, a.offerGroup));
}

/**
 * The rows of «المواصفات»: the area first, as the form asks it first, then each question the type is asked under this offer
 * that the publisher answered, in the catalogue's order — so two adverts of one type always read in one order.
 *
 * An answer the advert still holds from an offer it no longer has, or under a «نعم» since turned «لا», is not drawn
 * (`askedFields`). A licence's number is no viewer's (owner, 13 Nov 2026): its badge stands in the licence strip, unless
 * `licenceNumbers` — a moderator, who checks them, reads them in the table.
 */
export function propertyFacts(a: FactsOf, { licenceNumbers = false }: { licenceNumbers?: boolean } = {}): PropertyFact[] {
  const rows: PropertyFact[] = [];
  const area = areaQuestionOf(a);
  if (area !== null && a.area !== null && a.area > 0) {
    rows.push({ key: "area", label: area.label, value: `${numberWords(a.area)} م²` });
  }
  const spec = a.propertyType ? typeSpec(a.propertyType) : undefined;
  if (spec) rows.push(...specFacts(a, spec, licenceNumbers));
  // The SPL short address, where an older advert holds one: the form asks none today, but what a publisher gave is shown.
  const address = a.nationalAddress.trim();
  if (address !== "") rows.push({ key: "nationalAddress", label: "العنوان الوطني", value: address });
  return rows;
}

function specFacts(a: FactsOf, spec: PropertyTypeSpec, licenceNumbers: boolean): PropertyFact[] {
  const rows: PropertyFact[] = [];
  const used = a.specs.condition === "مستعمل";
  for (const field of askedFields(spec, offerKeyOf(a.offerType, a.offerGroup), a.specs)) {
    const value = a.specs[field.key];
    if (!licenceNumbers && Object.hasOwn(LICENCE_SPEC_BADGES, field.key) && licenceNumberGiven(value)) continue;
    const words = specValueWords(field, value, used);
    if (words !== null) rows.push({ key: field.key, label: field.label, value: words });
  }
  return rows;
}

/** What follows «ريال/م²»: «» for a sale, an off-plan sale and an auction, « سنويًا» for a yearly rent and an investment; null for any other offer. */
export type PerMeterBy = "" | " سنويًا" | null;

/**
 * The offers whose price is a whole price for the whole property over a stated area, and what the figure is by: a sale, an
 * off-plan sale, an auction (its opening price), a yearly rent and an investment (a rent by the year; owner, 23 Nov 2026). Not a
 * daily or a monthly rent (a price per night or per month over an area is no figure a customer compares), not a تقبيل (the
 * price is the key money alone), not a partnership, and not a «مطلوب» ad: a seeker's budget is not an asking price, and «per
 * metre» of it would be a figure nobody stated.
 */
export function perMeterBy(offerType: string | null, offerGroup: string | null): PerMeterBy {
  switch (offerKeyOf(offerType, offerGroup)) {
    case "sale":
    case "offPlanSale":
    case "auction":
      return "";
    case "yearlyRent":
    case "investment":
      return " سنويًا";
    default:
      return null;
  }
}

/**
 * «4,722 ريال/م²» for a sale, an off-plan sale and an auction, and «4,722 ريال/م² سنويًا» for a yearly rent and an investment —
 * the asking price by the metre, or null when the advert has none to give: no price, no area, or a type that asks no area (a
 * bed's price is not priced by the metre).
 * `area` is the one the page draws, already none for such a type (`roomCountsOf`).
 */
export function perMeterWords(price: number | null, area: number | null, by: PerMeterBy): string | null {
  if (by === null || price === null || price <= 0 || area === null || area <= 0) return null;
  return `${groupThousands(dartRound(price / area))} ريال/م²${by}`;
}

/** The Dart's `pricePerMeterWords` over an advert: the area counts only where the type asks one. */
export function pricePerMeterWords(
  a: Pick<FactsOf, "propertyType" | "offerType" | "offerGroup" | "area"> & { price: number | null },
): string | null {
  const area = a.area !== null && a.area > 0 && hasAreaQuestion(a.propertyType ?? "") ? a.area : null;
  return perMeterWords(a.price, area, perMeterBy(a.offerType, a.offerGroup));
}

/**
 * «مشاهدة واحدة»، «مشاهدتان»، «3 مشاهدات»، «11 مشاهدة»، «1,200 مشاهدة» — the page's count of openings, counted the Arabic way (the
 * last two digits decide, as they do when the number is read out) and grouped in thousands. Zero is «0 مشاهدة».
 */
export function viewsWords(count: number): string {
  if (count === 1) return "مشاهدة واحدة";
  if (count === 2) return "مشاهدتان";
  const tail = count % 100;
  const n = groupThousands(count);
  return tail >= 3 && tail <= 10 ? `${n} مشاهدات` : `${n} مشاهدة`;
}
