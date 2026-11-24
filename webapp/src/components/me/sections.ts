// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The account area's own navigation.
 *
 * It lived as a `SECTIONS` array inside `/me/page.tsx`, which made the hub the
 * only place it existed: every page *under* `/me` then had no navigation at
 * all, so moving between "عقاراتي" and "المحادثات" meant going back to the hub
 * first. That is a phone's arrangement — a list screen that pushes a detail
 * screen, with a back gesture to return — and on the web it is two extra
 * navigations for something a persistent rail answers in one.
 *
 * `icon` names a shape drawn in `MeNavIcon`; keeping it a key rather than a
 * component keeps this module free of JSX so a server page can import it
 * without pulling anything into the client bundle.
 */
import { IDEABOOKS_TITLE, SAVED_REQUESTS_TILE_VALUE, SAVED_REQUESTS_TITLE, SAVED_TILE_VALUE, SAVED_TITLE } from "@/lib/models/savedList";

export interface MeSection {
  href: string;
  title: string;
  body: string;
  icon: string;
  /** Grouping for the rail. Order here is the order shown. */
  group: "listings" | "advertise" | "account";
  /** Whose row it is on the hub: a contractor's («عروضي»), a customer's («مشاريعي»), or everyone's when absent. */
  role?: "contractor" | "customer";
  /** A row drawn for everyone BUT a customer, and in no role's wide look: «الطلبات المحفوظة», behind the app's `seesProjectsBoard` (a guest's
   *  and a contractor's, never a customer's). A build that cannot say who the account is (`null`) lists it, so it is never out of reach. */
  notForCustomers?: boolean;
}

/** The hint under a contractor's «عروضي», the first row of «حسابي» (the app's `kMyOffersRowHint`, b7a9814c; the owner,
 *  16 Nov 2026: «here you moniter all the porjects offers and can messgae the user if they accept your offer»). */
export const MY_OFFERS_HINT = "هنا تتابع كل عروضك على المشاريع، ويمكنك مراسلة العميل إذا قبل عرضك";

/**
 * «نشاطي» first, in the app's order (profile_page.dart `_buildActivityGroup`): a contractor's «عروضي» FIRST of every row
 * (b7a9814c; the owner, 16 Nov 2026: «my offers in the contractor shoud be on the top of all the listiles»); a
 * customer's ask, then «مشاريعي», the projects they published (530ec5f5: «add a listile with the projects the user
 * published»; since 852fedb4 the only way to them, the bar's «طلباتي» gone); then the ads, the properties and the ONE
 * goods row (the owner, 14 Nov 2026), the saved and the idea books. Each row's `body` is the app's hint under the same
 * row, word for word; the rows the app has no twin of (المحادثات and the account's) keep the site's own. The
 * customer's ask is not here (`ASK_SECTION`): it is an action, not a place, so the rail does not list it — nor «أضف
 * إعلانًا ممولًا» (`ADVERTISE_SECTION`). The rail lists every place, both roles' included; the hub draws a role's rows for
 * that role alone (`hubSections`).
 */
export const ME_SECTIONS: MeSection[] = [
  { href: "/me/offers", title: "عروضي", body: MY_OFFERS_HINT, icon: "tag", group: "listings", role: "contractor" },
  { href: "/me/requests", title: "مشاريعي", body: "المشاريع التي نشرتها: تابع عروض المقاولين عليها أو أغلقها", icon: "clipboard", group: "listings", role: "customer" },
  { href: "/me/ads", title: "إعلاناتي الممولة", body: "إعلاناتك الممولة: تابع مراجعتها وعدّلها أو أعد نشرها", icon: "megaphone", group: "listings" },
  { href: "/me/properties", title: "عقاراتي", body: "إعلاناتك العقارية: تابع مراجعتها وعدّلها وحدّث حالة الصفقة", icon: "home", group: "listings" },
  // One name for this page everywhere: the nav said «إعلاناتي في السوق», the page heading said «عروضي في السوق», and the
  // app's tile said just «عروضي» — which collided with the quotes tile beside it.
  { href: "/me/goods", title: "عروضي في السوق", body: "عروضك من مواد البناء والمعدات: تابع مراجعتها وعدّلها، وأضف عرضًا جديدًا", icon: "box", group: "listings" },
  // The app's «المفضلة» row, word for word (profile_page.dart, kSavedTileValue): the page the heart on a contractor says it saves to.
  { href: "/me/saved", title: SAVED_TITLE, body: SAVED_TILE_VALUE, icon: "heart", group: "listings" },
  // The app's «الطلبات المحفوظة» row, on its own page after «المفضلة» (profile_page.dart): the hint word for word; a contractor's row only
  // (`seesProjectsBoard`: the owner, 12 Nov 2026: «projects listing should not appear to the normal user»). The app adds the count after the
  // hint when the list holds any; the hub reads no saved list, so it says the hint alone.
  { href: "/me/saved-requests", title: SAVED_REQUESTS_TITLE, body: SAVED_REQUESTS_TILE_VALUE, icon: "bookmark", group: "listings", notForCustomers: true },
  { href: "/me/ideabooks", title: IDEABOOKS_TITLE, body: "صور أعمال المقاولين التي حفظتها لتعود إليها", icon: "image", group: "listings" },

  { href: "/me/profile", title: "ملفي", body: "بياناتك، تخصصاتك، ومدينتك", icon: "user", group: "account" },
  { href: "/me/nafath", title: "توثيق الهوية عبر النفاذ", body: "التحقق من هويتك عبر النفاذ الوطني الموحد", icon: "shield", group: "account" },
  { href: "/me/verification", title: "توثيق الحساب", body: "أرسل وثائقك للحصول على علامة التوثيق", icon: "badge", group: "account" },
  // The app's two tabs of their own, beside each other here.
  { href: "/me/chats", title: "المحادثات", body: "رسائلك مع العملاء والمقاولين", icon: "chat", group: "account" },
  { href: "/me/notifications", title: "الإشعارات", body: "كل ما وصلك", icon: "bell", group: "account" },
  { href: "/me/settings", title: "الإعدادات", body: "الإشعارات وعرضك الافتراضي", icon: "cog", group: "account" },
  { href: "/me/blocked", title: "الحسابات المحظورة", body: "من حظرتهم، وإلغاء الحظر", icon: "ban", group: "account" },
];

