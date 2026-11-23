// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { arabicCount } from "@/lib/arabicCount";

/** The question before an edit of a project offers have reached, in the app's words (request_form_page.dart). */
export const OFFERS_BEFORE_EDIT_TITLE = "لديك عروض على هذا الطلب";

/**
 * Its body, the count in its Arabic form: «وصلك عرض», «وصلك عرضان», «وصلك 5 عروض», «وصلك 25 عرضًا» — the app's
 * offersBeforeEditLine (phone's walk of batch B1, 9 Nov: it said «وصلك 25 عروض», and «وصلك 1 عرض» for one). Since 0511 it says what
 * the save is: a NEW project for the moderators, the old one deleted, its offers ended and their owners told, who may offer again on
 * the new project once it is published.
 */
export const offersBeforeEditLine = (offers: number): string =>
  `وصلك ${arabicCount(offers, { one: "عرض", two: "عرضان", few: "عروض", many: "عرضًا" })} على هذا الطلب. ` +
  "إعادة الإرسال تُنشئ مشروعًا جديدًا للمراجعة وتحذف هذا المشروع، فتنتهي العروض عليه ويُبلَّغ أصحابها، " +
  "ولهم أن يقدّموا عروضهم على المشروع الجديد بعد نشره. هل تريد المتابعة؟";
