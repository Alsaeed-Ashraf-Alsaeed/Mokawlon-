// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Which questions the property form asks (the owner, 19 Nov 2026, first-hand: «based on the picked types in the first
 * stepper the details we ask should be precisely details that are only related to this type … if I picked a bed space we
 * should not ask for area»; the app's 1a511bdf): `fieldsFor`, `askedFields`, `askedAnswers` and the area question of
 * mobile-app/lib/data/properties/property_schema.dart.
 *
 * A STAND-IN for the generated mirror, as propertyHints.ts is. The app keeps when a question is asked on the question
 * (`SpecField.offers`, `.whenTrue`, `.forWanted`, `.retired`) and a type's area question on the type
 * (`PropertyTypeSpec.area`); backend/tools/generate_property_schema.mjs emits none of them into
 * `@/lib/generated/propertySchema` yet. propertyAsked.test.ts parses the Dart and holds every row here to it, for every
 * question of every type, so a rule the app changes fails here first. Once the generator emits them, these tables give
 * way to the mirror's own fields.
 *
 * Shaped as the hints are: a question's rule is found by its key (`SPEC_ASKED`) unless its type asks it under another
 * rule (`SPEC_ASKED_BY_TYPE`, which replaces the key's rule whole: a room's «السكن مخصص لـ» is asked under every offer
 * a room has and retires «الجميع»).
 */
import { fieldsFor as everyQuestionOf, offerInfo, type PropertyTypeSpec, type SpecField } from "@/lib/generated/propertySchema";

/** When one question is asked. Every member absent is the Dart's default: asked under every offer, of every ad. */
export interface AskedRule {
  /** `SpecField.offers`: the offers, by key, it is asked under. */
  readonly offers?: readonly string[];
  /** `SpecField.whenTrue`: the yes/no question that must be answered yes before it is asked (مسبح مدفأ after مسبح). */
  readonly whenTrue?: string;
  /** `SpecField.forWanted`, stated only when false: a «مطلوب» ad is not asked it (no deed, no licence to give). */
  readonly forWanted?: false;
  /** `SpecField.retired`: options still valid in stored answers, never offered again. */
  readonly retired?: readonly string[];
}

/** `AreaQuestion`: what is measured, in the type's words, the line under it, and whether it must be answered. */
export interface AreaQuestion {
  readonly label: string;
  readonly hint: string;
  readonly required?: true;
}

/** Own keys only: a key such as «constructor» names no type and no question, whatever `Object.prototype` holds. */
function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

export const SPEC_ASKED: Readonly<Record<string, AskedRule>> = {
  allowedOccupants: { offers: ["yearlyRent", "monthlyRent", "dailyRent"] },
  paymentSchedule: { offers: ["yearlyRent", "investment"], retired: ["يومية"] },
  // «حالة العقار» offers «جديد» and «مستعمل» only, on every type that asks it (the app's `_condition` and
  // `_conditionOptional`; the owner, 23 Nov 2026: «17-fix it»): the category row's «قيد الإنشاء» already says «تحت الإنشاء» and
  // «عظم». They stay in the options, which are append-only, so an advert that holds one still draws it and validates.
  condition: { retired: ["تحت الإنشاء", "عظم"] },
  deposit: { offers: ["yearlyRent", "monthlyRent", "dailyRent"] },
  billsIncluded: { offers: ["yearlyRent", "monthlyRent"] },
  availableFrom: { offers: ["yearlyRent", "monthlyRent"] },
  minimumTermMonths: { offers: ["monthlyRent"] },
  heatedPool: { whenTrue: "pool" },
  buildingPermit: { forWanted: false },
  annualIncome: { offers: ["sale", "auction", "investment", "partnership"], forWanted: false },
  occupancyRate: { offers: ["sale", "auction", "investment", "partnership"], forWanted: false },
  tourismLicense: { offers: ["monthlyRent", "yearlyRent", "sale", "investment", "auction", "partnership"], forWanted: false },
  weekendPrice: { offers: ["dailyRent"] },
  holidayPrice: { offers: ["dailyRent"] },
  municipalLicense: { forWanted: false },
  wellLicense: { whenTrue: "well", forWanted: false },
  pump: { whenTrue: "well" },
  currentLeaseEnd: { offers: ["keyMoney"] },
  currentRent: { offers: ["keyMoney"] },
  includesFixtures: { offers: ["keyMoney"] },
  healthLicense: { forWanted: false },
  educationLicense: { forWanted: false },
  industrialLicense: { forWanted: false },
  planNumber: { forWanted: false },
  parcelNumber: { forWanted: false },
  northLength: { forWanted: false },
  southLength: { forWanted: false },
  eastLength: { forWanted: false },
  westLength: { forWanted: false },
};