/** The first group is the app's «نشاطي»; «أعلن» is the app's section of its own (10 Nov 2026: «move to the profile as a
 *  section»); the account's rows close the page. */
export const ME_GROUP_LABEL: Record<MeSection["group"], string> = {
  listings: "نشاطي",
  advertise: "أعلن",
  account: "حسابي",
};

/** The rail's groups: places only. «أعلن» holds an action, so it is the hub's alone (`HUB_GROUP_ORDER`). */
export const ME_GROUP_ORDER: MeSection["group"][] = ["listings", "account"];

/** The hub's groups, in the app's order: «نشاطي», then «أعلن», then the account. */
export const HUB_GROUP_ORDER: MeSection["group"][] = ["listings", "advertise", "account"];

/**
 * The customer's first row, the app's «أطلب تنفيذ خدمة أو مشروع» with its hint (`_isCustomer` only): the new project
 * form, which a contractor's account cannot post from anyway (NOT-A-CUSTOMER, 0369).
 */
export const ASK_SECTION: MeSection = {
  href: "/me/requests/new",
  title: "أطلب تنفيذ خدمة أو مشروع",
  body: "اكتب ما تحتاجه، ويرسل لك المقاولون عروض أسعارهم",
  icon: "tool",
  group: "listings",
  role: "customer",
};

/**
 * The app's «أعلن» section (`_buildAdvertiseGroup`, every signed-in account): «أضف إعلانًا ممولًا», the paid-ad form —
 * what the site's header offered as «أعلن» until the app moved it into حسابي (10 Nov 2026).
 */
export const ADVERTISE_SECTION: MeSection = {
  href: "/me/ads/new",
  title: "أضف إعلانًا ممولًا",
  body: "يظهر في الصفحة الرئيسية لكل الزوار",
  icon: "megaphone",
  group: "advertise",
};

/**
 * One group's rows on the hub, in the app's order. «نشاطي»: a contractor's «عروضي» first; a customer's ask, then
 * «مشاريعي»; then everyone's. A build that cannot say which the account is (Firebase's: `null`) shows both roles' places
 * and no ask, so neither list is out of reach. «أعلن»: its one row, for every account.
 */
export function hubSections(group: MeSection["group"], wasCustomer: boolean | null): MeSection[] {
  if (group === "advertise") return [ADVERTISE_SECTION];
  const rows = ME_SECTIONS.filter((s) => s.group === group);
  if (group !== "listings") return rows;
  const mine = rows.filter((s) => shownTo(s, wasCustomer));
  return wasCustomer === true ? [ASK_SECTION, ...mine] : mine;
}

/**
 * One group's places in the rail, for whom the app draws them (the lead's decision of 19 Nov 2026, the owner's «the
 * features are exactly the app's»): a contractor's rail holds «عروضي» and no «مشاريعي», a customer's «مشاريعي» and no
 * «عروضي», as «حسابي» draws them (`hubSections`). Places only: the ask and «أضف إعلانًا ممولًا» are actions, the hub's
 * alone. A build that cannot say which the account is (`null`) lists both roles' places, so neither is out of reach.
 */
export function railSections(group: MeSection["group"], wasCustomer: boolean | null): MeSection[] {
  return ME_SECTIONS.filter((s) => s.group === group && shownTo(s, wasCustomer));
}

/** Whether a row is drawn for this account: its role's, or everyone's; `notForCustomers` rows for no customer. `null` (cannot say) shows all. */
function shownTo(s: MeSection, wasCustomer: boolean | null): boolean {
  if (s.notForCustomers && wasCustomer === true) return false;
  return s.role === undefined || wasCustomer === null || (s.role === "customer") === wasCustomer;
}
