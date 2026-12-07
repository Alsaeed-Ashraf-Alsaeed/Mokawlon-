// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../data.dart' show AllCities;

/// The third rung of the place vocabulary: the *districts* (أحياء) inside a
/// city, and where every place sits on a map.
///
/// ## Why this file exists
///
/// `AllCities` answers "which region" and "which city". Nothing answered
/// "which حي", so the publish form asked for the district as **free text** and
/// the board could not filter on it at all. Free text is the same defect the
/// city field was fixed for, one level down: «النرجس»، «حي النرجس»، «النرجس
/// الشمالي» and a trailing space are four districts to an equality filter and
/// one district to the person who typed them. A property board whose finest
/// filter is a city of seven million people is a board with no location filter.
///
/// So the district joins the vocabulary, and is **picked, never typed** — the
/// same rule, for the same reason, as [AllCities.cities].
///
/// ## Append-only, exactly like the cities
///
/// Listings store these strings verbatim and `placeTags` indexes them, so
/// removing or respelling an entry orphans every listing carrying it. Add;
/// never edit, never reorder for tidiness.
///
/// ## Coverage is deliberately partial
///
/// Only cities with a settled, publicly-used district vocabulary are here —
/// which is where the listings are. A city with no entry is not broken: the
/// cascade simply stops at the city, which is exactly what it did for every
/// city before this file existed. That is why [of] returns an empty list
/// rather than throwing, and why the picker treats "no districts" as a
/// finished answer rather than a missing one.
class Districts {
  Districts._();

