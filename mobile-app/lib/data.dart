// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart' show Listenable, ValueNotifier, visibleForTesting;


/// Every value a location filter can hold.
///
/// **Append-only.** Accounts and listings store one of these strings verbatim,
/// and every filter compares by equality (`where('location', isEqualTo: ...)`)
/// — so removing or respelling an entry silently orphans every document that
/// carries it. The first 13 non-sentinel entries are the *regions* the app
/// launched with (two of them with their historical tatweel spellings) and are
/// kept exactly as stored on existing accounts; the cities of each region
/// follow, grouped by region, all selectable through the same searchable
/// picker. 'الكل' stays first: [CityPicker] and the filters treat
/// `cities.first` as the reset sentinel.
class AllCities {
  static const cities = [
    'الكل',
    'الرياض',
    'مكة المكرمة',
    'المدينة المنورة',
    'القصيم',
    'المنطقة الشرقية',
    'عسير',
    'تبوك',
    'حائل',
    'الحدود الشمالية',
    'جازان',
    'نجران',
    'الباحة',
    'الجوف',
    // منطقة الرياض
    'الدرعية',
    'الخرج',
    'الدوادمي',
    'المجمعة',
    'الزلفي',
    'شقراء',
    'وادي الدواسر',
    'الأفلاج',
    'حوطة بني تميم',
    'عفيف',
    'السليل',
    'ضرما',
    'المزاحمية',
    'رماح',
    'ثادق',
    'حريملاء',
    'الحريق',
    'الغاط',
    'مرات',
    'القويعية',
    // منطقة مكة المكرمة
    'جدة',
    'الطائف',
    'رابغ',
    'الجموم',
    'خليص',
    'الكامل',
    'الليث',
    'القنفذة',
    'أضم',
    'بحرة',
    'تربة',
    'الخرمة',
    'رنية',
    'العرضيات',
    // منطقة المدينة المنورة
    'ينبع',
    'العلا',
    'مهد الذهب',
    'الحناكية',
    'بدر',
    'خيبر',
    'وادي الفرع',
    // منطقة القصيم
    'بريدة',
    'عنيزة',
    'الرس',
    'المذنب',
    'البكيرية',
    'البدائع',
    'الأسياح',
    'النبهانية',
    'عيون الجواء',
    'رياض الخبراء',
    'الشماسية',
    // المنطقة الشرقية
    'الدمام',
    'الخبر',
    'الظهران',
    'الأحساء',
    'الهفوف',
    'المبرز',
    'الجبيل',
    'القطيف',
    'سيهات',
    'صفوى',
    'تاروت',
    'رأس تنورة',
    'بقيق',
    'النعيرية',
    'قرية العليا',
    'الخفجي',
    'حفر الباطن',
    // منطقة عسير
    'أبها',
    'خميس مشيط',
    'بيشة',
    'النماص',
    'محايل عسير',
    'ظهران الجنوب',
    'تثليث',
    'سراة عبيدة',
    'رجال ألمع',
    'أحد رفيدة',
    'المجاردة',
    'بلقرن',
    'تنومة',
    'بارق',
    // منطقة تبوك
    'الوجه',
    'ضباء',
    'تيماء',
    'أملج',
    'حقل',
    'البدع',
    // منطقة حائل
    'بقعاء',
    'الغزالة',
    'الشنان',
    'موقق',
    // منطقة الحدود الشمالية
    'عرعر',
    'رفحاء',
    'طريف',
    'العويقيلة',
    // منطقة جازان
    'صبيا',
    'أبو عريش',
    'صامطة',
    'بيش',
    'الدرب',
    'فرسان',
    'ضمد',
    'أحد المسارحة',
    'العارضة',
    'الريث',
    'الدائر',
    'فيفاء',
    // منطقة نجران
    'شرورة',
    'حبونا',
    'بدر الجنوب',
    'يدمة',
    'ثار',
    'خباش',
    // منطقة الباحة
    'بلجرشي',
    'المندق',
    'المخواة',
    'قلوة',
    'العقيق',
    'القرى',
    // منطقة الجوف
    'سكاكا',
    'القريات',
    'دومة الجندل',
    'طبرجل',
  ];

  /// The one entry of [cities] that is not a place.
  ///
  /// It means "no city filter". Handing it to a query as a location searches for
  /// somewhere literally named 'الكل' and matches nothing, so every filter has
  /// to translate it to `null` — see [placeOrNull].
  static const String allSentinel = 'الكل';

  /// [cities] without [allSentinel]: the entries that are actual places.
  ///
  /// Anything asking a person where they live or work offers this, never
  /// [cities]. Offering the sentinel is how 451 contractor accounts came to hold
  /// 'الكل' as their location — unreachable by every city filter and by the
  /// notification fan-out in `backend/functions/index.js`, which is every route the
  /// product has for finding a contractor.
  static final List<String> places =
      cities.where((String c) => c != allSentinel).toList(growable: false);

  /// A location filter value as a query wants it: `null` for "no filter".
  ///
  /// Empty and [allSentinel] both mean unfiltered. This lives next to the list
  /// rather than in each screen because the app has already shipped the bug it
  /// prevents once — the goods dropdown passed 'الكل' straight through as a
  /// location and returned nothing.
  static String? placeOrNull(String? value) {
    final String trimmed = (value ?? '').trim();
    if (trimmed.isEmpty || trimmed == allSentinel) return null;
    return trimmed;
  }

  /// Whether [value] is a real place — a [cities] entry that is not the
  /// sentinel. What the registration forms must require.
  static bool isPlace(String? value) => places.contains((value ?? '').trim());

  /// [value] as [places] spells it, or '' when it is no place. Until F-sweep F03 «مكة المكرمة» and «الجوف» were
  /// spelled with a tatweel (U+0640), here and on the server; a draft, a cached profile or an advert read from a server
  /// not yet migrated can still carry that spelling, and it restores as the place it names. The tatweel only.
  static String spelled(String? value) {
    final String v = (value ?? '').trim().replaceAll('\u0640', '');
    return places.contains(v) ? v : '';
  }

