// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The place field above the picker on the property form: the app's `PlaceField` (place_picker.dart) handed these by
 * `PropertyLocationPicker` (location_picker.dart), which draws it when the form asks the place itself (`showPlaceField`).
 * The label stands over the field; the hint stands IN the field while no place is picked, and gives way to the place once one
 * is. The site's field is the three selects of `PlaceCascade`, whose own rung labels stay; these two lines are the app's.
 * (The project form hides the field and asks its own city step.)
 */
export const PLACE_FIELD_WORDS = {
  label: "الموقع",
  hint: "اختر المنطقة ثم المدينة ثم الحي",
} as const;

/**
 * The words of the location picker, the app's (mobile-app/lib/ui/widgets/properties/location_picker.dart's
 * `PropertyLocationPicker`), byte for byte. The app has ONE set, which the property form and the project form both draw (the
 * project form hides the place field and passes its own subject, «المشروع»), so the site's picker has one set too and no word
 * of its own. The Opus review of the maps batch (L3, 23 Nov 2026) found five lines the site had made up.
 *
 * The map's label says it is required with a star in the same string (`pinRequired ? 'الموقع على الخريطة *' : …`), and the line
 * under it is the requirement while the pin is missing, else the way to place one. The line the pin row says stands with its
 * «إزالة» once a pin is placed.
 */
export const LOCATION_PICKER_WORDS = {
  /** The search box's label, and the line under it (the app writes it in two literals). */
  searchLabel: "البحث عن الموقع",
  searchHint: "اكتب العنوان واختر من الاقتراحات لتحديد الموقع على الخريطة",
  searchPlaceholder: "مثال: حي النرجس، الرياض",
  /** The map's label: with the star where the form requires the pin. */
  mapLabel: "الموقع على الخريطة",
  mapLabelRequired: "الموقع على الخريطة *",
  /** Under it: while a required pin is missing; otherwise (with or without a pin) how to place one. */
  mapRequired: "مطلوب — بدون تحديد الموقع لن يظهر إعلانك للباحثين على الخريطة",
  mapEmpty: "اضغط لوضع الدبوس، أو اختر من نتائج البحث أعلاه",
  /** The pin row: the pin is placed, and the way to take it off. */
  placed: "تم تحديد الموقع على الخريطة",
  remove: "إزالة",
} as const;