export const SPEC_ASKED_BY_TYPE: Readonly<Record<string, Readonly<Record<string, AskedRule>>>> = {
  room: { allowedOccupants: { retired: ["الجميع"] } },
  bedSpace: { allowedOccupants: { retired: ["عوائل", "الجميع"] } },
  hotel: { tourismLicense: { forWanted: false } },
};

// The three lines most types put under their area (`_deedArea`, `_unitArea`, `_placeArea`).
const DEED_AREA = "كما في الصك، بالمتر المربع";
const UNIT_AREA = "من الداخل كما في الصك أو العقد، بالمتر المربع";
const PLACE_AREA = "بالمتر المربع، كما في الصك أو العقد";

/** `PropertyTypeSpec.area` of every type: null where the type has none (a bed, a parking bay, an advertising board). */
export const TYPE_AREA: Readonly<Record<string, AreaQuestion | null>> = {
  apartment: { label: "مساحة الشقة", hint: UNIT_AREA },
  floor: { label: "مساحة الدور", hint: UNIT_AREA },
  villa: { label: "مساحة الأرض", hint: DEED_AREA },
  duplex: { label: "مساحة الأرض", hint: DEED_AREA },
  townhouse: { label: "مساحة الأرض", hint: DEED_AREA },
  traditionalHouse: { label: "مساحة الأرض", hint: DEED_AREA },
  palace: { label: "مساحة الأرض", hint: DEED_AREA },
  residentialBuilding: { label: "مساحة الأرض", hint: DEED_AREA },
  annex: { label: "مساحة الملحق", hint: UNIT_AREA },
  studio: { label: "مساحة الاستوديو", hint: UNIT_AREA },
  room: { label: "مساحة الغرفة", hint: UNIT_AREA },
  bedSpace: null,
  hotelApartment: { label: "مساحة الشقة", hint: UNIT_AREA },
  compound: { label: "مساحة الأرض", hint: DEED_AREA },
  workerHousing: { label: "مساحة السكن", hint: PLACE_AREA },
  restHouse: { label: "مساحة الاستراحة", hint: PLACE_AREA },
  chalet: { label: "مساحة الشاليه", hint: PLACE_AREA },
  camp: { label: "مساحة الموقع", hint: PLACE_AREA },
  farm: { label: "مساحة المزرعة", hint: DEED_AREA, required: true },
  shop: { label: "مساحة المحل", hint: UNIT_AREA },
  showroom: { label: "مساحة المعرض", hint: UNIT_AREA },
  office: { label: "مساحة المكتب", hint: UNIT_AREA },
  mall: { label: "مساحة الأرض", hint: DEED_AREA },
  commercialBuilding: { label: "مساحة الأرض", hint: DEED_AREA },
  tower: { label: "مساحة الأرض", hint: DEED_AREA },
  hotel: { label: "مساحة الأرض", hint: DEED_AREA },
  restaurant: { label: "مساحة المطعم", hint: UNIT_AREA },
  weddingHall: { label: "مساحة القاعة", hint: PLACE_AREA },
  gasStation: { label: "مساحة الأرض", hint: DEED_AREA },
  gym: { label: "مساحة الصالة", hint: UNIT_AREA },
  clinic: { label: "مساحة العيادة", hint: UNIT_AREA },
  school: { label: "مساحة الأرض", hint: DEED_AREA },
  warehouse: { label: "مساحة المستودع", hint: PLACE_AREA, required: true },
  workshop: { label: "مساحة الورشة", hint: PLACE_AREA },
  factory: { label: "مساحة المصنع", hint: PLACE_AREA, required: true },
  storageUnit: { label: "مساحة المخزن", hint: UNIT_AREA },
  shed: { label: "مساحة الحظيرة", hint: PLACE_AREA },
  residentialLand: { label: "مساحة الأرض", hint: DEED_AREA, required: true },
  commercialLand: { label: "مساحة الأرض", hint: DEED_AREA, required: true },
  mixedUseLand: { label: "مساحة الأرض", hint: DEED_AREA, required: true },
  industrialLand: { label: "مساحة الأرض", hint: DEED_AREA, required: true },
  agriculturalLand: { label: "مساحة الأرض", hint: DEED_AREA, required: true },
  landBlock: { label: "المساحة الإجمالية", hint: DEED_AREA, required: true },
  parking: null,
  rooftop: { label: "مساحة السطح", hint: PLACE_AREA },
  adSpace: null,
  offPlanProject: { label: "مساحة المشروع", hint: DEED_AREA },
  shellStructure: { label: "مساحة الأرض", hint: DEED_AREA },
};

