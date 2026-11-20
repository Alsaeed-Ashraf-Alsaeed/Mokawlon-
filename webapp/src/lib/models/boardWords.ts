// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Every word the two boards, their drawers, the property map and the place picker say — copied from the Dart, never
 * retyped, and held to it by `boardWords.test.ts`, which reads each Dart file and finds each string there. A word the
 * app changes turns that test red until the site says the new one.
 */

/** mobile-app/lib/ui/pages/properties_page.dart */
export const PROPERTY_BOARD = {
  addProperty: "أضف عقارك",
  listView: "قائمة",
  mapView: "خريطة",
  search: "ابحث بالعنوان أو الحي أو النوع…",
  failedMore: "تعذر تحميل المزيد من العقارات",
  end: "لا توجد عقارات أخرى",
  failed: "تعذر تحميل العقارات، تحقق من الاتصال وحاول مرة أخرى",
  emptyTab: "لا توجد عقارات في هذا القسم بعد — كن أول من يضيف",
  noMatch: "لا توجد نتائج مطابقة — جرّب تعديل الفلاتر",
  clearFiltersAndSearch: "مسح الفلاتر والبحث",
} as const;

/** mobile-app/lib/ui/widgets/properties/board_filter_bar.dart */
export const FILTER_BAR = {
  filters: "الفلاتر",
  /** `'الفلاتر، $active مفعّلة'` — the button's spoken name once something is applied. */
  filtersOn: (n: number) => `الفلاتر، ${n} مفعّلة`,
  clearAll: "مسح الكل",
} as const;

/** mobile-app/lib/ui/widgets/properties/board_filters_sheet.dart (the property board's drawer). */
export const BOARD_DRAWER = {
  close: "إغلاق",
  title: "الفلاتر والترتيب",
  clearAll: "مسح الكل",
  filtering: "الفلترة",
  offer: "نوع العرض",
  place: "الموقع",
  everyPlace: "كل المناطق",
  type: "نوع العقار",
  since: "تاريخ النشر",
  ordering: "الترتيب",
  byTime: "حسب الوقت",
  byPrice: "حسب السعر",
  unpricedLast: "الإعلانات التي بلا سعر تظهر في آخر القائمة",
  priceRange: "نطاق السعر",
  riyal: "ريال",
  sqm: "م²",
  from: "من",
  to: "إلى",
  /** `'الحد الأدنى $what أكبر من الحد الأعلى'`, `what` «للسعر» or «للمساحة». */
  spanError: (what: "للسعر" | "للمساحة") => `الحد الأدنى ${what} أكبر من الحد الأعلى`,
  showResults: "عرض النتائج",
  more: "المزيد من الفلاتر",
  area: "المساحة",
  rooms: "عدد الغرف",
  baths: "دورات المياه",
  all: "الكل",
  /** `'أنواع ${group.label}'` */
  typesOf: (group: string) => `أنواع ${group}`,
  /** `'مواصفات ${type.label}'`: the ONE type's own filters, under the type picked (9008b09c4). */
  specsOf: (type: string) => `مواصفات ${type}`,
  features: "المزايا",
  /** A floor «at most» 0: the ground floor. */
  ground: "الأرضي",
  /** `'حتى $n'`: a number «at most». */
  upTo: (n: number) => `حتى ${n}`,
  /** `'${f.field.label} (${f.field.unit})'`: a question's words and its unit. */
  withUnit: (label: string, unit: string) => `${label} (${unit})`,
} as const;

/** mobile-app/lib/ui/widgets/marketplace/market_filters_sheet.dart (the goods board's drawer). */
export const MARKET_DRAWER = {
  category: "الصنف",
  condition: "الحالة",
  unpricedLast: "العروض التي بلا سعر تظهر في آخر القائمة",
  familyHint: "اختر فئة لتضييق النتائج",
  /** `'فئات ${family.label}'` */
  groupsOf: (family: string) => `فئات ${family}`,
  priceError: "الحد الأدنى للسعر أكبر من الحد الأعلى",
  qty: "الكمية المتوفرة على الأقل",
  qtyHint: "مثال: 50",
  brand: "الماركة",
  brandHint: "مثال: كاتربيلر",
  clearBrand: "مسح الماركة",
  brandNote: "يكفي أول حروف الاسم، مثلًا: كاتر",
  deliveryOnly: "التوصيل متوفر فقط",
} as const;

/** mobile-app/lib/ui/pages/marketplace_page.dart */
export const MARKET_BOARD = {
  title: "سوق المواد والمعدات",
  addListing: "أضف عرضك",
  search: "ابحث بالاسم أو الماركة أو الصنف…",
  failedMore: "تعذر تحميل المزيد من العروض",
  end: "لا توجد عروض أخرى",
  failed: "تعذر تحميل العروض، تحقق من الاتصال وحاول مرة أخرى",
  emptyTab: "لا توجد عروض في هذا القسم بعد — كن أول من يضيف",
  noMatch: "لا توجد نتائج مطابقة — جرّب تعديل الفلاتر",
  clearFiltersAndSearch: "مسح الفلاتر والبحث",
} as const;

/** mobile-app/lib/ui/pages/properties_map_page.dart */
export const MAP_WORDS = {
  list: "القائمة",
  listTip: "عرض القائمة",
  search: "ابحث في المعروض على الخريطة…",
  fitAll: "إظهار كل الإعلانات",
  to3d: "3D",
  to2d: "2D",
  tip3d: "العرض ثلاثي الأبعاد",
  tipFlat: "العرض المسطح",
  inView: "عقارات في نطاق الخريطة",
  /** `'من ${shown.length} إعلاناً'` and, when the cap was reached, `'من أول ${shown.length} إعلاناً'`. */
  ofAll: (n: number, truncated: boolean) => (truncated ? `من أول ${n} إعلاناً` : `من ${n} إعلاناً`),
  noMatch: "لا توجد نتائج مطابقة — جرّب تعديل الفلاتر",
  nonePublished: "لا توجد إعلانات منشورة بعد",
  noneHere: "لا توجد إعلانات في هذا النطاق — حرّك الخريطة",
  clearFilters: "مسح الفلاتر",
  failed: "تعذر تحميل الإعلانات",
  retry: "إعادة المحاولة",
  onePin: "إعلان في هذا الموقع",
  /** `'${items.length} إعلانات في هذه المنطقة'` */
  cluster: (n: number) => `${n} إعلانات في هذه المنطقة`,
  zoomIn: "تكبير",
  noDevice: "جهازك لا يدعم عرض الخريطة، ويمكنك تصفح الإعلانات من القائمة",
  noMaps: "الخريطة غير متاحة في هذه النسخة",
} as const;

/** mobile-app/lib/ui/widgets/place_picker.dart */
export const PLACE_WORDS = {
  pickRegion: "اختر المنطقة",
  pickCity: "اختر المدينة",
  pickDistrict: "اختر الحي",
  findRegion: "ابحث عن منطقة",
  findCity: "ابحث عن مدينة",
  findDistrict: "ابحث عن حي",
  everyRegion: "كل المناطق",
  /** `'كل مدن $_region'` */
  everyCity: (region: string) => `كل مدن ${region}`,
  /** `'كل أحياء $_city'` */
  everyDistrict: (city: string) => `كل أحياء ${city}`,
  /** `'$value (المدينة)'` — the region's seat, named as a city. */
  seat: (value: string) => `${value} (المدينة)`,
  back: "رجوع",
  none: "لا توجد نتائج",
} as const;