  /// Districts by city, in the order the picker offers them.
  ///
  /// Keys are [AllCities.cities] entries **verbatim**, including the two
  /// historical tatweel spellings — a key that is not a real city is
  /// unreachable, and `place_vocabulary_test.dart` fails on one.
  static const Map<String, List<String>> byCity = <String, List<String>>{
    'الرياض': <String>[
      'العليا',
      'السليمانية',
      'الملز',
      'المربع',
      'الوزارات',
      'الملقا',
      'حطين',
      'الياسمين',
      'النرجس',
      'العارض',
      'القيروان',
      'الصحافة',
      'الغدير',
      'النفل',
      'الربيع',
      'المروج',
      'الورود',
      'النخيل',
      'الرحمانية',
      'المعذر',
      'أم الحمام',
      'الخزامى',
      'السفارات',
      'المرسلات',
      'صلاح الدين',
      'الملك فهد',
      'الملك عبدالله',
      'الرائد',
      'الرابية',
      'غرناطة',
      'الأندلس',
      'قرطبة',
      'الروضة',
      'النسيم',
      'الريان',
      'اليرموك',
      'الخليج',
      'المونسية',
      'إشبيلية',
      'الحمراء',
      'الجنادرية',
      'المنار',
      'الفيحاء',
      'السلام',
      'الدار البيضاء',
      'العزيزية',
      'المصانع',
      'السلي',
      'الشفا',
      'بدر',
      'المروة',
      'ظهرة البديعة',
      'الحزم',
      'السويدي',
      'شبرا',
      'ديراب',
      'طويق',
      'نمار',
      'عرقة',
      'الديرة',
      'منفوحة',
      'الفوطة',
      'العود',
      'الملك فيصل',
      'الازدهار',
      'الوادي',
      'الرمال',
      'المهدية',
      'العريجاء',
      'الشرفية',
      'المغرزات',
      'التعاون',
      'الواحة',
      'النزهة',
      'الفلاح',
      'العقيق',
      'المحمدية',
      'الشهداء',
      'النظيم',
      'الروابي',
      'السعادة',
      'المنصورة',
      'الدفاع',
      'الفيصلية',
      'الناصرية',
      'الوشام',
      'أم سليم',
      'الزهرة',
      'عكاظ',
      'المصيف',
      'المؤتمرات',
      'النور',
      'الجزيرة',
      'الرفيعة',
      'أحد',
      'الدريهمية',
      'عتيقة',
      'الجرادية',
      'الشميسي',
      'المرقب',
      'الفاخرية',
      'ظهرة لبن',
      'لبن',
      'الحائر',
      'المشاعل',
      'الخالدية',
      'الزهراء',
      'القادسية',
      'الندى',
      'الصناعية',
      'الملك سلمان',
      'الملك عبدالعزيز',
    ],
    'جدة': <String>[
      'الشاطئ',
      'الحمراء',
      'الروضة',
      'السلامة',
      'النعيم',
      'المرجان',
      'الزهراء',
      'الرحاب',
      'النهضة',
      'الصفا',
      'المروة',
      'البوادي',
      'الفيصلية',
      'الأندلس',
      'السامر',
      'الأجواد',
      'الواحة',
      'بريمان',
      'الحمدانية',
      'أبحر الشمالية',
      'أبحر الجنوبية',
      'الشرفية',
      'البلد',
      'الكندرة',
      'الثغر',
      'مشرفة',
      'الربوة',
      'الخالدية',
      'بني مالك',
      'الجامعة',
      'النزهة',
      'الفيحاء',
      'الرويس',
      'الهنداوية',
      'غليل',
      'العزيزية',
      'الورود',
      'الفردوس',
      'النسيم',
      'الرحمة',
      'المنتزهات',
      'الحرازات',
      'الوزيرية',
      'السليمانية',
      'مدائن الفهد',
      'قويزة',
      'الأمير عبدالمجيد',
      'الصواري',
      'اللؤلؤ',
      'الياقوت',
      'المحمدية',
      'الشراع',
      'الزمرد',
      'الفلاح',
      'التعاون',
      'السرورية',
      'المنار',
      'الأجاويد',
      'الصحيفة',
      'العمارية',
      'المليساء',
      'الوادي',
      'ذهبان',
      'النخيل',
      'الخمرة',
      'البغدادية',
      'الجوهرة',
      'النموذجية',
      'الأصالة',
      'الثعالبة',
      'بترومين',
      'الكوثر',
      'الأمير فواز',
      'مريخ',
      'الفضيلة',
      'النور',
      'الزهرة',
      'السنابل',
      'الرغامة',
      'أم السلم',
      'الفروسية',
      'الرابية',
      'طيبة',
      'السلام',
      'الوفاء',
      'النزلة اليمانية',
      'العدل',
      'الجمعة',
      'الصالحية',
      'الصفاء',
    ],
    'مكـة المكرمة': <String>[
      'العزيزية',
      'الشوقية',
      'النسيم',
      'العوالي',
      'الهجرة',
      'الزاهر',
      'الرصيفة',
      'بطحاء قريش',
      'المسفلة',
      'الششة',
      'الخالدية',
      'النزهة',
      'الكعكية',
      'ولي العهد',
      'الراشدية',
      'الحمراء وأم الجود',
      'جرول',
      'الزهراء',
      'المعابدة',
      'ريع ذاخر',
      'العدل',
      'التنعيم',
      'الشرائع',
      'النوارية',
      'المنصور',
      'الهنداوية',
      'أجياد',
      'العتيبية',
      'الطندباوي',
      'الخنساء',
      'المشاعر',
      'العمرة',
      'الحجون',
      'الجميزة',
      'النكاسة',
      'المعيصم',
      'السلامة',
      'الروضة',
      'الخضراء',
      'الفيصلية',
      'الرشيدية',
      'القرارة',
      'الهجلة',
      'شعب عامر',
      'شعب علي',
      'الزايدي',
      'الكدوة',
    ],
    'المدينة المنورة': <String>[
      'قباء',
      'العوالي',
      'الدفاع',
      'الخالدية',
      'الحرة الشرقية',
      'الحرة الغربية',
      'شوران',
      'العزيزية',
      'بني حارثة',
      'بني ظفر',
      'الجرف',
      'السلام',
      'الرانوناء',
      'النخيل',
      'سلطانة',
      'العنابس',
      'المبعوث',
      'قربان',
      'الدويخلة',
      'الأزهري',
      'الجامعة',
      'المطار',
      'أبو كبير',
      'الخالدية الشمالية',
      'الملك فهد',
      'الراية',
      'المناخة',
      'القبلتين',
      'سيد الشهداء',
      'العريض',
      'المغيسلة',
      'الجابرة',
      'بني خدرة',
      'النقا',
      'ورقان',
      'مذينب',
      'الشريبات',
      'الصفية',
      'الفيصلية',
      'الحمراء',
      'الروضة',
      'الإسكان',
      'الدار',
      'السيح',
    ],
    'الدمام': <String>[
      'الفيصلية',
      'الشاطئ',
      'الجلوية',
      'الروضة',
      'المزروعية',
      'الأثير',
      'النخيل',
      'البادية',
      'النور',
      'الفرسان',
      'الأنداء',
      'الواحة',
      'غرناطة',
      'قرطبة',
      'إشبيلية',
      'طيبة',
      'المنار',
      'بدر',
      'الجامعيين',
      'الضباب',
      'الريان',
      'الاتصالات',
      'ابن خلدون',
      'الأمانة',
      'المريكبات',
      'العدامة',
      'الطبيشي',
      'النزهة',
      'الحمراء',
      'المحمدية',
      'الشعلة',
      'الخليج',
      'الصفا',
      'أحد',
      'الزهور',
      'السلام',
      'الناصرية',
      'الدواسر',
      'الجوهرة',
      'الخالدية',
      'الفاخرية',
      'القادسية',
      'الحسام',
      'السوق',
      'الشفا',
      'البساتين',
    ],
    'الخبر': <String>[
      'العقربية',
      'الثقبة',
      'الراكة',
      'الحزام الذهبي',
      'الخبر الشمالية',
      'الخبر الجنوبية',
      'اليرموك',
      'الجسر',
      'الكورنيش',
      'الهدا',
      'البندرية',
      'العليا',
      'الروابي',
      'اللؤلؤ',
      'التحلية',
      'الأندلس',
      'الحمراء',
      'الخزامى',
      'الجوهرة',
      'الصواري',
      'الشراع',
      'الخالدية',
      'الرجاء',
      'العزيزية',
      'الحزام الأخضر',
      'المرجان',
      'الكوثر',
      'إشبيلية',
      'قرطبة',
      'السفن',
      'الأمواج',
      'الملك فهد',
      'التعاون',
      'الصفا',
    ],
    'الظهران': <String>[
      'الدوحة الشمالية',
      'الدوحة الجنوبية',
      'القصور',
      'تلال',
      'الجامعة',
      'هجر',
      'الدانة',
      'المنار',
      'الغروب',
    ],
    'الهفوف': <String>[
      'النايفية',
      'الصالحية',
      'الخدود',
      'الرقيقة',
      'محاسن',
      'المزروع',
      'السلمانية',
      'البستان',
      'السنيدية',
      'الفيصلية',
      'المنصورة',
      'الورود',
      'الراشدية',
      'الحزام الذهبي',
      'الشروفية',
      'النزهة',
    ],
    'المبرز': <String>[
      'الحزم',
      'المزروعية',
      'الشعبة',
      'الروضة',
      'الخرس',
      'النزهة',
      'العزيزية',
      'الصيهد',
    ],
    'الجبيل': <String>[
      'الفناتير',
      'الدفي',
      'الحويلات',
      'الجلمودة',
      'الدانة الشمالية',
      'الدانة الجنوبية',
      'اللؤلؤ',
      'الفردوس',
      'الرياض',
      'الحمراء',
      'الطرفية',
      'الصناعية',
    ],
    'القطيف': <String>[
      'الشويكة',
      'الكويكب',
      'المدارس',
      'الناصرة',
      'الجارودية',
      'أم الحمام',
      'الملاحة',
      'العوامية',
    ],
    'الطائف': <String>[
      'الفيصلية',
      'شهار',
      'السلامة',
      'الحوية',
      'الشفا',
      'القمرية',
      'الوسام',
      'الخالدية',
      'معشي',
      'السداد',
      'النسيم',
      'الردف',
      'قروى',
      'العزيزية',
      'الرياض',
      'أم السباع',
      'السلمانية',
      'نخب',
      'الجال',
      'المثناة',
      'الوشحاء',
      'الشرقية',
      'الريان',
      'العقيق',
    ],
    'بريدة': <String>[
      'الصفراء',
      'الشماس',
      'الروضة',
      'النقب',
      'الإسكان',
      'الرحمانية',
      'الخليج',
      'الفايزية',
      'النخيل',
      'الريان',
      'سلطانة',
      'الوسيطاء',
      'الصالحية',
      'الرابية',
      'الزهراء',
      'الحمر',
      'الجامعيين',
      'الأخضر',
      'المنتزه',
      'قرطبة',
    ],
    'عنيزة': <String>[
      'المروج',
      'الصالحية',
      'الملك فهد',
      'الروضة',
      'النزهة',
      'الفيصلية',
      'الجامعيين',
      'الخزامى',
      'الياسمين',
      'المصيف',
    ],
    'تبوك': <String>[
      'المروج',
      'السلام',
      'العزيزية',
      'الورود',
      'الفيصلية',
      'الروضة',
      'الريان',
      'المصيف',
      'النخيل',
      'الخالدية',
      'سلطانة',
      'الأخضر',
      'الصفا',
      'المهندسين',
      'الورود الشمالية',
    ],
    'أبها': <String>[
      'المنسك',
      'النصب',
      'الخالدية',
      'السد',
      'الموظفين',
      'شمسان',
      'المروج',
      'الربوة',
      'الوردتين',
      'المنهل',
      'السودة',
      'الخشع',
      'الاندلس',
      'النميص',
    ],
    'خميس مشيط': <String>[
      'الموسى',
      'الراقي',
      'النسيم',
      'الضباب',
      'شكر',
      'المنسك',
      'الواحة',
      'الربوة',
      'الفيصلية',
      'الخالدية',
      'الأندلس',
      'المروج',
    ],
    'حائل': <String>[
      'النقرة',
      'المنتزه الشرقي',
      'المنتزه الغربي',
      'الخزامى',
      'الزبارة',
      'المطار',
      'صبحان',
      'الوسيطاء',
      'برزان',
      'العزيزية',
      'اللقيطة',
      'الخالدية',
    ],
    'نجران': <String>[
      'الفيصلية',
      'الفهد',
      'الغويلا',
      'الحصينية',
      'أبا السعود',
      'الضباط',
      'المخيم',
      'الجربة',
      'نهوقة',
    ],
    'جازان': <String>[
      'الروضة',
      'المطار',
      'الصفا',
      'الشاطئ',
      'الرويس',
      'المحمدية',
      'السويس',
      'الخالدية',
      'مطلع',
    ],
    'عرعر': <String>[
      'المساعدية',
      'الخالدية',
      'المنصورية',
      'البلدية',
      'الفيصلية',
      'العزيزية',
      'المحمدية',
      'الروضة',
    ],
    'سكاكا': <String>[
      'العزيزية',
      'الشلهوب',
      'الفيصلية',
      'الروضة',
      'النخيل',
      'الصالحية',
      'المستودعات',
      'الملك خالد',
    ],
    'الباحة': <String>[
      'الظفير',
      'شهبة',
      'الردهة',
      'المنتزه',
      'العقيق',
      'الشرف',
    ],
    'الخرج': <String>[
      'السيح',
      'اليمامة',
      'الهدى',
      'الخالدية',
      'النسيم',
      'الروضة',
      'الفيصلية',
      'المنتزه',
    ],
    'ينبع': <String>[
      'الشرم',
      'الصناعية',
      'البلد',
      'النخيل',
      'الرضا',
      'الأمواج',
      'الفيصلية',
      'رضوى',
      'الحمراء',
    ],
    'الدرعية': <String>[
      'الطريف',
      'البجيري',
      'الظهرة',
      'العودة',
      'غصيبة',
      'السريحة',
      'القرينية',
    ],
    'حفر الباطن': <String>[
      'العزيزية',
      'المحمدية',
      'الفيصلية',
      'الصفا',
      'المنتزه',
      'الخالدية',
      'النسيم',
    ],
    'الأحساء': <String>[
      'العيون',
      'العمران',
      'الجفر',
      'المنيزلة',
      'الطرف',
      'الشعبة',
      'الرقيقة',
      'الصالحية',
    ],
  };

