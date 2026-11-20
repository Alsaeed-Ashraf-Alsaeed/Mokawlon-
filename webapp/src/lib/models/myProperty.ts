// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * «عقاراتي» as the app draws it (my_properties_page.dart, my_property_card.dart, deal_hint.dart): since 696f76e2 each ad
 * is the compact card the owner picked (design C, 16 Nov 2026), with its status, its views and «تعديل» INSIDE it, and
 * under the photo row what the owner must read about it; since 650525ef (0484) an ad its broker's FAL ending hid says so,
 * offers the FAL's check, and offers no pause. The words are the app's, each one; the rules are its rules.
 */
import {
  cardOfferLabel, isLicenceExpired, isLive, metaLine, offerLabel, ownerPillOf, priceLabel, priceUnitLabel, type CheckedProperty,
  type OwnerInk, type Property,
} from "./property";

/** The app's words on «عقاراتي», each copied from the Dart (myProperty.test.ts holds them to it). */
export const MY_PROPERTY_WORDS = {
  title: "عقاراتي",
  add: "إضافة عقار",
  /** The deal chips (owner, 12 Nov 2026: «add filters my properties page with closed and opened»). */
  chipAll: "الكل",
  chipOpen: "المفتوحة",
  chipClosed: "المغلقة",
  emptyAll: "لم تنشر أي إعلان عقاري بعد.\nأضف عقارك وسيظهر بعد مراجعته واعتماده",
  emptyOpen: "لا توجد عقارات مفتوحة",
  emptyClosed: "لا توجد عقارات مغلقة.\nيُغلق العقار حين يتم بيعه أو تأجيره",
  loadFailed: "تعذر تحميل عقاراتك، تحقق من الاتصال",
  end: "لا توجد إعلانات أخرى",
  rejected: "سبب الرفض: ",
  /** MyPropertiesFalText.hidden: the box inside a FAL-hidden ad's card. */
  falHidden: "انتهت رخصة فال فأُخفي هذا الإعلان — جدّد الرخصة لدى الهيئة العامة للعقار ثم تحقق منها هنا، ويعود الإعلان من تلقاء نفسه دون مراجعة جديدة.",
  falRenew: "تحقق من رخصة فال",
  /** MyPropertiesFalText.renewed: the toast after a valid check, which is the renewal. */
  falRenewed: "تم التحقق من رخصة فال — عادت إعلاناتك المخفية",
  licenceLapsed: "انتهت صلاحية ترخيص الإعلان فتوقف عرضه — أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار ثم جدّد الإعلان.",
  /** kDealHint, kDealFirstTip, kDealFirstTipOk (A-1). */
  dealHint: "تم الاتفاق؟ أغلق الإعلان من محادثة المهتم لتحصل على تقييم",
  dealTip: "أغلق إعلانك عند الاتفاق لتحصل على تقييم يرفع ثقة المهتمين",
  dealTipOk: "فهمت",
  edit: "تعديل",
  editAndResend: "تعديل وإعادة الإرسال",
  actions: "إجراءات",
  deal: "تحديث حالة الصفقة",
  dealTitle: "حالة الصفقة",
  remove: "حذف",
  removeTitle: "حذف الإعلان العقاري",
  removeBody: "سيتم حذف الإعلان نهائيًا ولا يمكن التراجع.",
  removeConfirm: "حذف نهائي",
  cancel: "إلغاء",
  dealFailed: "تعذر تحديث حالة الصفقة",
  /** kVerifiedAd: the card's mark of a live ad licence (no number on this card, as the app's). */
  verified: "إعلان موثّق",
} as const;

/** The device's key for the first-deal tip once dismissed (kDealTipSeenKey). */
export const DEAL_TIP_SEEN_KEY = "dealTipSeen";

/** The page's chip, as GET /me/properties?deal= takes it (kMineDealOpen, kMineDealClosed); null is «الكل». */
export type MineDeal = "open" | "closed";
export const mineDealFrom = (v: unknown): MineDeal | null => (v === "open" || v === "closed" ? v : null);

/** The chips in the app's order: «الكل» · «المفتوحة» · «المغلقة». */
export const MINE_DEAL_CHIPS: ReadonlyArray<readonly [MineDeal | null, string]> = [
  [null, MY_PROPERTY_WORDS.chipAll],
  ["open", MY_PROPERTY_WORDS.chipOpen],
  ["closed", MY_PROPERTY_WORDS.chipClosed],
];

/** What an empty list says under a chip (`_emptyMessage`). */
export function mineEmptyText(deal: MineDeal | null): string {
  if (deal === "closed") return MY_PROPERTY_WORDS.emptyClosed;
  if (deal === "open") return MY_PROPERTY_WORDS.emptyOpen;
  return MY_PROPERTY_WORDS.emptyAll;
}

/** The app's `needsFreshLicence`: a lapsed ad licence on an ad that carries one (a wanted ad carries none). */
export const needsFreshLicence = (p: Property, now = Date.now()): boolean => isLicenceExpired(p, now) && p.offerGroup !== "wanted";

/** Where a deal is closed (A-1): a line in every live ad's card but a wanted one's (`showsDealHint`). */
export const showsDealHint = (p: Property, now = Date.now()): boolean => isLive(p, now) && p.offerGroup !== "wanted";

