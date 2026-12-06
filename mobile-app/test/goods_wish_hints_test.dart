// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A WISH IS NOT TOLD WHERE TO READ WHAT IT DOES NOT HAVE YET (goods D2; the owner's «small fixes», 6 Dec 2026). A «مطلوب» ad drew the sale's line under 61 questions, and each told the person to read
// the answer off a plate, a bag, a box, a catalogue, a certificate, a lab report or the product's data sheet: «كما في لوحة بياناته», «مكتوبة على الكيس», «من كتالوجه». Someone who wants a crane has
// no plate to read. Now a wish reads what to want or accept, with the sale's unit and example (`kWishHintOf`, read in `askedFor`). A sale and a hire read what they did. Step 5's model box of a wish
// for what is installed (electrical, plumbing, building systems) no longer shows «مثال: الرقم المكتوب على لوحة الجهاز».
// Every expected sentence is a literal: the 61 in `goods_hints_wish_pins.dart`, and the ones written below.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078 through goods_form_harness.dart).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show ListingMode, listingModeOf, ListingModeInfo;

import 'goods_form_harness.dart';
import 'goods_hints_wish_pins.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// The words that send a person to READ an answer somewhere: written out, and wider than the 61 rows (a «تجده», a «الفاتورة», a «بحسب المصنع», a code read «على الماسورة» are in it too).
final RegExp _readsWhere = RegExp('مكتوب|مختوم|مطبوع|لوحة|لوحت|كتالوج|بيانات|شهادة|تقرير|كما في|كما هو|بحسب المصنع|علبت|تجده|تجدها|الفاتورة|على الماسورة|على القطعة');

/// The lines a wish reads that keep one of those words, each with its reason. Nothing else a wish reads may hold one.
const Map<String, String> _keptForAWish = <String, String>{
  'نعم إن طلبته بشهادة من هيئة المواصفات السعودية': 'a certificate the wish asks FOR',
  'اتركه فارغًا إلا إن كنت تطلب منتجًا برقم شهادة سابر بعينه': 'the owner\'s wording, 6 Dec 2026 (R-D2): kept, asked, optional',
  'نعم إن كنت تطلب معه شهادة المصنع بتحليل المعدن وخواصه': 'a certificate the wish asks FOR',
  'موديل معدتك كما تجده على لوحتها، مثل PC200': 'the plate of the person\'s OWN machine, the one the part is for',
  'المكتوب على إطارك الحالي، مثل 17.5R25 أو 315/80R22.5': 'the person\'s OWN tyre',
  'اللوحة أو القاطع أو القطعة الكهربائية في الإعلان': '«اللوحة» is the thing itself: a distribution board',
  'الغالب على القطعة، مثل برتقالي أو أحمر وأبيض': '«على القطعة» is the colour seen on a traffic cone, not a code read off it',
};

/// Every line a person reads under the questions of [spec] under [offer]: step 2 (`askedFor`), step 3 (each unit's questions, the price terms with and without a delivery), and step 5's lines and
/// model example. Labelled by where it is read.
List<({String where, String text})> _linesRead(ListingTypeSpec spec, ListingOfferType offer) {
  final List<({String where, String text})> lines = <({String where, String text})>[];
  void field(String step, SpecField f) {
    if (f.hint != null) lines.add((where: '${spec.key} / ${offer.name} / $step ${f.key}', text: f.hint!));
  }

  for (final SpecField f in askedFor(spec, offer)) {
    field('step 2', f);
  }
  for (final String unit in spec.units) {
    for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) {
      field('step 3 $unit', f);
    }
  }
  for (final Map<String, dynamic> specs in <Map<String, dynamic>>[<String, dynamic>{}, <String, dynamic>{'deliveryScope': 'الرياض'}]) {
    for (final SpecField f in priceTermFieldsFor(spec, offer, specs)) {
      field('step 3 terms', f);
    }
  }
  final ListingMode mode = listingModeOf(offer);
  for (final String? text in <String?>[listingBrandWords(mode).hint, listingModelWords(mode, spec).hint, listingModelExample(spec, mode: mode)]) {
    if (text != null) lines.add((where: '${spec.key} / ${offer.name} / step 5', text: text));
  }
  return lines;
}

/// The words of the hint under the question [key] on the screen, or null while none is drawn.
String? _hintDrawn(String key) {
  final Finder found = find.byKey(ValueKey<String>('spec-hint-$key'), skipOffstage: false);
  if (found.evaluate().isEmpty) return null;
  return (found.evaluate().single.widget as Text).data;
}