  /// The districts of [city], or an empty list when the city has none listed.
  ///
  /// Empty is a legitimate, finished answer — see the note on coverage in the
  /// class doc. Callers must render "no district step" rather than an error.
  static List<String> of(String? city) =>
      byCity[(city ?? '').trim()] ?? const <String>[];

  /// Whether the cascade has a district rung for [city].
  static bool has(String? city) => of(city).isNotEmpty;

  /// Whether [district] is a listed district of [city]. What the publish form
  /// requires before it will store one — a district that is not on the list is
  /// invisible to the district filter, which is the whole point of listing them.
  static bool isDistrictOf(String? city, String? district) =>
      of(city).contains((district ?? '').trim());

  /// The refusal for a district that is not [city]'s — the site's sentence (PropertyForm,
  /// ListingForm, their engines). A stale district left from an edit whose city changed went as no
  /// district at all, silently (main2's parity sweep, rule 3).
  static String refusal(String city) => 'اختر حيًا من أحياء $city';

  /// [refusal] when [district] is set and is not one of [city]'s; null otherwise.
  static String? refusalFor(String city, String district) =>
      district.trim().isNotEmpty && !isDistrictOf(city, district) ? refusal(city.trim()) : null;

  /// The indexed tag a district is filed and filtered under.
  ///
  /// **Qualified by its city, and it has to be.** District names repeat across
  /// the Kingdom — حي الرياض is in الجبيل, حي العزيزية is in nine cities, حي
  /// الروضة in a dozen — and `placeTags` is one flat `array-contains` field
  /// shared with the city and region tags. An unqualified 'الرياض' written as
  /// a district of الجبيل would be returned by every search for the capital.
  ///
  /// The `d:` prefix keeps the namespace visibly separate in the console and
  /// makes a district tag impossible to mistake for a place name, which is the
  /// failure this shape exists to prevent.
  static String tag(String? city, String? district) {
    final String c = (city ?? '').trim();
    final String d = (district ?? '').trim();
    if (c.isEmpty || d.isEmpty) return '';
    return 'd:$c:$d';
  }
}

