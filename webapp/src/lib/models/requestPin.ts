// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The project form's map, in the app's words (request_form_page.dart's location step, and location_picker.dart, which
 * it draws with the place field and the link field hidden): a pin, optional. No pasted link (the owner, 10 Nov 2026:
 * "google map link remove it"; the app's 00a0fd7f). The picker's own words (its labels, its placeholder, the line under the map
 * and the pin row) are the app's one set, `locationPickerWords.ts`: the project form draws the same picker the property form does.
 */
export const REQUEST_PIN_COPY = {
  label: "موقع المشروع على الخريطة",
  hint: "اختياري — المسافة نصف التسعير",
  /** What the pin marks, said in the map's full-screen title and its hint: «المشروع», where the property form's is
   *  «العقار» (the app's `PropertyLocationPicker(subject: 'المشروع')`, pathwalk F06). */
  subject: "المشروع",
} as const;
