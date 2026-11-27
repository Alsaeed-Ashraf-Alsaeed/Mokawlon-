// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE WORDS OF STEP 3 FOR EVERY UNIT AND EVERY PERIOD (goods plan §3.3, §4.1, §4.2). The sentences are built from the unit's «الواحد» and the period's price label; here each of the 19 units and the six periods is written out
// BY HAND, so a word built wrongly for one of them (the lam merged into «لل», «الواحدة» for a feminine unit) shows, and not only for the witness the form tests walk.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

void main() {
  // unit: (sale's price label, wish's budget label, price pill, how many of them: the quantity hint's noun)
  const Map<String, List<String>> units = <String, List<String>>{
    'قطعة': <String>['سعر القطعة الواحدة', 'ميزانيتك للقطعة الواحدة (اختياري)', 'ريال / قطعة', 'القطع'],
    'كيس': <String>['سعر الكيس الواحد', 'ميزانيتك للكيس الواحد (اختياري)', 'ريال / كيس', 'الأكياس'],
    'طن': <String>['سعر الطن الواحد', 'ميزانيتك للطن الواحد (اختياري)', 'ريال / طن', 'الأطنان'],
    'كيلوجرام': <String>['سعر الكيلوجرام الواحد', 'ميزانيتك للكيلوجرام الواحد (اختياري)', 'ريال / كيلوجرام', 'الكيلوجرامات'],
    'متر مكعب': <String>['سعر المتر المكعب الواحد', 'ميزانيتك للمتر المكعب الواحد (اختياري)', 'ريال / متر مكعب', 'الأمتار المكعبة'],
    'متر مربع': <String>['سعر المتر المربع الواحد', 'ميزانيتك للمتر المربع الواحد (اختياري)', 'ريال / متر مربع', 'الأمتار المربعة'],
    'متر طولي': <String>['سعر المتر الطولي الواحد', 'ميزانيتك للمتر الطولي الواحد (اختياري)', 'ريال / متر طولي', 'الأمتار الطولية'],
    'لوح': <String>['سعر اللوح الواحد', 'ميزانيتك للوح الواحد (اختياري)', 'ريال / لوح', 'الألواح'],
    'لفة': <String>['سعر اللفة الواحدة', 'ميزانيتك للفة الواحدة (اختياري)', 'ريال / لفة', 'اللفات'],
    'لتر': <String>['سعر اللتر الواحد', 'ميزانيتك للتر الواحد (اختياري)', 'ريال / لتر', 'اللترات'],
    'ملليلتر': <String>['سعر الملليلتر الواحد', 'ميزانيتك للملليلتر الواحد (اختياري)', 'ريال / ملليلتر', 'الملليلترات'],
    'جالون': <String>['سعر الجالون الواحد', 'ميزانيتك للجالون الواحد (اختياري)', 'ريال / جالون', 'الجالونات'],
    'برميل': <String>['سعر البرميل الواحد', 'ميزانيتك للبرميل الواحد (اختياري)', 'ريال / برميل', 'البراميل'],
    'علبة': <String>['سعر العلبة الواحدة', 'ميزانيتك للعلبة الواحدة (اختياري)', 'ريال / علبة', 'العلب'],
    'كرتون': <String>['سعر الكرتون الواحد', 'ميزانيتك للكرتون الواحد (اختياري)', 'ريال / كرتون', 'الكراتين'],
    'طقم': <String>['سعر الطقم الواحد', 'ميزانيتك للطقم الواحد (اختياري)', 'ريال / طقم', 'الأطقم'],
    'طبلية': <String>['سعر الطبلية الواحدة', 'ميزانيتك للطبلية الواحدة (اختياري)', 'ريال / طبلية', 'الطبالي'],
    'وجبة نقل': <String>['سعر النقلة الواحدة', 'ميزانيتك للنقلة الواحدة (اختياري)', 'ريال / نقلة', 'النقلات'],
    'وحدة': <String>['سعر الوحدة الواحدة', 'ميزانيتك للوحدة الواحدة (اختياري)', 'ريال / وحدة', 'الوحدات'],
  };

  test('EACH OF THE 19 UNITS has its price label, its budget label, its pill and its quantity hints', () {
    expect(units.length, 19);
    for (final MapEntry<String, List<String>> e in units.entries) {
      expect(listingPriceFieldLabel(ListingMode.sale, unit: e.key), e.value[0], reason: '${e.key} sale');
      expect(listingPriceFieldLabel(ListingMode.wantedBuy, unit: e.key), e.value[1], reason: '${e.key} wish');
      expect(listingPricePill(ListingMode.sale, unit: e.key), e.value[2], reason: '${e.key} pill');
      expect(listingPricePill(ListingMode.wantedBuy, unit: e.key), e.value[2], reason: '${e.key} wish pill');
      expect(listingQuantityHint(ListingMode.sale, e.key), 'اكتب عدد ${e.value[3]} المتوفرة للبيع الآن', reason: '${e.key} quantity hint');
      expect(listingQuantityHint(ListingMode.wantedBuy, e.key), 'اكتب عدد ${e.value[3]} التي تحتاجها', reason: '${e.key} wish quantity hint');
      expect(listingMinOrderHint(e.key), 'أقل عدد من ${e.value[3]} تقبل بيعه في الطلب الواحد. اتركه فارغًا إن كنت تبيع أي كمية', reason: '${e.key} lowest order');
    }
  });

  // period: (rent's price label, wish's budget label, price pill, what the price hint says of it)
  const Map<ListingPriceUnit, List<String>> periods = <ListingPriceUnit, List<String>>{
    ListingPriceUnit.perHour: <String>['سعر الإيجار للساعة الواحدة', 'ميزانيتك للساعة الواحدة (اختياري)', 'ريال / ساعة', 'الساعة الواحدة', 'للساعة الواحدة'],
    ListingPriceUnit.perDay: <String>['سعر الإيجار لليوم الواحد', 'ميزانيتك لليوم الواحد (اختياري)', 'ريال / يوم', 'اليوم الواحد', 'لليوم الواحد'],
    ListingPriceUnit.perWeek: <String>['سعر الإيجار للأسبوع الواحد', 'ميزانيتك للأسبوع الواحد (اختياري)', 'ريال / أسبوع', 'الأسبوع الواحد', 'للأسبوع الواحد'],
    ListingPriceUnit.perMonth: <String>['سعر الإيجار للشهر الواحد', 'ميزانيتك للشهر الواحد (اختياري)', 'ريال / شهر', 'الشهر الواحد', 'للشهر الواحد'],
    ListingPriceUnit.perSixMonths: <String>['سعر الإيجار لستة أشهر', 'ميزانيتك لستة أشهر (اختياري)', 'ريال / 6 أشهر', 'ستة أشهر', 'لستة أشهر'],
    ListingPriceUnit.perYear: <String>['سعر الإيجار للسنة الواحدة', 'ميزانيتك للسنة الواحدة (اختياري)', 'ريال / سنة', 'السنة الواحدة', 'للسنة الواحدة'],
  };

  test('EACH OF THE SIX PERIODS has its rent label, its budget label, its pill and its hints', () {
    expect(periods.length, 6);
    expect(kListingPeriods, periods.keys.toList(), reason: 'the six, in the order they are drawn');
    for (final MapEntry<ListingPriceUnit, List<String>> e in periods.entries) {
      expect(listingPriceFieldLabel(ListingMode.rent, period: e.key), e.value[0], reason: '${e.key.name} rent');
      expect(listingPriceFieldLabel(ListingMode.wantedRent, period: e.key), e.value[1], reason: '${e.key.name} wish');
      expect(listingPricePill(ListingMode.rent, period: e.key), e.value[2], reason: '${e.key.name} pill');
      expect(listingPricePill(ListingMode.wantedRent, period: e.key), e.value[2], reason: '${e.key.name} wish pill');
      expect(listingPriceHint(ListingMode.rent, period: e.key), 'اكتب سعر تأجير ${e.value[3]} بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', reason: '${e.key.name} hint');
      expect(listingPriceHint(ListingMode.wantedRent, period: e.key), 'المبلغ الذي تقبل دفعه ${e.value[4]}. اختياري', reason: '${e.key.name} wish hint');
    }
  });

  test('BEFORE A UNIT OR A PERIOD IS PICKED the label is the bare word and there is no pill', () {
    expect(listingPriceFieldLabel(ListingMode.sale), 'السعر');
    expect(listingPriceFieldLabel(ListingMode.rent), 'السعر');
    expect(listingPriceFieldLabel(ListingMode.wantedBuy), 'ميزانيتك (اختياري)');
    expect(listingPriceFieldLabel(ListingMode.wantedRent), 'ميزانيتك (اختياري)');
    for (final ListingMode m in ListingMode.values) {
      expect(listingPricePill(m), '', reason: m.name);
    }
  });

  test('THE STEP TITLES, THE FIELD NAMES, THE GREYED SENTENCES AND THE ERRORS, per mode (§3.3), written out', () {
    expect(<String>[for (final ListingMode? m in <ListingMode?>[null, ...ListingMode.values]) listingStepThreeTitle(m)],
        <String>['الكمية والسعر', 'الكمية والسعر', 'مدة الإيجار والسعر', 'الكمية والميزانية', 'مدة الاستئجار والميزانية']);
    expect(<String>[for (final ListingMode m in ListingMode.values) listingPickFirst(m)], <String>[
      'اختر وحدة البيع أولًا، ثم اكتب الكمية والسعر',
      'اختر مدة الإيجار أولًا، ثم اكتب سعرها',
      'اختر الوحدة أولًا، ثم اكتب الكمية والميزانية',
      'اختر مدة الاستئجار أولًا، ثم اكتب ميزانيتك لها',
    ]);
    expect(listingUnitFieldLabel(ListingMode.sale), 'وحدة البيع');
    expect(listingUnitFieldLabel(ListingMode.wantedBuy), 'الوحدة');
    expect(listingPeriodFieldLabel(ListingMode.rent), 'مدة التسعير');
    expect(listingPeriodFieldLabel(ListingMode.wantedRent), 'مدة الاستئجار');
    expect(listingQuantityLabel(ListingMode.sale), 'الكمية المتوفرة');
    expect(listingQuantityLabel(ListingMode.wantedBuy), 'الكمية المطلوبة');
    expect(listingErrorUnit(ListingMode.sale), 'اختر وحدة البيع');
    expect(listingErrorUnit(ListingMode.wantedBuy), 'اختر الوحدة');
    expect(listingErrorPeriod(ListingMode.rent), 'اختر مدة التسعير');
    expect(listingErrorPeriod(ListingMode.wantedRent), 'اختر مدة الاستئجار');
    expect(listingErrorQuantity(ListingMode.sale, 'طن'), 'اكتب الكمية المتوفرة بالطن');
    expect(listingErrorQuantity(ListingMode.wantedBuy, 'طن'), 'اكتب الكمية المطلوبة بالطن');
    expect(listingErrorMinOrder(10, 5, 'طن'), 'أقل كمية للطلب (10\u00A0أطنان) أكبر من الكمية المتوفرة (5\u00A0أطنان)');
    // The two counts are said as the page says them, in the nominative, with the plural of the unit: never «(2 طن)», never «(8 متر طولي)» (L2 of the GO review).
    expect(listingErrorMinOrder(2, 1, 'طن'), 'أقل كمية للطلب (طنان) أكبر من الكمية المتوفرة (طن واحد)');
    expect(listingErrorMinOrder(8, 5, 'متر طولي'), 'أقل كمية للطلب (8\u00A0أمتار طولية) أكبر من الكمية المتوفرة (5\u00A0أمتار طولية)');
    // A fraction on a counted unit is never this sentence (the form says «تُحسب الأكياس بالعدد الصحيح…» first): its witnesses are whole numbers, or a measured unit.
    expect(listingErrorMinOrder(3, 2, 'كيس'), 'أقل كمية للطلب (3\u00A0أكياس) أكبر من الكمية المتوفرة (كيسان)');
    expect(listingErrorMinOrder(2.5, 2, 'طن'), 'أقل كمية للطلب (2.5\u00A0طن) أكبر من الكمية المتوفرة (طنان)');
    // The number and its unit are held on one line by a no-break space (review NIT1), so «(5 أطنان)» is never broken inside its bracket at a narrow width: no ordinary
    // space follows a digit in either bracket, a thousand keeps its comma, and a count that opens with no number («طنان») has nothing to hold.
    for (final String sentence in <String>[listingErrorMinOrder(10, 5, 'طن'), listingErrorMinOrder(1500, 1200, 'طن'), listingErrorMinOrder(8, 5, 'متر طولي'), listingErrorMinOrder(2.5, 2, 'طن')]) {
      expect(RegExp(r'\d ').hasMatch(sentence), isFalse, reason: sentence);
      expect(RegExp('\\d\u00A0\\S').allMatches(sentence).length, anyOf(1, 2), reason: sentence);
    }
    expect(listingErrorMinOrder(1500, 1200, 'طن'), 'أقل كمية للطلب (1,500\u00A0طن) أكبر من الكمية المتوفرة (1,200\u00A0طن)');
    expect(listingErrorMinOrder(2, 1, 'طن').contains('\u00A0'), isFalse, reason: 'no number, no no-break space');
    expect(listingErrorWholeNumber('كيس'), 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
    expect(listingErrorWholeNumber('قطعة'), 'تُحسب القطع بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
    expect(listingErrorWholeNumber('وحدة'), 'تُحسب الوحدات بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
    expect(listingOldBudgetPeriodNote(30000),
        'كانت ميزانيتك محفوظة كمبلغ إجمالي (30,000 ريال)، والإعلان يعرض الميزانية الآن لكل مدة. اختر مدة الاستئجار، ثم اكتب ميزانيتك لها');
    expect(listingPricePreview('900 ريال / طن'), 'سيظهر في إعلانك: 900 ريال / طن');
    expect(listingTotalHelper(200, 900), 'قيمة الكمية المتوفرة كلها بهذا السعر: 180,000 ريال');
    expect(listingTotalHelper(2.5, 3.75), 'قيمة الكمية المتوفرة كلها بهذا السعر: 9.38 ريال');
    expect(kFormErrorPrice, 'اكتب السعر بالأرقام بالريال، أو اتركه فارغًا ليظهر «السعر عند الطلب»');
  });

  test('EVERY COUNTED UNIT says its own definite plural in «تُحسب … بالعدد الصحيح»', () {
    for (final MapEntry<String, List<String>> e in units.entries) {
      expect(listingErrorWholeNumber(e.key), 'تُحسب ${e.value[3]} بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3', reason: e.key);
    }
  });

  test('A TYPE SOLD IN ONE UNIT says it and what to write, in the owner\'s final words (26 Nov 2026), with the unit in its chip and its plural', () {
    expect(listingFixedUnitLine(ListingMode.sale, 'وحدة'), 'يُباع هذا الصنف بالوحدة، فاكتب عدد الوحدات المتوفرة');
    expect(listingFixedUnitLine(ListingMode.wantedBuy, 'وحدة'), 'يُطلب هذا الصنف بالوحدة، فاكتب عدد الوحدات التي تحتاجها');
    expect(listingFixedUnitLine(ListingMode.sale, 'متر مكعب'), 'يُباع هذا الصنف بالمتر المكعب، فاكتب عدد الأمتار المكعبة المتوفرة');
    expect(listingFixedUnitLine(ListingMode.wantedBuy, 'متر مكعب'), 'يُطلب هذا الصنف بالمتر المكعب، فاكتب عدد الأمتار المكعبة التي تحتاجها');
    expect(listingFixedUnitLine(ListingMode.sale, 'وجبة نقل'), 'يُباع هذا الصنف بالنقلة، فاكتب عدد النقلات المتوفرة');
  });

  test('THE STEP 1 HINT of a type never rented, and of one that is', () {
    expect(listingOfferHint(rentable: false), 'للبيع: تعرض ما تملكه للبيع. مطلوب: تبحث عمّن يبيعك ما تحتاجه. هذا الصنف لا يُعرض للإيجار.');
    expect(listingOfferHint(rentable: true), 'للبيع: تبيع ما تملك. للإيجار: تؤجّره بسعر لكل مدة. مطلوب: تبحث عمّن يبيعك أو يؤجّرك');
  });

  test('AN OLD TOTAL OPENED FOR AN EDIT says what it was, what the ad shows now and what to write; «ل» + «ال» is one lam, never three', () {
    expect(listingOldTotalNote(18000, 'طن'), 'كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد');
    expect(listingOldTotalNote(50000, 'طن', wanted: true),
        'كانت ميزانيتك محفوظة للكمية كلها (50,000 ريال)، والإعلان يعرض الميزانية الآن لكل طن. اكتب ميزانيتك للطن الواحد');
    expect(listingOldTotalNote(1000, 'لوح', wanted: true),
        'كانت ميزانيتك محفوظة للكمية كلها (1,000 ريال)، والإعلان يعرض الميزانية الآن لكل لوح. اكتب ميزانيتك للوح الواحد');
    expect(listingOldTotalNote(1000, 'لتر', wanted: true),
        'كانت ميزانيتك محفوظة للكمية كلها (1,000 ريال)، والإعلان يعرض الميزانية الآن لكل لتر. اكتب ميزانيتك للتر الواحد');
    expect(listingOldTotalNote(1000, 'وجبة نقل', wanted: true),
        'كانت ميزانيتك محفوظة للكمية كلها (1,000 ريال)، والإعلان يعرض الميزانية الآن لكل نقلة. اكتب ميزانيتك للنقلة الواحدة');
    expect(listingOldTotalNote(18000, ''), 'كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل وحدة. اكتب سعر الوحدة الواحدة');
  });

  test('THE RESTORED DRAFT says it was restored, when, and what to do, naming the button the banner carries', () {
    expect(listingDraftRestored('25/11/2026'),
        'استعدنا إعلانك الذي لم يُرسل بعد (حُفظ في 25/11/2026). أكمله من حيث توقفت، أو اختر «ابدأ من جديد»');
    expect(kFormStartOver, 'ابدأ من جديد', reason: 'the button the sentence names');
  });
}