/// Where a place sits on the map, and how close the camera should get.
///
/// Two things needed this and neither could be served by the pin alone:
///
///  * the publish form's map has to **follow the city the author picked**,
///    instead of sitting on Riyadh while they scroll a thousand kilometres by
///    hand to find their own plot;
///  * the board's map has to open on the filtered place rather than on the
///    Kingdom.
///
/// Coverage is partial on purpose and [of] degrades one rung at a time: a
/// district falls back to its city, a city to its region, a region to Riyadh.
/// A slightly wide opening frame is a good answer; an invented coordinate is
/// not, so a place whose centre is not confidently known is simply absent.
class PlaceCentre {
  const PlaceCentre(this.lat, this.lng, this.zoom);

  final double lat;
  final double lng;

  /// How tight the camera closes. Region ≈ 7.5 (the province fills the frame),
  /// city ≈ 11 (the built-up area), district ≈ 13.5 (streets are readable).
  final double zoom;
}

class PlaceCentres {
  PlaceCentres._();

  /// Region and city centres. Keys are [AllCities.cities] entries verbatim.
  static const Map<String, PlaceCentre> byPlace = <String, PlaceCentre>{
    // ------------------------------------------------------------- the 13
    'الرياض': PlaceCentre(24.7136, 46.6753, 9.2),
    'مكـة المكرمة': PlaceCentre(21.3891, 39.8579, 9.2),
    'المدينة المنورة': PlaceCentre(24.4686, 39.6142, 9.2),
    'القصيم': PlaceCentre(26.3260, 43.9750, 8.4),
    'المنطقة الشرقية': PlaceCentre(26.4207, 50.0888, 8.4),
    'عسير': PlaceCentre(18.2465, 42.5117, 8.4),
    'تبوك': PlaceCentre(28.3835, 36.5662, 8.4),
    'حائل': PlaceCentre(27.5114, 41.7208, 8.4),
    'الحدود الشمالية': PlaceCentre(30.9753, 41.0381, 7.6),
    'جازان': PlaceCentre(16.8892, 42.5706, 8.6),
    'نجران': PlaceCentre(17.4917, 44.1322, 9.6),
    'الباحة': PlaceCentre(20.0129, 41.4677, 9.0),
    'الجـوف': PlaceCentre(29.9697, 40.2064, 8.0),

    // -------------------------------------------------- منطقة الرياض
    'الدرعية': PlaceCentre(24.7370, 46.5750, 12.4),
    'الخرج': PlaceCentre(24.1554, 47.3346, 11.4),
    'الدوادمي': PlaceCentre(24.5070, 44.3930, 11.6),
    'المجمعة': PlaceCentre(25.9039, 45.3450, 11.6),
    'الزلفي': PlaceCentre(26.3010, 44.8020, 11.6),
    'شقراء': PlaceCentre(25.2400, 45.2500, 11.8),
    'وادي الدواسر': PlaceCentre(20.4700, 44.8000, 11.4),
    'عفيف': PlaceCentre(23.9060, 42.9170, 11.8),
    'السليل': PlaceCentre(20.4650, 45.5730, 11.8),
    'ضرما': PlaceCentre(24.5900, 46.1400, 12.2),
    'المزاحمية': PlaceCentre(24.4600, 46.2600, 12.2),
    'ثادق': PlaceCentre(25.2900, 45.8600, 12.2),
    'حريملاء': PlaceCentre(25.1200, 46.1000, 12.2),
    'الحريق': PlaceCentre(23.6200, 46.5300, 12.2),
    'الغاط': PlaceCentre(26.0300, 44.9900, 12.2),
    'القويعية': PlaceCentre(24.0800, 45.2700, 11.8),

    // -------------------------------------------- منطقة مكة المكرمة
    'جدة': PlaceCentre(21.4858, 39.1925, 10.6),
    'الطائف': PlaceCentre(21.2703, 40.4158, 11.2),
    'رابغ': PlaceCentre(22.7986, 39.0349, 11.6),
    'الجموم': PlaceCentre(21.6200, 39.7000, 11.8),
    'خليص': PlaceCentre(22.1500, 39.3200, 11.8),
    'الليث': PlaceCentre(20.1500, 40.2700, 11.6),
    'القنفذة': PlaceCentre(19.1264, 41.0787, 11.6),
    'بحرة': PlaceCentre(21.4000, 39.4300, 11.8),
    'تربة': PlaceCentre(21.2100, 41.6300, 11.8),
    'الخرمة': PlaceCentre(21.9200, 42.0500, 11.8),
    'رنية': PlaceCentre(21.2500, 42.8500, 11.8),

    // ------------------------------------------ منطقة المدينة المنورة
    'ينبع': PlaceCentre(24.0895, 38.0637, 11.2),
    'العلا': PlaceCentre(26.6167, 37.9167, 11.6),
    'مهد الذهب': PlaceCentre(23.4900, 40.8600, 11.8),
    'الحناكية': PlaceCentre(24.9100, 40.5200, 11.8),
    'بدر': PlaceCentre(23.7800, 38.7900, 11.8),
    'خيبر': PlaceCentre(25.6980, 39.2920, 11.8),

    // ------------------------------------------------- منطقة القصيم
    'بريدة': PlaceCentre(26.3260, 43.9750, 11.2),
    'عنيزة': PlaceCentre(26.0840, 43.9940, 11.6),
    'الرس': PlaceCentre(25.8670, 43.5030, 11.8),
    'المذنب': PlaceCentre(25.8700, 44.2200, 11.8),
    'البكيرية': PlaceCentre(26.1400, 43.6600, 11.8),
    'البدائع': PlaceCentre(26.2200, 43.6500, 11.8),
    'الأسياح': PlaceCentre(26.5600, 44.3400, 11.8),
    'عيون الجواء': PlaceCentre(26.0500, 43.7000, 12.0),
    'رياض الخبراء': PlaceCentre(26.0900, 43.7700, 12.0),
    'الشماسية': PlaceCentre(26.5300, 43.7900, 12.0),

    // ------------------------------------------ المنطقة الشرقية
    'الدمام': PlaceCentre(26.4207, 50.0888, 11.2),
    'الخبر': PlaceCentre(26.2794, 50.2083, 11.6),
    'الظهران': PlaceCentre(26.2886, 50.1150, 11.8),
    'الأحساء': PlaceCentre(25.3830, 49.5860, 10.6),
    'الهفوف': PlaceCentre(25.3647, 49.5877, 11.6),
    'المبرز': PlaceCentre(25.4200, 49.5900, 12.0),
    'الجبيل': PlaceCentre(27.0174, 49.6225, 11.4),
    'القطيف': PlaceCentre(26.5650, 49.9960, 11.8),
    'سيهات': PlaceCentre(26.4800, 50.0400, 12.4),
    'صفوى': PlaceCentre(26.6600, 49.9500, 12.4),
    'تاروت': PlaceCentre(26.5730, 50.0500, 12.4),
    'رأس تنورة': PlaceCentre(26.6420, 50.1600, 11.8),
    'بقيق': PlaceCentre(25.9350, 49.6660, 11.8),
    'النعيرية': PlaceCentre(27.4670, 48.4830, 11.8),
    'الخفجي': PlaceCentre(28.4160, 48.4910, 11.8),
    'حفر الباطن': PlaceCentre(28.4340, 45.9700, 11.4),

    // -------------------------------------------------- منطقة عسير
    'أبها': PlaceCentre(18.2465, 42.5117, 11.4),
    'خميس مشيط': PlaceCentre(18.3000, 42.7290, 11.4),
    'بيشة': PlaceCentre(19.9800, 42.6000, 11.6),
    'النماص': PlaceCentre(19.1500, 42.1200, 11.8),
    'محايل عسير': PlaceCentre(18.5470, 42.0500, 11.8),
    'ظهران الجنوب': PlaceCentre(17.6200, 43.5100, 11.8),
    'تثليث': PlaceCentre(19.5500, 43.5200, 11.8),
    'سراة عبيدة': PlaceCentre(18.1600, 43.0000, 11.8),
    'رجال ألمع': PlaceCentre(18.2000, 42.2800, 11.8),
    'أحد رفيدة': PlaceCentre(18.1900, 42.6900, 11.8),
    'تنومة': PlaceCentre(18.9200, 42.1600, 11.8),

    // -------------------------------------------------- منطقة تبوك
    'الوجه': PlaceCentre(26.2400, 36.4600, 11.8),
    'ضباء': PlaceCentre(27.3500, 35.7000, 11.8),
    'تيماء': PlaceCentre(27.6300, 38.5500, 11.8),
    'أملج': PlaceCentre(25.0300, 37.2700, 11.8),
    'حقل': PlaceCentre(29.2800, 34.9400, 11.8),

    // -------------------------------------------------- منطقة حائل
    'بقعاء': PlaceCentre(27.9200, 42.9500, 11.8),
    'الغزالة': PlaceCentre(26.8800, 41.3200, 11.8),

    // ------------------------------------------ منطقة الحدود الشمالية
    'عرعر': PlaceCentre(30.9753, 41.0381, 11.4),
    'رفحاء': PlaceCentre(29.6200, 43.5000, 11.8),
    'طريف': PlaceCentre(31.6800, 38.6600, 11.8),

    // ------------------------------------------------- منطقة جازان
    'صبيا': PlaceCentre(17.1490, 42.6260, 11.8),
    'أبو عريش': PlaceCentre(16.9690, 42.8320, 11.8),
    'صامطة': PlaceCentre(16.5990, 42.9430, 11.8),
    'بيش': PlaceCentre(17.3800, 42.5500, 11.8),
    'الدرب': PlaceCentre(17.7300, 42.2500, 11.8),
    'فرسان': PlaceCentre(16.7000, 42.1200, 12.2),
    'ضمد': PlaceCentre(17.1000, 42.7800, 12.0),
    'أحد المسارحة': PlaceCentre(16.7100, 42.9500, 12.0),
    'فيفاء': PlaceCentre(17.2500, 43.1000, 12.0),

    // ------------------------------------------------- منطقة نجران
    // نجران itself is the region entry above: one string names the province
    // and the city, so it carries one camera.
    'شرورة': PlaceCentre(17.4850, 47.1170, 11.6),
    'حبونا': PlaceCentre(17.6600, 44.3200, 12.0),

    // ------------------------------------------------- منطقة الباحة
    'بلجرشي': PlaceCentre(19.8600, 41.5600, 11.8),
    'المندق': PlaceCentre(20.1700, 41.2800, 11.8),
    'المخواة': PlaceCentre(19.7600, 41.4400, 11.8),

    // -------------------------------------------------- منطقة الجوف
    'سكاكا': PlaceCentre(29.9697, 40.2064, 11.4),
    'القريات': PlaceCentre(31.3320, 37.3430, 11.6),
    'دومة الجندل': PlaceCentre(29.8100, 39.8700, 11.8),
    'طبرجل': PlaceCentre(30.5000, 38.2200, 11.8),
  };