  /// The cities inside each of the 13 launch regions.
  ///
  /// The keys are exactly the region entries of [cities] — the 13 that follow
  /// [allSentinel] — and the values are the city entries grouped under them, in
  /// the order the list declares them.
  ///
  /// This exists because [cities] is *flat*: it holds regions and the cities
  /// inside them as peers, and every filter compares by equality. So a
  /// contractor who picked الدرعية was invisible to a customer filtering
  /// الرياض, even though Diriyah is in the Riyadh region and both people meant
  /// the same place. Two users who agree were kept apart by the data model.
  ///
  /// The mapping is one-way, and that asymmetry is the whole design: filtering
  /// a *region* matches the region and every city in it, while filtering a
  /// *city* matches only that city. Expanding it the other way — having
  /// الدرعية also return everyone stored as الرياض — would make a city filter
  /// mean nothing.
  ///
  /// Kept as an explicit table rather than parsed from the `//` region comments
  /// in [cities]: a comment is not a contract, and a rename would silently
  /// empty a region. `city_vocabulary_test.dart` pins it against [cities]
  /// instead — every city in exactly one region, every key a real region — so
  /// appending a city to [cities] without adding it here fails the suite.
  static const Map<String, List<String>> regions = <String, List<String>>{
    'الرياض': <String>[
      'الدرعية',
      'الخرج',
      'الدوادمي',
      'المجمعة',
      'الزلفي',
      'شقراء',
      'وادي الدواسر',
      'الأفلاج',
      'حوطة بني تميم',
      'عفيف',
      'السليل',
      'ضرما',
      'المزاحمية',
      'رماح',
      'ثادق',
      'حريملاء',
      'الحريق',
      'الغاط',
      'مرات',
      'القويعية',
    ],
    'مكة المكرمة': <String>[
      'جدة',
      'الطائف',
      'رابغ',
      'الجموم',
      'خليص',
      'الكامل',
      'الليث',
      'القنفذة',
      'أضم',
      'بحرة',
      'تربة',
      'الخرمة',
      'رنية',
      'العرضيات',
    ],
    'المدينة المنورة': <String>[
      'ينبع',
      'العلا',
      'مهد الذهب',
      'الحناكية',
      'بدر',
      'خيبر',
      'وادي الفرع',
    ],
    'القصيم': <String>[
      'بريدة',
      'عنيزة',
      'الرس',
      'المذنب',
      'البكيرية',
      'البدائع',
      'الأسياح',
      'النبهانية',
      'عيون الجواء',
      'رياض الخبراء',
      'الشماسية',
    ],
    'المنطقة الشرقية': <String>[
      'الدمام',
      'الخبر',
      'الظهران',
      'الأحساء',
      'الهفوف',
      'المبرز',
      'الجبيل',
      'القطيف',
      'سيهات',
      'صفوى',
      'تاروت',
      'رأس تنورة',
      'بقيق',
      'النعيرية',
      'قرية العليا',
      'الخفجي',
      'حفر الباطن',
    ],
    'عسير': <String>[
      'أبها',
      'خميس مشيط',
      'بيشة',
      'النماص',
      'محايل عسير',
      'ظهران الجنوب',
      'تثليث',
      'سراة عبيدة',
      'رجال ألمع',
      'أحد رفيدة',
      'المجاردة',
      'بلقرن',
      'تنومة',
      'بارق',
    ],
    'تبوك': <String>[
      'الوجه',
      'ضباء',
      'تيماء',
      'أملج',
      'حقل',
      'البدع',
    ],
    'حائل': <String>[
      'بقعاء',
      'الغزالة',
      'الشنان',
      'موقق',
    ],
    'الحدود الشمالية': <String>[
      'عرعر',
      'رفحاء',
      'طريف',
      'العويقيلة',
    ],
    'جازان': <String>[
      'صبيا',
      'أبو عريش',
      'صامطة',
      'بيش',
      'الدرب',
      'فرسان',
      'ضمد',
      'أحد المسارحة',
      'العارضة',
      'الريث',
      'الدائر',
      'فيفاء',
    ],
    'نجران': <String>[
      'شرورة',
      'حبونا',
      'بدر الجنوب',
      'يدمة',
      'ثار',
      'خباش',
    ],
    'الباحة': <String>[
      'بلجرشي',
      'المندق',
      'المخواة',
      'قلوة',
      'العقيق',
      'القرى',
    ],
    'الجوف': <String>[
      'سكاكا',
      'القريات',
      'دومة الجندل',
      'طبرجل',
    ],
  };

  /// Whether [value] is one of the 13 regions rather than a city.
  static bool isRegion(String? value) =>
      regions.containsKey((value ?? '').trim());

  /// The city rung of the cascade for [region]: the region's own seat first,
  /// then its governorates.
  ///
  /// The seat is the region *entry itself*. الرياض names both a province and
  /// the city inside it, and [cities] has one string for the pair — which is
  /// not sloppiness, it is what the 451 accounts and every listing filed
  /// before the governorates existed actually hold. So the picker offers it as
  /// the first city rather than leaving somebody in Riyadh proper with twenty
  /// governorates and no way to say where they are.
  ///
  /// Empty for anything that is not a region, so a caller can ask without
  /// checking first.
  static List<String> citiesOf(String? region) {
    final String key = (region ?? '').trim();
    final List<String>? inner = regions[key];
    if (inner == null) return const <String>[];
    return <String>[key, ...inner];
  }

  /// The region [value] belongs to: the region itself when [value] is one,
  /// the containing region when it is a city, and `''` when neither.
  ///
  /// The inverse of [regions], computed rather than stored as a second map so
  /// the two can never disagree — the list is append-only and a hand-kept
  /// reverse index is exactly the thing that rots when a city is appended.
  static String regionOf(String? value) {
    final String place = (value ?? '').trim();
    if (place.isEmpty || place == allSentinel) return '';
    if (regions.containsKey(place)) return place;
    for (final MapEntry<String, List<String>> entry in regions.entries) {
      if (entry.value.contains(place)) return entry.key;
    }
    return '';
  }

  /// Every stored value a filter on [value] should match.
  ///
  /// A region expands to itself plus its cities; anything else is just itself.
  /// The region is included because it is a value accounts actually hold — the
  /// 13 were the entire list at launch, so most of the directory is filed under
  /// them rather than under any city.
  ///
  /// Returns an empty list for "no filter" ([allSentinel] or blank), which
  /// callers must read as "add no clause" rather than "match nothing".
  ///
  /// Stays inside the 30-value `whereIn` ceiling of the Firestore boards it was
  /// written for: the largest region is
  /// الرياض at 20 cities, so 21 values. A test pins that, because appending
  /// cities is exactly what this list is for and the ceiling is silent.
  static List<String> filterValuesFor(String? value) {
    final String? place = placeOrNull(value);
    if (place == null) return const <String>[];
    final List<String>? cities = regions[place];
    if (cities == null) return <String>[place];
    return <String>[place, ...cities];
  }
}

