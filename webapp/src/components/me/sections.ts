// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
export interface MeSection {
  href: string;
  title: string;
  body: string;
  icon: string;
  /** Grouping for the rail. Order here is the order shown. */
  group: "listings" | "work" | "account";
}

/**
 * «نشاطي» first, in the app's order (profile_page.dart `_buildActivityGroup`; the owner, 14 Nov 2026, first-hand: «the
 * ask for a project then ads then the properties then the goods» for a customer, «the ads then the properties then the
 * goods» for a contractor, ONE goods row, «the only listtile should be my goods with a button add more», and «add a
 * descriptive hint below each»). Each row's `body` is the app's hint under the same row, word for word; the rows the app
 * has no twin of (طلباتي, المحادثات, المحفوظات and the account's) keep the site's own. The customer's ask is not here
 * (`ASK_SECTION`): it is an action, not a place, so the rail does not list it.
 */
export const ME_SECTIONS: MeSection[] = [
  { href: "/me/ads", title: "إعلاناتي الممولة", body: "إعلاناتك الممولة: تابع مراجعتها وعدّلها أو أعد نشرها", icon: "megaphone", group: "listings" },
  { href: "/me/properties", title: "عقاراتي", body: "إعلاناتك العقارية: تابع مراجعتها وعدّلها وحدّث حالة الصفقة", icon: "home", group: "listings" },
  // One name for this page everywhere: the nav said «إعلاناتي في السوق»,
  // the page heading said «عروضي في السوق», and the app's tile said just
  // «عروضي» — which collided with the quotes tile beside it.
  { href: "/me/goods", title: "عروضي في السوق", body: "عروضك من مواد البناء والمعدات: تابع مراجعتها وعدّلها، وأضف عرضًا جديدًا", icon: "box", group: "listings" },

  { href: "/me/requests", title: "طلباتي", body: "المشاريع التي نشرتها والعروض عليها", icon: "clipboard", group: "work" },
  { href: "/me/offers", title: "عروضي", body: "عروض الأسعار التي قدمتها على مشاريع العملاء ونتيجة كل عرض", icon: "tag", group: "work" },
  { href: "/me/chats", title: "المحادثات", body: "رسائلك مع العملاء والمقاولين", icon: "chat", group: "work" },
  { href: "/me/saved", title: "المحفوظات", body: "المقاولون والمشاريع التي حفظتها", icon: "heart", group: "work" },
  { href: "/me/ideabooks", title: "دفاتر الأفكار", body: "صور أعمال المقاولين التي حفظتها لتعود إليها", icon: "image", group: "work" },

  { href: "/me/profile", title: "ملفي", body: "بياناتك، تخصصاتك، ومدينتك", icon: "user", group: "account" },
  { href: "/me/nafath", title: "توثيق الهوية عبر النفاذ", body: "التحقق من هويتك عبر النفاذ الوطني الموحد", icon: "shield", group: "account" },
  { href: "/me/verification", title: "توثيق الحساب", body: "أرسل وثائقك للحصول على علامة التوثيق", icon: "badge", group: "account" },
  { href: "/me/notifications", title: "الإشعارات", body: "كل ما وصلك", icon: "bell", group: "account" },
  { href: "/me/settings", title: "الإعدادات", body: "الإشعارات وعرضك الافتراضي", icon: "cog", group: "account" },
  { href: "/me/blocked", title: "الحسابات المحظورة", body: "من حظرتهم، وإلغاء الحظر", icon: "ban", group: "account" },
];

/** The first group is the app's «نشاطي»: it holds the customer's ask as well as the ads, so «إعلاناتي» no longer names it. */
export const ME_GROUP_LABEL: Record<MeSection["group"], string> = {
  listings: "نشاطي",
  work: "مشاريعي",
  account: "حسابي",
};

export const ME_GROUP_ORDER: MeSection["group"][] = ["listings", "work", "account"];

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
};

/**
 * One group's rows on the hub: the rail's, with the customer's ask first in «نشاطي». Only an account known to be a
 * customer gets it; a build that cannot say which the account is (Firebase's: `null`) shows the rows everyone has.
 */
export function hubSections(group: MeSection["group"], wasCustomer: boolean | null): MeSection[] {
  const rows = ME_SECTIONS.filter((s) => s.group === group);
  return group === "listings" && wasCustomer === true ? [ASK_SECTION, ...rows] : rows;
}