void main() {
  group('THE TABLE: 61 sale sentences, each with the wish\'s own', () {
    test('`kWishHintOf` is the 61 pins, sentence for sentence: no row more, none less, no sentence twice', () {
      expect(kWishPins.length, 61);
      expect(kWishHintOf, <String, String>{for (final p in kWishPins) p.sale: p.wish});
      expect(<String>{for (final p in kWishPins) p.sale}.length, 61, reason: 'one row per sale sentence');
      expect(<String>{for (final p in kWishPins) p.wish}.length, 61, reason: 'no two sale sentences read alike in a wish');
    });

    test('EACH PIN IS DRAWN: a type that asks the question with the sale\'s sentence reads it in a sale and a hire, and the wish\'s in each wish it is offered; every pin is reached by a wish', () {
      for (final p in kWishPins) {
        int wishes = 0;
        for (final ListingTypeSpec spec in kListingTypes.values) {
          final SpecField? declared = <SpecField>[...spec.fields, ...kCommonFields, ...kUnitFields].where((SpecField f) => f.key == p.key).firstOrNull;
          if (declared == null || declared.hint != p.sale) continue;
          for (final ListingOfferType offer in spec.offerTypes) {
            final SpecField? asked = askedFor(spec, offer).where((SpecField f) => f.key == p.key).firstOrNull;
            if (asked == null) continue;
            final bool wish = listingModeOf(offer).isWanted;
            if (wish) wishes++;
            expect(asked.hint, wish ? p.wish : p.sale, reason: '${spec.key} / ${offer.name} / ${p.key}');
          }
        }
        expect(wishes, greaterThan(0), reason: '${p.key}: «${p.sale}» is read by no wish: a row nobody reaches');
      }
    });

    test('A SALE AND A HIRE ARE UNTOUCHED: no line either reads is a wish\'s sentence, and they still meet the words that say where to read (the control of the guard below)', () {
      final Set<String> wishWords = <String>{for (final p in kWishPins) p.wish};
      final Set<String> pointing = <String>{}, read = <String>{};
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final ListingOfferType offer in spec.offerTypes) {
          if (listingModeOf(offer).isWanted) continue;
          for (final ({String where, String text}) line in _linesRead(spec, offer)) {
            expect(wishWords.contains(line.text), isFalse, reason: '${line.where}: «${line.text}»');
            read.add(line.text);
            if (_readsWhere.hasMatch(line.text)) pointing.add(line.text);
          }
        }
      }
      expect(pointing.length, greaterThan(60), reason: 'CONTROL: the guard\'s words are met where they belong, so a green guard is not an empty regex');
      expect(read, containsAll(<String>[for (final p in kWishPins) p.sale]), reason: 'every sale sentence of the table is still read by a sale or a hire');
      expect(<String>[for (final p in kWishPins) if (!_readsWhere.hasMatch(p.sale)) p.sale], isEmpty, reason: 'each row of the table is one the guard would catch, were it left unread');
    });
  });

  group('THE GUARD: nothing a wish reads sends it to a plate, a box, a catalogue or a certificate, but the seven named', () {
    test('every line of steps 2, 3 and 5 of every type under every wish it is offered', () {
      final List<String> pointing = <String>[];
      final Set<String> kept = <String>{};
      int read = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final ListingOfferType offer in <ListingOfferType>[_buy, _wantRent]) {
          if (!spec.offerTypes.contains(offer)) continue;
          for (final ({String where, String text}) line in _linesRead(spec, offer)) {
            read++;
            if (!_readsWhere.hasMatch(line.text)) continue;
            if (_keptForAWish.containsKey(line.text)) {
              kept.add(line.text);
            } else {
              pointing.add('${line.where}: «${line.text}»');
            }
          }
        }
      }
      expect(read, greaterThan(1000), reason: 'the walk reads the catalogue');
      expect(pointing, isEmpty);
      expect(kept, _keptForAWish.keys.toSet(), reason: 'each kept line is one a wish really reads');
    });
  });

  group('STEP 5: the model box of a wish', () {
    test('a wish for what is installed (electrical, plumbing, building systems) has no example; a sale and a hire keep the plate\'s; a wish of a machine, a tool or a part keeps its example', () {
      int installed = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        final String? sold = listingModelExample(spec);
        expect(listingModelExample(spec, mode: ListingMode.sale), sold, reason: spec.key);
        expect(listingModelExample(spec, mode: ListingMode.rent), sold, reason: spec.key);
        final bool plate = sold == 'الرقم المكتوب على لوحة الجهاز';
        if (plate) installed++;
        for (final ListingMode wish in <ListingMode>[ListingMode.wantedBuy, ListingMode.wantedRent]) {
          expect(listingModelExample(spec, mode: wish), plate ? isNull : sold, reason: '${spec.key} / ${wish.name}');
        }
      }
      expect(installed, greaterThan(10), reason: 'CONTROL: the plate\'s example is still a sale\'s');
      expect(<String?>[listingModelExample(kListingTypes['excavator']!, mode: ListingMode.wantedBuy), listingModelExample(kListingTypes['powerTool']!, mode: ListingMode.wantedBuy)], <String?>['320D', 'TE 70']);
    });
  });

  group('THE FORM, drawn', () {
    final GoodsFormSession session = GoodsFormSession();
    setUpAll(() {
      WidgetController.hitTestWarningShouldBeFatal = true;
    });
    tearDown(session.restore);

    testWidgets('a wish to BUY an excavator reads what it needs under «وزن التشغيل», «سعة البكت» and «عمق الحفر», and none of the catalogue\'s', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _buy));
      expect(stepTwoTitle, findsOneWidget);
      expect(<String?>[_hintDrawn('operatingWeightTon'), _hintDrawn('bucketCapacityM3'), _hintDrawn('digDepthM')],
          <String>['وزن المعدة الذي تحتاجه جاهزة للعمل بالطن، مثل 20', 'حجم البكت الذي تحتاجه بالمتر المكعب، مثل 1.2', 'العمق الذي تحتاج أن يصل إليه الحفار، مثل 6.5']);
      for (final String sale in <String>['وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20', 'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2', 'أقصى عمق يصل إليه الحفار، من كتالوجه، مثل 6.5']) {
        expect(find.text(sale, skipOffstage: false), findsNothing, reason: sale);
      }
    });

    testWidgets('CONTROL: a SALE of the same excavator still reads the catalogue\'s', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      expect(<String?>[_hintDrawn('operatingWeightTon'), _hintDrawn('bucketCapacityM3'), _hintDrawn('digDepthM')],
          <String>['وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20', 'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2', 'أقصى عمق يصل إليه الحفار، من كتالوجه، مثل 6.5']);
    });

    testWidgets('a wish to HIRE a mobile crane reads «أثقل وزن تحتاج أن يحمله أو يرفعه بالطن» under «الحمولة»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('mobileCrane', _wantRent));
      expect(_hintDrawn('capacityTons'), 'أثقل وزن تحتاج أن يحمله أو يرفعه بالطن');
    });

    testWidgets('CONTROL: a HIRE of a mobile crane reads its plate', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('mobileCrane', _rent));
      expect(_hintDrawn('capacityTons'), 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته');
    });

    testWidgets('a wish to buy CEMENT: «رقم شهادة المطابقة (سابر)» is still asked, optional, in the owner\'s words; «رتبة المقاومة» and «نوع الأسمنت» say what to pick', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', _buy));
      expect(inside(scopeOf('cement', _buy, 'saberCert'), find.text('رقم شهادة المطابقة (سابر)')), findsOneWidget, reason: 'still asked of a wish (R-D2)');
      expect(inside(scopeOf('cement', _buy, 'saberCert'), find.text(' *')), findsNothing, reason: 'optional');
      expect(<String?>[_hintDrawn('saberCert'), _hintDrawn('strengthClass'), _hintDrawn('cementType')],
          <String>['اتركه فارغًا إلا إن كنت تطلب منتجًا برقم شهادة سابر بعينه', 'الرتبة التي تحتاجها، مثل 42.5N', 'الذي يناسب عملك أو تحدده مواصفة المشروع']);
    });

    Map<String, dynamic> generator(ListingOfferType offer) => stepTwoDraft('generatorSet', offer, extra: <String, dynamic>{'unit': kListingTypes['generatorSet']!.units.first, 'quantity': '5'});

    testWidgets('STEP 5 of a wish to buy a generator set: «الموديل المطلوب (اختياري)» with no example', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: generator(_buy), openOnStep: 4);
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('goods-model'), skipOffstage: false), findsOneWidget, reason: 'the box is drawn');
      expect(find.text('مثال: الرقم المكتوب على لوحة الجهاز', skipOffstage: false), findsNothing);
    });

    testWidgets('CONTROL: step 5 of a SALE of one shows «مثال: الرقم المكتوب على لوحة الجهاز»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: generator(_sale), openOnStep: 4);
      expect(find.text('مثال: الرقم المكتوب على لوحة الجهاز', skipOffstage: false), findsOneWidget, reason: 'a sale reads the plate of the device it sells');
    });
  });
}