String condition1 =
    'إن اتفاقية الاستخدام هذه وخصوصية الاستخدام ، والشروط والبنود ، وجميع السياسات التي تم نشرها على في هذه الاتفاقية وضعت لحماية وحفظ حقوق كل من مقاولون و المستخدم الذي يصل إلى الموقع بتسجيل او من دون تسجيل أو المستهلك المستفيد من المحتوى بتسجيل أو من دون تسجيل ';

String condition2 =
    ' تخضع البنود والشروط والأحكام والمنازعات القانونية للقوانين والتشريعات والأنظمة المعمول بها في المملكة العربية السعودية ';

String condition3 =
    '  لكونك مستخدم أو مستهلك على منصة مقاولون فإنك توافق على الالتزام بكل ما يرد بهذه الاتفاقية بمجرد استخدامك للمنصة أو في حال الوصول إليها أو في حالة التسجيل في الخدمة. كما يحق لمقاولون  التعديل على هذه الاتفاقية في أي وقت وتعتبر ملزمة لجميع الأطراف بعد الإعلان عن التحديث في الموقع أو في أي وسيلة أخرى ';
String condition4 =
    'أولًا : تعبر منصة مقاولون ( وسيط بين طرفين ) مقدم الخدمة وطالبها ، ولاتتحمل المنصة أي مسؤولية عند اتفاق الطرفين على تبادل مصلحة بينهما أي كان نوعها ؛ فدورها ينتهي بمجرد التواصل بين الطرفين ، وعليه فيجب على الطرفين الذين يتواصلان عبر المنصة للاتفاق على مصلحة متبادل ، التأكد من قانونية العمل المتفق عليه ، والاطلاع على مايثبت ذلك ، وعدم تحويل الأموال أو مشاركة البيانات الشخصية والبنكية ،والحرص على إكمال الاتفاق بالمقابلة الشخصية وجهًا لوجه ';
