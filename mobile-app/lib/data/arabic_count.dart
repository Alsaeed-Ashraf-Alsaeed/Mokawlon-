// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// A count with its noun, in the agreement Arabic gives a number: one and two
/// are phrases of their own («مشروع واحد», «مشروعان»), three to ten take the
/// plural («5 مشاريع»), eleven to ninety-nine the accusative singular
/// («14 مشروعًا»), and a hundred and up whose last two digits are 0, 1 or 2
/// the singular again («100 مشروع»). «3 مشروع» was drawn where every count took
/// the singular (rev22, API-ONLY NIT).
///
/// [one] and [two] are whole phrases, drawn without the digit; [few], [many]
/// and [single] follow it.
String arabicCount(
  int n, {
  required String one,
  required String two,
  required String few,
  required String many,
  required String single,
}) {
  if (n == 1) return one;
  if (n == 2) return two;
  final int r = n % 100;
  if (r >= 3 && r <= 10) return '$n $few';
  if (r >= 11 && r <= 99) return '$n $many';
  return '$n $single';
}

/// «حسابي»'s count of the contractor's past projects.
String projectsCount(int n) =>
    arabicCount(n, one: 'مشروع واحد', two: 'مشروعان', few: 'مشاريع', many: 'مشروعًا', single: 'مشروع');

/// «حسابي»'s count of the projects a contractor saved.
String savedProjectsCount(int n) => arabicCount(n,
    one: 'مشروع واحد محفوظ',
    two: 'مشروعان محفوظان',
    few: 'مشاريع محفوظة',
    many: 'مشروعًا محفوظًا',
    single: 'مشروع محفوظ');

/// The count of what narrows or orders a board, as the drawers' header and the «الفلاتر» buttons say it aloud (owner, 27
/// Nov 2026, item 52): «فلتر واحد مفعّل», «فلتران مفعّلان», «3 فلاتر مفعّلة», «11 فلترًا مفعّلًا». The sentence is the
/// owner's (pathwalk round 5, COPY-FINAL), tanween written fathatan then alif.
String activeFiltersCount(int n) =>
    arabicCount(n, one: 'فلتر واحد مفعّل', two: 'فلتران مفعّلان', few: 'فلاتر مفعّلة', many: 'فلترًا مفعّلًا', single: 'فلتر مفعّل');

/// The map sheet's «من …» beside its title: how many adverts the map holds (pathwalk item 51, found while planning: «من 3 إعلانًا» was
/// drawn for every count). One and two by their own words, three to ten the plural, eleven up the accusative with the owner's tanween
/// («ًا»: «من 14 إعلانًا»), a hundred and up with the zero endings the singular. [truncated]: the store's cap was reached and the map holds
/// the first [n] only, so it says «من أول …».
String mapSheetFromCount(int n, {bool truncated = false}) {
  final String counted = arabicCount(n, one: 'إعلان واحد', two: 'إعلانين', few: 'إعلانات', many: 'إعلانًا', single: 'إعلان');
  return truncated ? 'من أول $counted' : 'من $counted';
}

/// The title of the map's cluster sheet (pathwalk item 51, COPY-FINAL «51, added after the C1b build»): «${n} إعلانات في هذه المنطقة» was drawn
/// for every count. A cluster holds at least two, so two is the dual as a subject («إعلانان في هذه المنطقة»), three to ten the plural, eleven
/// up the accusative with the owner's tanween («14 إعلانًا في هذه المنطقة»), a hundred and up with a zero ending the singular. One advert
/// standing alone at a site is the sheet's other title.
String clusterSheetTitle(int n) {
  if (n == 1) return 'إعلان في هذا الموقع';
  final String counted = arabicCount(n, one: 'إعلان واحد', two: 'إعلانان', few: 'إعلانات', many: 'إعلانًا', single: 'إعلان');
  return '$counted في هذه المنطقة';
}

// F-sweep F29: the counts that printed a digit before a fixed plural («1 دورات مياه», «2 صورة», «1 نتيجة»).