  /// Riyadh — where a camera with nothing better to go on opens.
  static const PlaceCentre fallback = PlaceCentre(24.7136, 46.6753, 5.2);

  /// The camera for a city, degrading one rung at a time.
  ///
  /// A city that is not in [byPlace] falls back to its region's frame, which
  /// still puts the author within a pan of their own plot. Returns `null`
  /// rather than [fallback] so a caller can tell "nowhere in particular" from
  /// "Riyadh", which is the difference between leaving the camera alone and
  /// flying it across the Kingdom.
  static PlaceCentre? of(String? place) {
    final String value = (place ?? '').trim();
    if (value.isEmpty || value == AllCities.allSentinel) return null;
    final PlaceCentre? exact = byPlace[value];
    if (exact != null) return exact;
    final String region = AllCities.regionOf(value);
    if (region.isEmpty || region == value) return null;
    return byPlace[region];
  }

  /// The camera for a city narrowed to one of its districts, when nothing better is known: the CITY's frame, at no
  /// less than a city's zoom.
  ///
  /// It used to be the city's centre at a district's zoom (13.2), which looked like «here is the district» and was the
  /// middle of the city: pathwalk F25 (23 Nov 2026), «after choosing «الرياض / حي الملقا» the map opens over
  /// Al-Wurud/Olaya». There is still no per-district table HERE (1,300 hand-entered centres would rot): a district's
  /// own box comes from the open-data asset (`DistrictGeo`, read once, the first time a map needs it), and the
  /// districts that asset lacks are asked of the geocoder, once, by `PlaceGeo.centreFor`, which falls back to this.
  static PlaceCentre? forCityDistrict(String? city, String? district) {
    final PlaceCentre? centre = of(city);
    if (centre == null) return null;
    if ((district ?? '').trim().isEmpty) return centre;
    return PlaceCentre(centre.lat, centre.lng, centre.zoom < 10.8 ? 10.8 : centre.zoom);
  }
}