String conditions = '''اتفاقية الاستخدام

مقدمة
بسم الله الرحمن الرحيم 
أولا : تعتبر هذه المقدمة جزء لاينفك بحال من الأحوال عن مواد وبنود واتفاقية الاستخدام.

إن اتفاقية الاستخدام هذه وخصوصية الاستخدام ، والشروط والبنود ، وجميع السياسات التي تم نشرها على منصة مقاولون وضعت لحماية وحفظ حقوق كل من مقاولون و المستخدم الذي يصل إلى الموقع بتسجيل او من دون تسجيل أو المستهلك المستفيد من المحتوى بتسجيل أو من دون تسجيل.

تخضع البنود والشروط والأحكام والمنازعات القانونية للقوانين والتشريعات والأنظمة المعمول بها في المملكة العربية السعودية.

لكونك مستخدم أو مستهلك على منصة مقاولون فأنك توافق على الالتزام بكل ما يرد بهذه الاتفاقية بمجرد استخدامك للمنصة أو في حال الوصول إليها أو في حالة التسجيل في الخدمة. كما يحق لمنصة مقاولون التعديل على هذه الاتفاقية في أي وقت وتعتبر ملزمة لجميع الأطراف بعد الإعلان عن التحديث في الموقع أو في أي وسيلة أخرى.
ثانيا : مواد وبنود الاتفاقية 
المادة الأولى : تعريف

منصة مقاولون: هي منصة إلكترونية تتيح للمستخدمين فتح حساب لنشر المحتوى الخاص به وفق الأنظمة والتشريعات، مقرها الرئيسي المدينة المنورة، وتملكها وتديرها مؤسسة فوز المدنية (الرقم الوطني الموحد 7055348895)، ويشار إليها بهذه الاتفاقية باسم مقاولون (الجهة المالكة لمنصة مقاولون) أو نحن أو لنا أو الموقع أو المنصة أو الطرف الأول.
الإعلان : ويقصد به كل ما يقوم العضو بنشره من خلال عضويته داخل المنصة سواء كان طالب خدمة أو مقدم لها .
المنصة: ويقصد بها تطبيق مقاولون على جميع أنظمة التشغيل وكذلك موقع الويب الخاصة بالمنصة وجميع وسائل التواصل الاجتماعي الأخرى.
المستخدم: هو منشئ الحساب على منصة مقاولون لغرض التواصل أو التصفح أو نشر المحتوى أو لإنشاء محل إلكتروني كموفر خدمة لممارسة التجارة الإلكترونية على منصة مقاولون، ويشار إليه في هذه الاتفاقية بالعضو أو الممارس أو موفر الخدمة أو مقدم الخدمة أو المقاول أوالطرف الثاني.
المحل الإلكتروني: هو الحساب الإلكتروني الذي يتيح للمستخدم عرض منتج، أو بيعه، أو تقديم خدمة، أو الإعلان عنها أو تبادل البيانات الخاصة بها.

المادة الثانية: شروط الاستخدام

بصفتك طرف ثاني في هذه الاتفاقية ولكونك مستفيد من خدمات منصة مقاولون فعليك الالتزام بالتالي:

عدم الإعلان أو تحميل محتوى أو عناصر غير ملائمة للتصنيفات المتاحة في المنصة و المسموح ببيعها ومراجعة شروط الإعلان والسلع الممنوعة قبل الإعلان.
عدم الإختراق أو التحايل على قوانين وسياسة وأنظمة المنصة أو أي حقوق تتعلق بطرف ثالث.
عدم نسخ الإعلان من منصة مقاولون وإعادة نشرها في مواقع أخرى.
عدم استخدام أي وسيلة غير شرعية للوصول للإعلانات أو بيانات المستخدمين الآخرين أو انتهاك لسياسة وحقوق مقاولون أو الوصول لمحتوى المنصة أو تجميع وتحصيل معلومات وبيانات تخص منصة مقاولون أو عملاءها والاستفادة منها بأي شكل من الأشكال أو إعادة نشرها.
عدم استخدام خدماتنا إذا كنت غير مؤهل قانونيا لإتمام هذه الاتفاقية.
عدم التلاعب بأسعار السلع سواء في البيع او الشراء وإلحاق الضرر بالمستهلكين الآخرين.
عدم تضمين الإعلان عرضاً أو بياناً أو ادعاء كاذباً أو مصوغاً بعبارات من شأنها أن تؤدي بصورة مباشرة أو غير مباشرة إلى خداع المستهلك أو تضليله، أو القذف، أو التشهير.
عدم التعرض للسياسات، أو السيادات الدولية، أو الشخصيات المعتبرة، أو أي مناقشات غير مشروعة في مقاولون.
عدم نقل حسابك أو نشاطك إلى مواقع اخرى بالوقت الذي هو يحمل شعار أو خدمات المؤسسة.
عدم انتهاك حقوق الملكية الفكرية مقاولون ، بما في ذلك من حقوق الطبع والنشر والعلامات التجارية، وبراءات الاختراع، والدعاية وقواعد البيانات أو غيرها من حقوق الملكية الفكرية التي تنتمي للمؤسسة أو المرخصة مقاولون عدم تضمين الإعلان شعاراً أو علامة تجارية لا تملك حق استعمالها، أو علامة مقلدة وكل مافيه انتهاك حقوق الملكية الفكرية للآخرين أو براءة الاختراع.
عدم الإعلان عن منتجات التبغ والدخان (هذه السلع تعرضك للمخالفة من قبل الجهات المختصة)
عدم إنتهاك أنظمة حقوق الإنسان و المتاجرة بالأشخاص بأي شكل من الأشكال والالتزام بضوابط الإعلان عن تقديم الخدمات العمالية.
الالتزام بضوابط الإعلان العقاري التي حددتها الهيئة العامة للعقار.
عدم انتهاك أنظمة حماية البيئة والحياة الفطرية.
عدم جمع أو استعمال بيانات مستخدمي الموقع الشخصية أو اتصالاته الإلكترونية لأغراض غير مصرح لها أو مسموح بها، أو الإفصاح عنها لجهة أخرى، بمقابل أو بدون مقابل، إلا بموافقة من تتعلق به البيانات الشخصية أو إذا اقتضت الأنظمة ذلك.
عدم الإقدام على أي ما من شأنه إلحاق الضرر بسمعة مقاولون بأي شكل كان سواء كان ذلك في المنصة نفسها أو على منصات التواصل الإجتماعي الاخرى وتحتفظ المؤسسة بحقها في الرجوع عليك بكافة الأضرار المترتبة جراء ذلك.
عدم انتحال صفة مقاولون أو ممثل لها أو موظف فيها أو أي صفة توحي بأنك تابع للمؤسسة ما لم يكون لديك أذن رسمي من المؤسسة.
يُمنع استخدام المنصة عبر أي برنامج آلي لجمع محتواها أو بيانات مستخدميها، ويستثنى من ذلك محركات البحث العامة في صفحات الموقع الإلكتروني المتاحة للجميع.
إن عدم التزامك بتلك الشروط يمنح مقاولون الحق في إيقاف عضويتك ومنعك من الوصول للمنصة، وإحالة مخالفتك للجهات المختصة بتوقيع العقوبات عند الحاجة. ولك أن تعترض على الإيقاف عبر صفحة الشكاوى في المنصة، ولا يجوز لك إنشاء حساب آخر ما دام حسابك موقوفًا.

المادة الثالثة: المسؤولية

تقدم مقاولون خدمة تمكين المستخدم من عرض سلعته وخدمته ونشر المحتوى وفق سياسة الاستخدام المتفق عليها ولا تقدم أي ضمانات ولا تتحمل أي مسؤولية في حالة عدم التزام المستخدم أو المستهلك بها.
تخلي منصة مقاولون مسؤوليتها من أي مخاطرة أو أضرار أو تبعات أو خسائر تقع على البائع أو المشتري أو أي طرف آخر، وعلى من لحق به الضرر تقديم شكوى عبر صفحة الشكاوى في المنصة (في التطبيق: حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر، وعلى الموقع: صفحة تقديم شكوى) وشرح الضرر الواقع عليه وستقوم المؤسسة باتخاذ الإجراء حسب نوع الواقعة دون أدنى مسؤولية .
بإستخدامك لمنصة مقاولون يعني أنك تقر بتحمل كامل المسؤولية في التأكد من اتباع جميع القوانين، واللوائح، والأنظمة ذات الصلة عند استخدام المنصة. كما تتحمل مسؤولية إدارة جميع عمليات الشراء وعمليات التسليم في حال كان الحساب محل إلكتروني، وحل المشكلات والنزاعات الناشئة عن محتوى الإعلان مسؤولية كاملة، كما تلتزم بضوابط وشروط المحتوى الموضحة من قبل منصة مقاولون وتتحمل وحدك تبعات وأضرار المحتوى وتخلي مسؤولية منصة مقاولون من أي مطالبات ناتجة أو تابعة لـ تعاملاتك أو مترتبة عليها.
بإستخدامك لمنصة مقاولون يعني أنك تخول للمنصة حفظ البيانات و المعلومات الشخصية وغير الشخصية التي قمت بإدخالها بخوادم المؤسسة داخل المملكة العربية السعودية، ويطّلع عليها فريق الإشراف بالقدر الذي تحتاجه المراجعة وفق سياسة الخصوصية.
رسائل المحادثات الخاصة لا يطّلع عليها إلا طرفاها، وعند الإبلاغ عن محادثة يراجع فريق الإشراف البلاغ بما يكتبه المُبلِّغ، ولنا الحق في حذف الإعلان والتصرف بالصور المرفقة عند الحاجة لذلك.
تعتبر تعاميم وقرارات وتوجيهات إدارة ومشرفي الموقع ملزمة للطرف الثاني بعد إيصالها له عبر نظام الإشعارات في المنصة، وعليه الإلتزام بها والعمل بموجبها.
بإستخدامك للمنصة فإنك تقر بأحقية منصة مقاولون في حال مخالفتك للأنظمة والقوانين المتبعة في المملكة أو لسياسات وقوانين منصة مقاولون فإن لمقاولون الحق بالرجوع عليك بكافة الأضرار والخسائر وتحميلك أتعاب المحاماة في جميع المسائل و القضايا المتعلقة بمخالفتك وتلتزم بالتعويض عنها.

المادة الرابعة: شروط العضوية

العضوية هي: اسم المستخدم الذي سجل به الشخص في منصة مقاولون والتي ترتبط برقم جواله ، ويجب أن تكون خاضعة للشروط التالية:
يلزم اختيار اسم لائق ومناسب خلال عملية التسجيل.
يمنع إنشاء أكثر من حساب للمستخدم نفسه على المنصة.
يُمنع استخدام أكثر من عضوية في المنصة لكل شخص أو جهة.
في حال تغيير رقم جوالك المرتبط بالعضوية أو فقدانه، تواصل مع الدعم عبر صفحة الدعم في المنصة.
إذا كان اسم عضويتك يحتوي على اسم تجاري أو علامة تجارية ، يجب أن تكون المالك للعلامة التجارية أو مخول باستخدام الاسم أو العلامة التجارية.
يمنع بيع العضوية أو التنازل عنها لطرف آخر أو السماح لأي طرف آخر باستخدامها ويتعبر صاحب العضوية الأول هو المسؤول عنها تجاه أي مخالفات أو مسؤوليات قانونية ، ويعتبر كلا الطرفين في حالة البيع أو التنازل مخالفين لسياسة الاستخدام في منصة مقاولون.
يلتزم العضو بعدم مشاركة معلومات عضويته الخاصة به مع أي أحد.
تلتزم ” منصة مقاولون“ باتخاذ المعايير اللازمة لحماية البيانات وحفظها، علما بأن شبكة الإنترنت ليست وسيلة آمنة بنسبة ١٠٠٪ لحفظ المعلومات السرية. ( راجع وثيقة الخصوصية ).
تتبادل الخدمة بعض المعلومات مع جهازك لغرض تقديم الخدمة لك.
لا تستخدم المنصة برامج إحصائية أو إعلانية من جهات أخرى، مثل Google Analytics، ولا تتتبّعك خارج المنصة؛ وتسجّل المنصة عدد مشاهدات المحتوى لتُظهره لأصحابه كما توضح سياسة الخصوصية.
بإستخدامك لمنصة مقاولون فإنك تقر بأحقية المنصة في إيقاف حسابك إذا تبيّن لها بعد المراجعة أنك ارتكبت مخالفة تستحق الإيقاف، ولك أن تعترض على الإيقاف عبر صفحة الشكاوى. ولنا الحق في حال ثبوت المخالفة التوجه للجهة المختصة بتوقيع العقوبات و الغرامات و إلزامك بالتعويض عن جميع الأضرار والخسائر المترتبة جراء ذلك.

المادة الخامسة: شروط إضافة محتوى على المنصة

تتعهد بعدم الإعلان عن أي سلعة او طلب خدمة  ممنوعة بالمنصة.
تتعهد بعدم كتابة أي تقييم أو رد ممنوع في المنصة.
تتعهد بعدم إرسال أي رسائل ممنوعة بالمنصة.
تتعهد بتحديد سعر بيع أو تأجير أو مقابل الخدمة أو السلعة المعلن عنها.
تتعهد بمتابعة إعلانك والرد على استفسارات العملاء في المحادثة.
تتعهد بالالتزام بسياسة الإعلانات المكررة.
يلزم أن تكون المادة الإعلانية المعلن عنها سلعة أو خدمة فقط.
يجب أن يكون الإعلان كامل التفاصيل وفي القسم الصحيح.
يحق للمنصة حذف أي محتوى أو إعلان يخالف هذه الاتفاقية أو الأنظمة.
يُمنع نسخ أي إعلان من المنصة.
يجب الحصول على التراخيص اللازمة للإعلان، إذا كنت تقدم خدمة أو تقوم ببيع سلعة أو تمارس مهنة تخضع لتنظيم معين وتتطلب ترخيصاً أو تصريحاً بممارستها الإفصاح عن الجهة المسجل لديها وبيانات الترخيص أو التصريح واللقب المهني المعمول به و الدولة المانحة للترخيص أو التصريح.
يلتزم المعلن بأن تكون الصور المضافة في الإعلان لنفس السلعة المعلن عنها.
صور المحتوى يجب أن تكون لائقة أخلاقيا وذات جودة عالية ولا تخالف نظام وزارة العمل أو حقوق الإنسان أو أي جهة حكومية أو خاصة.
يُمنع نشر صورة أي شخص يمكن التعرّف عليه — كالعميل أو العامل أو الجار أو المارّ — في إعلان أو طلب أو صورة عمل أو ملف شخصي أو محادثة، إلا بعد أخذ إذنه، وناشر الصورة وحده مسؤول عن الحصول على هذا الإذن.
يُمنع نشر صور داخل منزل أو منشأة لم يأذن صاحبها بتصويرها، أو صور تُظهر لوحات السيارات أو الوثائق والبطاقات الشخصية، أو أي صورة التُقطت خِفيةً أو تكشف خصوصية أحد.
يُمنع نشر البيانات الشخصية لغيرك — كرقم الجوال أو العنوان أو رقم الهوية — في إعلان أو طلب أو صورة أو محادثة.
لمن نُشرت صورته أو بياناته دون إذنه أن يطلب حذفها عبر صفحة الشكاوى، وتحذف المنصة ما يثبت نشره دون إذن وتتخذ الإجراء اللازم بحق الناشر.
نشر صور الآخرين أو بياناتهم دون إذنهم قد يعرّض الناشر للمساءلة وفق نظام مكافحة الجرائم المعلوماتية ونظام حماية البيانات الشخصية في المملكة العربية السعودية.
يلتزم المعلن بعدم إضافة أكثر من 5 إعلانات في المنصة لنفس السلعة.
يجب الإلتزام بعدم الإعلان عن السلع والخدمات التي تندرج في قائمة السلع و الخدمات الممنوعة. كما يجب أيضا الالتزام بما تمنعه المنصة في التقييمات والردود عليها وفي المحادثة.
تتعهد بعدم الإعلان لشخص لا تعرفه أو التسجيل لشخص لا تعرفه.
يخضع تحديث وتعديل الإعلان لجميع الشروط والضوابط في هذه الاتفاقية ويعتبر المستخدم مسؤول عن أي مخالفات وقعت أثناء إنشاء الإعلان أو بعد التحديث أو التعديل.
الإنشاء والتحديث والتعديل مسؤولية المستخدم وحده.

المادة السادسة: ضوابط الإعلان عن تقديم الخدمات العمالية:

للإعلان عن تقديم الخدمات العمالية يجب أن تكون مكتب استقدام  أو جهة رسمية حاصل على ترخيص لمزاولة هذا النشاط.
يجب ألا يتضمن الإعلان مفردات أو عبارات من شأنها أن تمس كرامة العمال الوافدة والعمالة المنزلية ومن في حكمهم ، ومن ذلك على سبيل المثال لا الحصر استخدام عبارات ( للبيع ،للشراء ، للتنازل ) وتستبدل بعبارات ( نقل خدمات)
يجب ألا يتضمن الإعلان عبارة خادم أو خادمة ، أو شغالة ، وتستبدل بعبارة عامل أو عاملة.
يجب ألا يتضمن الإعلان تحميل العامل أي تكاليف مالية مقابل نقل الخدمة بأي حال من الأحوال.
يجب ألا يتضمن الإعلان نشر لصور شخصية أو بطاقة هوية أو إقامة أو جواز السفر أو أية بيانات شخصية أخرى للعمالة الوافدة والعمالة المنزلية ومن في حكمهم.
يجب ألا يتضمن الإعلان الإشارة إلى تلقي ناقل الخدمة أو المعلن أو من في حكمه مبالغ مالية لنقل الخدمات بأي حال من الأحوال.
يجب أخذ موافقة العامل قبل نقل خدماته.
يجب ابتباع الأنظمة المعمول بها في المملكة العربية السعودية والتي تنظم هذا النوع من الممارسات

المادة السابعة: السلع والخدمات الممنوعة

يُمنع عرض أي سلعة أو خدمة مما يلي أو طلبها في المنصة، ويُحذف الإعلان المخالف، وقد يُوقف حساب صاحبه، وله أن يعترض على الإيقاف عبر صفحة الشكاوى:
كل سلعة أو خدمة تمنعها أنظمة المملكة العربية السعودية.
التمويل والتقسيط والمنتجات البنكية، ولو كانت جائزة شرعًا.
الأدوية والمنتجات الطبية والصحية، ولو أجازتها وزارة الصحة.
التسويق الشبكي بكل صوره.
الأسلحة بكل أنواعها ومستلزماتها، ومنها أجهزة الصعق وأسلحة الحماية الشخصية، ولو كانت مرخصة.
المنتجات الجنسية بكل أنواعها.
الأسهم والعملات وإدارة المحافظ الاستثمارية والترويج لها.
أجهزة الليزر والتجسس والتنصت والتشويش والتشفير وتقوية إشارة الجوال، وكل جهاز فيه خطر أمني.
بيع الحسابات الإلكترونية والإيميلات والعضويات والمواقع والبرامج، أو بيع ما يُحصل عليه مجانًا.
ما يعتدي على حقوق الملكية الفكرية، كالبرامج والأفلام المنسوخة.
التبغ ومنتجاته.
شرائح الاتصال وخدمات الاتصالات دون الترخيص اللازم.
كل سلعة أو خدمة تحتاج ترخيصًا من الجهة المنظِّمة دون الحصول عليه.

المادة الثامنة: الإعلانات الممنوعة

لا يُقبل في المنصة:
إعلان أو طلب لا يتعلق بالبيع أو الشراء أو التأجير أو بخدمات المقاولات وما يتصل بها. أما الاقتراحات لتطوير المنصة فتُرسل إلى الدعم، والشكاوى تُقدَّم من صفحة الشكاوى، ويصدر لكل شكوى رقم قيد وتاريخ قيد تُتابع بهما.
إعلان ناقص التفاصيل، أو ضعيف الجودة، أو منشور في غير قسمه.
إعلان لا يرد صاحبه على المهتمين به. (مثال: الإعلان عن بيع معدات بناء ثم لايقوم بالرد على الرسائل في المحادثة).
إعلان من صاحب حساب آخر موقوف؛ فإن أُوقف حسابك فاعترض على الإيقاف عبر صفحة الشكاوى قبل أن تنشر أي إعلان.
صور لا تعود إلى السلعة أو الخدمة المعروضة نفسها، ولو كانت للتوضيح.
عنوان يخالف مضمون الإعلان، كأن يقول العنوان «شيول للبيع» ويكون الإعلان طلبًا لشيول.
إعلان عام لا يحدد السلعة، كإعلان «لدينا أراضٍ للبيع» أو «لدينا معدات ثقيلة للبيع»؛ والصحيح أن يحدد الإعلان السلعة بنوعها وطرازها.
إعلان منسوخ من معلن آخر، كله أو بعضه.
إعلان فيه معلومات غير صحيحة، عن قصد أو عن غير قصد.
إعلان فيه عنصرية بأي صورة، أو استغلال للسلطة.
إعلان غرضه التشهير. فإن كانت لك شكوى على معلن في المنصة فقدّمها من صفحة الشكاوى، وإن كانت على جهة لا علاقة للمنصة بها فقدّمها إلى الجهة المسؤولة عنها.
إعلانات التبرع وجمع الأموال والمساهمات والاشتراكات، لأن أنظمة المملكة تقصر جمع التبرعات على الجهات المرخصة.
التسول أو مساعدة المتسولين، وطلب الواسطة أو المساعدة، مشروعة كانت أو غير مشروعة.

المادة التاسعة: التقييمات والردود عليها

يُمنع في التقييم وفي الرد عليه:
السب والشتم، ولو كان له سبب.
الاستهزاء بالسلعة أو الخدمة أو بصاحبها، أو التقليل منها دون وجه حق.
الإعلان عن سلعة أو خدمة.
ما لا صلة له بالتعامل الذي يُقيَّم، كالنكتة والخبر.

المادة العاشرة: الرسائل الممنوعة في المحادثة

يُمنع في المحادثة:
إرسال إعلانات لم يطلبها الطرف الآخر.
السب والشتم، ولو كان له سبب.

المادة الحادية عشر: الخدمات المدفوعة

لا تقدم منصة مقاولون حاليًا أي خدمة مدفوعة أو اشتراك، ولا تأخذ أي رسوم من المستخدمين. وإن أضافت المنصة خدمة مدفوعة لاحقًا، فتُعلن رسومها وشروطها وطريقة استرداد رسومها قبل الدفع.

المادة الثانية عشر: آلية الدفع والتعامل

يلزمك لحماية تعاملاتك مع البائع أو المشتري او المؤجر أو مقدم الخدمة اتباع كل أو إحدى الخطوات التالية:
أن تتم المبايعة وجهاً لوجه في مكان عام و بطرق نظامية موثوقة.
التأكد من هوية البائع أو المشتري او المؤجر او مقدم الخدمة  قبل أي إجراء.
يجب عليك فحص السلعة للتأكد من خلوها من أي عيوب.
لا تحوّل أي مبلغ قبل التأكد من هوية الطرف الآخر ومن السلعة أو الخدمة، ولا ترسل بياناتك البنكية أو أي رمز تحقق يصلك في المحادثة.

إن عدم التزامك بالتوجيهات أعلاه قد يعرضك للاحتيال، وتقر بموجب هذه الاتفاقية بأن منصة مقاولون ليست طرفًا في التعامل بين المستخدمين. وإن تعرّضت لاحتيال فقدّم شكوى من صفحة الشكاوى في المنصة للتعامل مع الطرف المتحايل، وبلّغ الجهة المختصة وفق الطرق النظامية في حال وقوع أي ضرر.

المادة الثالث عشر: حماية المنصة ومستخدميها

منصة مقاولون ليست طرفًا في أي خلاف بين المستخدمين، لكنها تعمل على الحد من المخالفات والنصب والاحتيال وفق أنظمة المملكة العربية السعودية، ولها أن تتخذ الإجراء اللازم بحق أي مستخدم أو جهة تخالف هذه الاتفاقية، وقد يصل الإجراء إلى الملاحقة النظامية أمام الجهة المختصة. وهذه أبرز الحالات وما يُتخذ فيها:

النصب والاحتيال: على من تعرّض له أن يبلّغ الجهات الأمنية المختصة، وأن يقدّم شكوى من صفحة الشكاوى في المنصة، فيصدر لها رقم قيد وتاريخ قيد وتُعالج وفق الإجراءات والمدد المعلنة في تلك الصفحة. وتراجع إدارة المنصة الشكوى وتتحرى عن المشكو منه وتتخذ الإجراء اللازم بحقه، وتقدّم ما لديها للجهات المختصة إذا طلبته بصفة رسمية.
الإساءة إلى الدولة أو سياستها: يُحذف الإعلان ويُوقف الحساب وتُبلَّغ الجهات المختصة.
عرض سلعة أو خدمة ممنوعة: يُحفظ الإعلان في سجلات المنصة ويُحذف منها، ويُوقف الحساب، وتُبلَّغ الجهات المختصة.
اختراق المنصة، أو الوصول إلى محتواها أو قواعد بياناتها أو بيانات مستخدميها بطرق غير مشروعة، أو جمعها لنسخ الإعلانات وإعادة نشرها أو الانتفاع بها: تلجأ المنصة إلى الجهات المختصة وفق نظام مكافحة الجرائم المعلوماتية.
نسخ إعلانات المنصة ونشرها في موقع آخر: تلجأ المنصة إلى الجهات المختصة لحماية حقوقها.
التعدي على حقوق الملكية الفكرية لغيرك: لصاحب الحق أن يقدّم شكوى من صفحة الشكاوى مع ما يثبت التعدي في الإعلان المنشور، فتراجعها المنصة وتتحقق منها وتتخذ الإجراء اللازم، وله أن يلجأ إلى الجهات المختصة إن أراد مقاضاة المعتدي.
التقييم الكاذب: إذا ثبت تواطؤ حسابين على تقييم كاذب يُوقف الحسابان، وتُتخذ الإجراءات اللازمة لما ترتب عليه.
التشهير أو السب أو انتهاك الخصوصية: على المتضرر أن يقدّم شكوى من صفحة الشكاوى، فتراجعها إدارة المنصة وتتحرى عن المشكو منه وتتخذ الإجراء اللازم إذا ثبتت مخالفته لهذه الاتفاقية، وله أن يلجأ إلى الجهات المختصة.
الإزعاج: لمن أزعجه مستخدم آخر أن يحظره، وإن وقع عليه ضرر فله أن يبلّغ الجهات المختصة. ولا تقدّم المنصة بيانات أي مستخدم إلا بطلب رسمي من جهة مختصة.

ولكل من أُوقف حسابه أن يعترض على الإيقاف عبر صفحة الشكاوى في المنصة.

المادة الرابع عشر: وثيقة الخصوصية

تُنظِّم سياسة الخصوصية المنشورة في التطبيق (حسابي ← الإعدادات ← سياسة الخصوصية، أو حسابي ← سياسة الخصوصية إن كنت تتصفح كزائر) وفي الموقع الإلكتروني جمعَ بياناتك الشخصية واستخدامها وحفظها ومشاركتها، وهي جزء لا يتجزأ من هذه الاتفاقية، وعند التعارض بينهما فيما يخص البيانات الشخصية يُعمل بما ورد في سياسة الخصوصية.
تُعالَج بياناتك الشخصية وفق نظام حماية البيانات الشخصية في المملكة العربية السعودية ولوائحه التنفيذية.
لا نبيع بياناتك الشخصية ولا نؤجّرها لأي جهة، ولا نُفصح عنها إلا للجهات التي تسمّيها سياسة الخصوصية، أو عند وجود طلب نظامي رسمي من الجهات المختصة.
الاتصال بنا: يمكنكم الاتصال بنا عند الحاجة عبر صفحة الدعم في المنصة أو هاتفياً وعبر واتساب على الرقم 0559020008. ولتقديم شكوى رسمية أو متابعتها استخدموا صفحة الشكاوى، حيث يصدر لكل شكوى رقم قيد وتاريخ قيد وتُعالج وفق إجراءات ومدد معلنة.''';

