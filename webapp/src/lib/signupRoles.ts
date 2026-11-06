// منصة مقاولون — the two accounts, as sign-up names them (SIGNUP-ROLES, SIGNUP-GUIDE, ACCOUNT-SHEET; the owner, 6 Nov
// 2026, on the app; the site builds what the app ships, AGENTS.md). Word for word the app's declarations in
// `mobile-app/lib/ui/pages/signup_wall_page.dart` (`signupRoles`, `signupGuide`, `signupComparison`), held there by
// `src/lib/__tests__/signupRoles.test.ts`. Each "can" is a door the server opens to that account and each "cannot" one
// it shuts: a quote, a portfolio and verification are a contractor's (`not_a_contractor`), a project request a
// customer's (`not_a_customer`, 0369); a property, a market listing and an advert are open to both.

export type AccountRole = "customer" | "contractor";

export interface SignupRole {
  /** What A3 takes as `role`. */
  value: AccountRole;
  title: string;
  /** «سجّل بهذا الحساب إذا…»: who should choose it. */
  forWhom: string;
  /** The account in one line, where «إنشاء حساب» offers the choice (the app's sheet; the site's /join). */
  short: string;
  abilities: readonly string[];
  /** What this account cannot do, and which account can. */
  notFor: readonly string[];
}

export interface SignupDifference {
  label: string;
  customer: boolean;
  contractor: boolean;
}

export const SIGNUP_GUIDE: readonly string[] = [
  "تبحث عن مقاول ينفّذ لك عملًا؟ اختر «صاحب مشروع أو عقار»",
  "تنفّذ أعمال المقاولات وتريد مشاريع جديدة؟ اختر «مقاول»",
  "تريد عرض عقار أو نشر إعلان أو بيع منتج فقط؟ الحسابان يستطيعان ذلك",
];

export const SIGNUP_COMPARISON: readonly SignupDifference[] = [
  { label: "نشر طلب مشروع واستقبال عروض الأسعار", customer: true, contractor: false },
  { label: "تقديم عروض أسعار على المشاريع", customer: false, contractor: true },
  { label: "ملف تجاري بالأعمال السابقة والتقييمات", customer: false, contractor: true },
  { label: "توثيق الحساب كمقاول", customer: false, contractor: true },
  { label: "عرض عقار للبيع أو الإيجار", customer: true, contractor: true },
  { label: "نشر إعلان", customer: true, contractor: true },
  { label: "عرض منتجات ومعدات في السوق", customer: true, contractor: true },
  { label: "المحادثة", customer: true, contractor: true },
];

export const SIGNUP_ROLES: readonly SignupRole[] = [
  {
    value: "customer",
    title: "صاحب مشروع أو عقار",
    forWhom: "سجّل بهذا الحساب إذا كنت تريد تنفيذ مشروع (بناء، ترميم، تشطيب…) وتبحث عن مقاول، أو تريد عرض عقارك أو الإعلان عن نشاطك.",
    short: "تطلب مشروعك وتستقبل عروض أسعار المقاولين",
    abilities: [
      "اطلب مشروعك واستقبل عروض أسعار من المقاولين",
      "تواصل مع المقاولين بالمحادثة واطلب مساعدتهم",
      "اعرض عقارك للبيع أو الإيجار",
      "انشر إعلانًا عن نشاطك أو خدماتك",
      "اعرض منتجاتك ومعداتك في السوق",
      "احفظ أفكار التصميم من أعمال المقاولين",
      "قيّم المقاول بعد انتهاء العمل",
    ],
    notFor: [
      "لا يقدّم عروض أسعار على المشاريع، فهذا لحساب المقاول",
      "لا يملك ملفًا تجاريًا بالأعمال السابقة ولا توثيق المقاول",
    ],
  },
  {
    value: "contractor",
    title: "مقاول",
    forWhom: "سجّل بهذا الحساب إذا كنت مقاولًا أو مؤسسة مقاولات أو حرفيًا، وتريد الحصول على مشاريع وتقديم عروض أسعارك عليها.",
    short: "تتقدّم على المشاريع بعروض أسعارك وتعرض أعمالك",
    abilities: [
      "ملف تجاري يعرض أعمالك السابقة وتقييمات عملائك",
      "تصفّح المشاريع المطلوبة وقدّم عروض أسعارك",
      "تواصل مع العملاء بالمحادثة",
      "اعرض عقاراتك للبيع أو الإيجار",
      "انشر إعلانًا عن شركتك أو خدماتك",
      "اعرض منتجاتك ومعداتك في السوق",
      "تظهر صور أعمالك في «أفكار من أعمال المقاولين»",
      "وثّق حسابك ليثق بك العملاء أكثر",
    ],
    notFor: ["لا ينشر طلب مشروع لاستقبال العروض، فهذا لحساب صاحب المشروع"],
  },
];

/** The sign-up wall's words around the cards (the app's `_WhichAccount`, `_Comparison` and `_RoleCard`). */
export const SIGNUP_WALL_COPY = {
  pick: "اختر نوع حسابك",
  which: "أيّ حساب يناسبك؟",
  can: "يستطيع:",
  cannot: "لا يستطيع:",
  comparison: "الفرق بين الحسابين",
  feature: "الميزة",
  yes: "نعم",
  no: "لا",
} as const;

/** The choice where «إنشاء حساب» offers it (the app's account sheet, `welcome_screen.dart`). */
export const ACCOUNT_SHEET_LINE = "اختر الحساب المناسب لك";

/** Each sign-up form's subtitle (`customer_login_page.dart`, `constructor_login_page.dart`). */
export const SIGNUP_SUBTITLES: Readonly<Record<AccountRole, string>> = {
  customer: "حساب صاحب مشروع أو عقار — انشر مشروعك واختر المقاول المناسب",
  contractor: "حساب مقاول — اعرض خدماتك وتقدّم على المشاريع",
};

/** The account's name on its own profile (the app's `ProfileHeaderCard._roleLabel`). */
export function roleLabel(wasCustomer: boolean): string {
  return wasCustomer ? SIGNUP_ROLES[0].title : SIGNUP_ROLES[1].title;
}