/// A property card's rooms: «غرفة واحدة», «غرفتان», «5 غرف», «11 غرفة».
String roomsCount(int n) => arabicCount(n, one: 'غرفة واحدة', two: 'غرفتان', few: 'غرف', many: 'غرفة', single: 'غرفة');

/// A property card's bedrooms: «غرفة نوم واحدة», «غرفتا نوم», «5 غرف نوم», «11 غرفة نوم».
String bedroomsCount(int n) =>
    arabicCount(n, one: 'غرفة نوم واحدة', two: 'غرفتا نوم', few: 'غرف نوم', many: 'غرفة نوم', single: 'غرفة نوم');

/// A property card's bathrooms: «دورة مياه واحدة», «دورتا مياه», «5 دورات مياه», «11 دورة مياه».
String bathroomsCount(int n) =>
    arabicCount(n, one: 'دورة مياه واحدة', two: 'دورتا مياه', few: 'دورات مياه', many: 'دورة مياه', single: 'دورة مياه');

/// A property card's floors: «دور واحد», «دوران», «5 أدوار», «11 دورًا».
String floorsCount(int n) => arabicCount(n, one: 'دور واحد', two: 'دوران', few: 'أدوار', many: 'دورًا', single: 'دور');

/// The services search's result count: «نتيجة واحدة», «نتيجتان», «5 نتائج», «11 نتيجة».
String resultsCount(int n) => arabicCount(n, one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة', single: 'نتيجة');

/// An ideabook's photographs: «صورة واحدة», «صورتان», «5 صور», «11 صورة».
String photosCount(int n, {bool oblique = false}) =>
    arabicCount(n, one: 'صورة واحدة', two: oblique ? 'صورتين' : 'صورتان', few: 'صور', many: 'صورة', single: 'صورة');

/// The photographs a deleted ideabook takes with it: «صورة واحدة محفوظة», «صورتان محفوظتان», «5 صور محفوظة».
String savedPhotosCount(int n) => arabicCount(n,
    one: 'صورة واحدة محفوظة', two: 'صورتان محفوظتان', few: 'صور محفوظة', many: 'صورة محفوظة', single: 'صورة محفوظة');

/// «حسابي»'s count of ideabooks: «دفتر واحد», «دفتران», «5 دفاتر», «11 دفترًا».
String ideabooksCount(int n) => arabicCount(n, one: 'دفتر واحد', two: 'دفتران', few: 'دفاتر', many: 'دفترًا', single: 'دفتر');

/// The blocked-accounts page's note under the list: the count, and the verb agreeing with it.
String blockedAccountsNote(int n) {
  if (n == 1) return 'حساب واحد محظور — لا يظهر لك ما ينشره.';
  if (n == 2) return 'حسابان محظوران — لا يظهر لك ما ينشرانه.';
  final String counted =
      arabicCount(n, one: '', two: '', few: 'حسابات محظورة', many: 'حسابًا محظورًا', single: 'حساب محظور');
  return '$counted — لا يظهر لك ما ينشرونه.';
}

/// The seconds a cooldown has LEFT, after «بعد» or «الانتظار»: «ثانية واحدة», «ثانيتين», «5 ثوانٍ», «11 ثانية».
/// Moved here from `api_messages.dart` (c8, 58c audit) so the code page and the resend refusal say it the same way.
String secondsLeftCount(int n) {
  if (n <= 1) return 'ثانية واحدة';
  if (n == 2) return 'ثانيتين';
  if (n <= 10) return '$n ثوانٍ';
  return '$n ثانية';
}

/// The delete dialog's sentence for a book of [count] photographs: «سيُحذف الدفتر وصورتان محفوظتان فيه. لا يمكن التراجع.», and a
/// book with none says only «سيُحذف الدفتر. لا يمكن التراجع.», not «و0 صورة محفوظة فيه».
String ideabookDeleteWarning(int count) =>
    count <= 0 ? 'سيُحذف الدفتر. لا يمكن التراجع.' : 'سيُحذف الدفتر و${savedPhotosCount(count)} فيه. لا يمكن التراجع.';