/// The version of [conditions] an acceptance names, as `app_config.legal` names
/// it (0170): `terms-` and the first twelve hex digits of the text's SHA-256.
/// A3 records the acceptance by it, and refuses one that is not the published
/// version (`legal_changed`). The website's drift test holds it to the text, and
/// the database's test holds the published version to the same text, so an edit
/// above fails until this moves and a migration publishes it — the moment
/// everybody has to accept again.
const String termsVersion = 'terms-64a11a0b8bd7';
/// The trades the app offered once and no longer does: [jobs] no longer lists them (legal issue 19, the owner, 11 Dec 2026:
/// «delete it yes»: «عامل» left with «توفير عمالة»). `service_icons.dart` keeps each, so the profiles, projects and ads that
/// hold one still show it with its icon; the server refuses one when it is written again (0575, `trade_retired`), so every form
/// leaves it out of what it holds and sends. The reference seed retires exactly the icon table's labels [jobs] lacks, and
/// `project_services_test.dart` holds this set to that difference.
const Set<String> kRetiredTrades = <String>{'عامل'};

/// Whether [label], trimmed, is a trade the app no longer offers ([kRetiredTrades]). A label the app never knew is not
/// retired: it is left to the catalogue's own check, which refuses it by name (`unknown_trade`).
bool isRetiredTrade(String label) => kRetiredTrades.contains(label.trim());

