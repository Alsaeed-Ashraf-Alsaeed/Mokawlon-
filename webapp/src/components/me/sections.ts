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

export const ME_SECTIONS: MeSection[] = [
  { href: "/me/properties", title: "عقاراتي", body: "إعلاناتك العقارية وحالة مراجعتها", icon: "home", group: "listings" },
  // One name for this page everywhere: the nav said «إعلاناتي في السوق»,
  // the page heading said «عروضي في السوق», and the app's tile said just
  // «عروضي» — which collided with the quotes tile beside it.
  { href: "/me/goods", title: "عروضي في السوق", body: "ما تعرضه في سوق المواد", icon: "box", group: "listings" },
  { href: "/me/ads", title: "إعلاناتي الممولة", body: "الإعلانات التي نشرتها وحالتها", icon: "megaphone", group: "listings" },

  { href: "/me/requests", title: "طلباتي", body: "المشاريع التي نشرتها والعروض عليها", icon: "clipboard", group: "work" },
  { href: "/me/offers", title: "عروضي", body: "العروض التي قدّمتها على مشاريع", icon: "tag", group: "work" },
  { href: "/me/chats", title: "المحادثات", body: "رسائلك مع العملاء والمقاولين", icon: "chat", group: "work" },
  { href: "/me/saved", title: "المحفوظات", body: "المقاولون والمشاريع التي حفظتها", icon: "heart", group: "work" },
  { href: "/me/ideabooks", title: "دفاتر الأفكار", body: "الصور التي حفظتها لمشروعك", icon: "image", group: "work" },

  { href: "/me/profile", title: "ملفي", body: "بياناتك، تخصصاتك، ومدينتك", icon: "user", group: "account" },
  { href: "/me/nafath", title: "توثيق الهوية عبر النفاذ", body: "التحقق من هويتك عبر النفاذ الوطني الموحد", icon: "shield", group: "account" },
  { href: "/me/verification", title: "توثيق الحساب", body: "أرسل وثائقك للحصول على علامة التوثيق", icon: "badge", group: "account" },
  { href: "/me/notifications", title: "الإشعارات", body: "كل ما وصلك", icon: "bell", group: "account" },
  { href: "/me/settings", title: "الإعدادات", body: "الإشعارات وإعدادات عروض الأسعار", icon: "cog", group: "account" },
  { href: "/me/blocked", title: "الحسابات المحظورة", body: "من حظرتهم، وإلغاء الحظر", icon: "ban", group: "account" },
];

export const ME_GROUP_LABEL: Record<MeSection["group"], string> = {
  listings: "إعلاناتي",
  work: "مشاريعي",
  account: "حسابي",
};

export const ME_GROUP_ORDER: MeSection["group"][] = ["listings", "work", "account"];