/** `kWantedArea`: what a «مطلوب» ad is asked instead of its type's area question, never required. */
export const WANTED_AREA: AreaQuestion = { label: "المساحة المطلوبة تقريبًا", hint: "بالمتر المربع — تقريبًا" };

/** The rule `typeKey` asks `fieldKey` under: the type's own where it has one, else the key's, else the default. */
export function askedRule(typeKey: string, fieldKey: string): AskedRule {
  const byType = own(SPEC_ASKED_BY_TYPE, typeKey);
  return (byType && own(byType, fieldKey)) ?? own(SPEC_ASKED, fieldKey) ?? {};
}

const isWanted = (offerKey: string) => offerInfo(offerKey)?.group === "wanted";

/**
 * `fieldsFor`: every question the type may be asked under the offer, in display order, less what the offer does not ask
 * and, for a «مطلوب» ad, what a seeker cannot know. A question that waits on another is still in here; `askedFields` is
 * what the form draws.
 */
export function questionsUnder(spec: PropertyTypeSpec, offerKey: string): SpecField[] {
  const wanted = isWanted(offerKey);
  return everyQuestionOf(spec, offerKey).filter((f) => {
    const rule = askedRule(spec.key, f.key);
    return (!rule.offers || rule.offers.includes(offerKey)) && (!wanted || rule.forWanted !== false);
  });
}

/**
 * `askedFields`: what the form asks the type under the offer given the answers so far, less each question whose parent is
 * not answered yes. The parent must itself be asked, earlier in the list: a stale «نعم» kept from an offer that asked it
 * opens nothing. The form draws these, checks these and sends only these; the advert's page reads these too.
 */
export function askedFields(
  spec: PropertyTypeSpec,
  offerKey: string,
  answers: Readonly<Record<string, unknown>>,
): SpecField[] {
  const asked = new Set<string>();
  const out: SpecField[] = [];
  for (const f of questionsUnder(spec, offerKey)) {
    const parent = askedRule(spec.key, f.key).whenTrue;
    if (parent !== undefined && !(asked.has(parent) && answers[parent] === true)) continue;
    asked.add(f.key);
    out.push(f);
  }
  return out;
}

/** `askedAnswers`: the answers cut to the keys `askedFields` asks, which is what the form sends. */
export function askedAnswers<V>(
  spec: PropertyTypeSpec,
  offerKey: string,
  answers: Readonly<Record<string, V>>,
): Record<string, V> {
  const keys = new Set(askedFields(spec, offerKey, answers).map((f) => f.key));
  return Object.fromEntries(Object.entries(answers).filter(([k]) => keys.has(k)));
}

/**
 * The area question «المواصفات» opens with (`_areaQuestion`): the type's own words, the seeker's for a «مطلوب» ad, or
 * null for a type that has none.
 */
export function areaQuestion(spec: PropertyTypeSpec, offerKey: string): AreaQuestion | null {
  const area = own(TYPE_AREA, spec.key);
  if (!area) return null;
  return isWanted(offerKey) ? WANTED_AREA : area;
}

/** `Property.hasAreaQuestion`: whether the form asks the type an area. A type this build does not know draws what it holds. */
export function hasAreaQuestion(typeKey: string): boolean {
  return own(TYPE_AREA, typeKey) !== null;
}

/** `_areaProblem`: what is wrong with the area typed under the question, or null. */
export function areaProblem(question: AreaQuestion | null, typed: string): string | null {
  if (!question) return null;
  const text = typed.trim();
  const area = text === "" ? null : Number(text);
  if (text !== "" && (area === null || !Number.isFinite(area) || area < 0 || area > 10000000)) {
    return "أدخل مساحة صحيحة بالمتر المربع";
  }
  if (question.required && (area === null || !(area > 0))) return `أدخل ${question.label} بالمتر المربع`;
  return null;
}

/**
 * `_areaToSend`: the area this write sends. A type with no area question sends none, except that an edit of the same type
 * keeps the area the advert already holds, unseen.
 */
export function areaToSend(
  question: AreaQuestion | null,
  typed: string,
  typeKey: string,
  existing: { readonly propertyType: string; readonly area: number } | null,
): number {
  if (question) {
    const n = Number(typed.trim());
    return typed.trim() !== "" && Number.isFinite(n) ? n : 0;
  }
  return existing && existing.propertyType === typeKey ? existing.area : 0;
}