List<String> jobs = [
  'مقاول عام',
  'مقاول بنية تحتية',
  'مصنعي',
  'عظم بالمواد',
  'تسليم مفتاح',
  'تشطيب',
  'نجار مسلح',
  'حداد مسلح',
  'بناء',
  'كهربائي',
  'سباك',
  'مبلط',
  'مليس',
  'معلم جبس',
  'دهان',
  'معلم حجر و رخام',
  // «عامل» left on 11 Dec 2026 (legal issue 19): see [kRetiredTrades].
  'مورد مواد بناء',
  'تمديد غاز',
  'تصنيع و توريد',
  'مصاعد',
  'فني تكييف',
  'مكاتب هندسية',
  'إشراف هندسي',
  'إشراف ومتابعة',
  'تصميم',
  'صيانة و تشغيل',
  'صيانة و نظافة',
  'تأجير معدّات ثقيلة',
  'سائق معدة',
  'ميكانيكي',
  'ورشة تبريد',
  'نجار موبليا',
  'نجار باب و شباك',
  ' نقل عفش',
  'لحام',
  'مهندس موقع',
  'مهندس تصميم',
  'مهندس مكتب فني',
  'مهندس إستشاري',
  'حدادة',
  'ألمينيوم',
  'بويجي',
  // Appended trades. Same append-only rule as [AllCities.cities]: accounts and
  // requests store these strings verbatim and every match is by equality, so
  // an entry may be added but never removed or respelled. Keep 'أخرى' last —
  // it is the catch-all and the picker reads better with it at the end.
  'عزل مائي و حراري',
  'عزل خزانات',
  'كشف تسربات المياه',
  'تسليك مجاري',
  'مكافحة حشرات',
  'ترميمات عامة',
  'هدم و إزالة',
  'حفر و أساسات',
  'صب خرسانة و مضخات',
  'توريد خرسانة جاهزة',
  'أسفلت و رصف',
  'إيبوكسي و أرضيات',
  'باركيه و أرضيات خشبية',
  'ورق جدران',
  'ديكورات جبس بورد',
  'مصمم ديكور داخلي',
  'أعمال زجاج و سيكوريت',
  'كلادينج و واجهات',
  'مظلات و سواتر',
  'هناجر و مستودعات',
  'ساندوتش بانل',
  'بيوت شعر و خيام',
  'تنسيق حدائق و عشب صناعي',
  'شبكات ري',
  'مسابح و نوافير',
  'مطابخ',
  'خزائن و غرف ملابس',
  'أبواب أوتوماتيكية و رول',
  'حديد مشغول و ستانلس',
  'كاميرات مراقبة و أنظمة أمنية',
  'أنظمة إنذار و إطفاء حريق',
  'طاقة شمسية',
  'أعمال مساحة',
  'فحص تربة و مختبرات',
  'سقالات و شدات معدنية',
  'نقل مخلفات بناء',
  'ملاعب رياضية',
  'حفر آبار',
  'أعمال بحرية',
  // The home services a customer asks for by name (owner, 20 Nov 2026: «every single service should be there»). Kept in
  // step with `service_icons.dart`, the canonical list.
  'صيانة أجهزة منزلية',
  'سخانات مياه',
  'تكييف مركزي',
  'ستلايت و شاشات',
  'شبكات و إنترنت',
  'انتركم و منزل ذكي',
  'ستائر',
  'فك و تركيب أثاث',
  'تنظيف خزانات',
  'تنظيف كنب و سجاد',
  'مولدات كهرباء',
  'مضخات مياه',
  'أقفال و مفاتيح',
  'جلي و تلميع رخام',
  'أخرى',
];

