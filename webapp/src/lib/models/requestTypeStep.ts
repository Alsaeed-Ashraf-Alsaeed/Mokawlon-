// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The project form's first step, as the app's (request_form_page.dart, 572830dd): «ابحث عن الخدمة», the family tiles
 * with what is inside each, then the family's services as cards — a name and, under it, what it covers — and the
 * contract's scope. Every word is the app's, copied from the Dart and held to it by requestTypeStep.test.ts.
 */
import {
  PROJECT_FAMILY_LABEL,
  typesInFamily,
  type ProjectFamily,
  type ProjectTypeSpec,
} from "@/lib/generated/projectSchema";

export const TYPE_STEP = {
  /** `_label('ما نوع المشروع؟', …)`. */
  question: "ما نوع المشروع؟",
  questionHint: "ابحث باسم الخدمة، أو اختر المجال ثم الخدمة — الأسئلة بعدها تخص اختيارك وحده",
  /** `_typeSearchField()`'s hintText. */
  search: "ابحث عن الخدمة — مثال: سباك، مكيف، دهان",
  /** `type-search-empty`. */
  searchEmpty: "لا توجد خدمة بهذا الاسم — جرّب كلمة أخرى، أو اختر «أخرى» من أي مجال",
  /** `_label('الخدمة المطلوبة', …)`, drawn while nothing is searched. */
  service: "الخدمة المطلوبة",
  serviceHint: "اختر أقرب خدمة لعملك؛ تحت كل خدمة ما تشمله",
  /** `_label('نطاق التعاقد', …)`. */
  scope: "نطاق التعاقد",
  scopeHint: "ما الذي تريد من المقاول أن يشمله السعر؟ هذا ما يجعل عرضين قابلين للمقارنة",
  /** Step 3's `_label('ظروف موقع العمل', …)` over the site block's questions. It was «الوصول للموقع», which is also the
   *  first question under it (`accessRoad`), so the step said it twice (pathwalk F06, 23 Nov 2026). */
  access: "ظروف موقع العمل",
  accessHint: "ما تراه صور المخططات لا يُظهر ممراً ضيقاً ولا دوراً بلا مصعد",
} as const;

/** The services drawn under the family tiles (`_typesShown`): the family's offered ones, and the project's own when the
 *  form no longer offers it — an edit of a project filed under a retired type keeps its type. */
export function typesShown(family: ProjectFamily, typeKey: string): ProjectTypeSpec[] {
  return typesInFamily(family).filter((t) => t.offered || t.key === typeKey);
}

/** The line under a service's name (`_typeCard`): what it covers; a search result names its family first, since a
 *  search runs over every family at once. */
export const typeCardHint = (t: ProjectTypeSpec, withFamily: boolean): string =>
  (withFamily ? `${PROJECT_FAMILY_LABEL[t.family]} · ${t.hint}` : t.hint);