/** «تعديل», or «تعديل وإعادة الإرسال» over a refusal or a lapsed licence: the form says the rest. */
export const editLabelOf = (p: Property, now = Date.now()): string =>
  p.status === "rejected" || needsFreshLicence(p, now) ? MY_PROPERTY_WORDS.editAndResend : MY_PROPERTY_WORDS.edit;

/** One thing the owner must read about an ad, drawn inside its card under the photo row. */
export type MyPropertyNotice =
  | { kind: "rejected"; text: string }
  | { kind: "falHidden"; text: string }
  | { kind: "licence"; text: string }
  | { kind: "dealHint"; text: string };

/** The card's notices, in the app's order (`_notices`). */
export function myPropertyNotices(p: CheckedProperty, now = Date.now()): MyPropertyNotice[] {
  const out: MyPropertyNotice[] = [];
  // The refusal, in red: the reason is the only thing that tells the author what to change before trying again.
  if (p.status === "rejected" && p.reviewNote.trim() !== "") out.push({ kind: "rejected", text: `${MY_PROPERTY_WORDS.rejected}${p.reviewNote}` });
  // Hidden by the FAL's end: the renewal brings it back by itself, with no review (the owner, 18 Nov 2026).
  if (p.falHidden) out.push({ kind: "falHidden", text: MY_PROPERTY_WORDS.falHidden });
  if (needsFreshLicence(p, now) && p.status === "approved" && !p.falHidden) out.push({ kind: "licence", text: MY_PROPERTY_WORDS.licenceLapsed });
  if (showsDealHint(p, now)) out.push({ kind: "dealHint", text: MY_PROPERTY_WORDS.dealHint });
  return out;
}

/**
 * Whether the pause switch is offered: approved, its licence and its run not over (the API refuses a switch over either,
 * and the board leaves an ended run out), and not hidden by the FAL's end, which the server refuses too (`fal_hidden`)
 * until the renewal.
 */
export const switchOffered = (r: { status: string; runOver: boolean; falHidden: boolean }): boolean =>
  r.status === "approved" && !r.runOver && !r.falHidden;

/** One entry of an ad's «إجراءات» menu. */
export type MyPropertyAction = "switch" | "deal" | "remove";

/** The «إجراءات» menu, in the app's order: the switch where it is offered, the deal over an approved ad, the delete. */
export function actionsMenuOf(r: { status: string; runOver: boolean; falHidden: boolean }): MyPropertyAction[] {
  const out: MyPropertyAction[] = [];
  if (switchOffered(r)) out.push("switch");
  if (r.status === "approved") out.push("deal");
  out.push("remove");
  return out;
}

/** The compact card's face (design C): everything it draws, as plain data a server component hands down. */
export interface MyPropertyCardView {
  id: string;
  /** Where the photo row opens: the ad's page; null for a row a takedown hid, which opens nothing. */
  href: string | null;
  /**
   * The address the ad's page names its first photo by (its canonical path), which the photo here is named by too, so
   * it flies to that photo and back (V's `Morph`). Not always `href`: on the new backend an ad off the board opens by
   * its id, and its page names itself by its slug. Null where `href` is.
   */
  morph: string | null;
  title: string;
  coverImage: string | null;
  /** The offer's chip on the photo («للبيع», «إيجار سنوي», …). */
  offer: string | null;
  /** The status; null where the takedown's mark stands instead. */
  pill: { label: string; ink: OwnerInk } | null;
  /** «محجوز» beside the status: the photo is too small for a second chip. */
  reserved: boolean;
  /** The scan line, or the offer's label when the list carries no facts. */
  meta: string;
  price: string;
  /** The price's unit, none for «على السوم». */
  unit: string | null;
  /** «city · district»; empty when the list carries no place (the API's owner list). */
  place: string;
  views: number | null;
  /** «إعلان موثّق»: a live ad licence (a lapsed one is not drawn with the mark). */
  verified: boolean;
  takenDown: boolean;
}

export function myPropertyCardOf(
  p: CheckedProperty,
  at: { href: string; views: number | null; takenDown: boolean; morph?: string },
  now = Date.now(),
): MyPropertyCardView {
  const meta = metaLine(p);
  const priced = p.price > 0;
  return {
    id: p.id,
    href: at.takenDown ? null : at.href,
    morph: at.takenDown ? null : at.morph ?? at.href,
    title: p.title,
    coverImage: p.images[0] ?? null,
    offer: cardOfferLabel({ offerType: p.offerType || null, offerGroup: p.offerGroup }),
    pill: at.takenDown ? null : ownerPillOf(p, now),
    reserved: !at.takenDown && p.dealStatus === "reserved",
    meta: meta === "" ? offerLabel({ offerType: p.offerType || null, offerGroup: p.offerGroup }) : meta,
    price: priceLabel({ price: priced ? p.price : null }),
    unit: priced ? priceUnitLabel({ offerType: p.offerType || null }) : null,
    place: p.district.trim() === "" ? p.city : `${p.city} · ${p.district}`,
    views: at.views,
    verified: !isLicenceExpired(p, now) && p.adLicenseNumber.trim() !== "",
    takenDown: at.takenDown,
  };
}