// An FCM legacy server key used to live here, compiled into every APK and
// referenced by nothing. A server key is not a client credential: it authorises
// sending a push to any device registered to the project, so anyone who
// unpacked the APK could have notified the entire user base as Mokawlon.
//
// Deleting the literal does not un-leak it — it has shipped in every release to
// date and must be assumed public. Revoke it in the Firebase console
// (Project settings → Cloud Messaging). Google decommissioned the legacy API in
// June 2024, so nothing can be broken by revoking it, and any push work must
// use the v1 API from a server, never from the app.

/// The moderators' phone numbers, which the support sheet lists as the
/// numbers to reach the team on. They grant nothing: who moderates is the
/// database's own list, which B1 reports ([ModeratorSession.isListed], 0346),
/// so no number here is a moderator by being written down (V4).
class Moderators {
  static const List<String> phones = <String>[
    '+966559020008',
    '+966539783865',
    // The owner's second number.
    '+393802027466',
  ];

  /// Whether the الإدارة tab is drawn: the database's own list, as B1 said it
  /// at the profile's load ([ModeratorSession.isListed]).
  static bool drawsTab() => ModeratorSession.instance.isListed;
}

/// The moderator's standing, held so a widget can ask synchronously.
///
/// A7's answer says until when this sign-in is stepped up ([elevatedUntil]),
/// and B1's `isModerator` says at each profile load whether it still is — the
/// server's `app_is_moderator()`, read live. B1 says no time, so its yes is
/// held for A7's twelve hours from the read: an upper bound, wrong only towards
/// a stale `true`, which the queue's own refusal (403) clears. It is a UI hint,
/// never the authority: the API's guard reads the session the request carries.
class ModeratorSession {
  ModeratorSession._();

  static final ModeratorSession instance = ModeratorSession._();

  /// How long A7 steps a sign-in up for (0020).
  static const Duration elevation = Duration(hours: 12);

  final ValueNotifier<int> _until = ValueNotifier<int>(0);

  /// Told when the elevation is taken, cleared or re-read — what the gate
  /// listens to, so a queue that finds it lapsed sends the moderator back to
  /// the code from wherever they are.
  Listenable get changes => _until;

  int get _modUntilSeconds => _until.value;
  set _modUntilSeconds(int seconds) => _until.value = seconds;

  /// Whether this account is on the moderators list (B1's
  /// `isListedModerator`), read at every profile load. Draws the tab
  /// ([Moderators.drawsTab]); grants nothing.
  bool get isListed => _listed.value;
  final ValueNotifier<bool> _listed = ValueNotifier<bool>(false);

  /// Told when the place on the list is taken or lost — what the inbox listens to, because the bell's count depends on it
  /// (a doorbell is written only to an account on the list) and the profile that says so can load after the inbox started.
  Listenable get listedChanges => _listed;

  /// What B1 said at the profile's load.
  void standing({required bool listed, required bool elevated}) {
    _listed.value = listed;
    if (elevated) {
      elevatedUntil(DateTime.now().add(elevation));
    } else {
      clear();
    }
  }

  /// Whether an elevation is live right now. Compared against the clock on
  /// every call, so it lapses on its own without anything having to clear it.
  bool get isElevated =>
      _modUntilSeconds * 1000 > DateTime.now().millisecondsSinceEpoch;

  /// Forgets the elevation — on sign-out, and when the API refuses a
  /// moderator's read as no longer stepped up.
  void clear() => _modUntilSeconds = 0;

  /// The elevation, until [when]: A7's `modUntil`, or B1's yes.
  void elevatedUntil(DateTime when) => _modUntilSeconds = when.millisecondsSinceEpoch ~/ 1000;

  /// A sign-out: the elevation and the place on the list both go — this
  /// account's, never the next one's.
  void forget() {
    _listed.value = false;
    clear();
  }

  /// A test seam. Deliberately NOT a back door: nothing outside a test calls
  /// it, and setting it grants nothing — the API's guard reads the session.
  @visibleForTesting
  set elevatedUntilForTest(DateTime? when) => _modUntilSeconds =
      when == null ? 0 : when.millisecondsSinceEpoch ~/ 1000;
}
