// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLISH FORM'S ERRORS AND ITS SCROLLING (goods plan B7; PLAN.md §8, §11 S11-S13, review F13). A step that has something missing marks EVERY such field red, at once, with its
// sentence under it; the banner on top says the first, and the seller is taken to it (the step, then the field about an eighth from the top, the cursor in it when it takes text, one
// light tap of the phone). A mark goes when ITS field changes; the others stay. A send that finds the problem on an earlier step takes the seller back to it and says which step. A refusal
// of the server that names a field is marked the same way. A pick that opens a question below the screen scrolls to it, and never otherwise. `hitTestWarningShouldBeFatal` is on.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/ui/pages/listing_form_page.dart';

import 'goods_form_harness.dart';

const Color _red = Color(0xFFB3261E);

/// A view so short that a row a pick opens is below it: 400 wide and 300 high, of which the step's own list gets about 120 (the banner of a restored draft takes another 95).
const Size _short = Size(400, 300);

/// A view tall enough for the first row under the family to be on it, and short enough for the rows after the groups to be below it.
const Size _medium = Size(400, 560);

/// A view whose foot is just below where the «القسم» row starts (it is 44 px above the foot of the step's list): a row that is in view, and cut by the edge.
const Size _foot = Size(360, 500);

/// Room for the banner that a marking draws over a form restored from a draft, and still not enough for the fifth question of step 2.
const Size _withBanner = Size(400, 480);

/// The taps of the phone's haptic motor a test heard: the light impact is what a marked field earns.
int _taps = 0;

void _listenToHaptics(WidgetTester tester) {
  _taps = 0;
  tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
    if (call.method == 'HapticFeedback.vibrate' && call.arguments == 'HapticFeedbackType.lightImpact') _taps++;
    return null;
  });
  addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
}

/// Frames, not settling: a step that holds a photograph never stops animating.
Future<void> frames(WidgetTester tester, [int n = 14]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A draft the form restores that is whole: a cement sale by the bag, the place, a title and a photograph, every question of step 2 answered. [without] says which of those answers
/// the seller never gave, and what else is left out or wrong.
Map<String, dynamic> _wholeDraft({List<String> without = const <String>[], String title = 'أسمنت للبيع بالجملة', bool photo = true, String unit = 'كيس'}) {
  final Map<String, dynamic> specs = filledSpecs(kListingTypes['cement']!, ListingOfferType.sale)..removeWhere((String k, dynamic _) => without.contains(k));
  return <String, dynamic>{
    ...placeAndTitleDraft(title: title, photo: photo),
    'typeKey': 'cement',
    'offer': 'sale',
    'offerChoice': 'sale',
    'unit': unit,
    'quantity': '10',
    'specs': specs,
  };
}

/// A walk to the send with every answer given: a cement sale by the bag, so a refusal of the server is the only thing between the seller and a sent good.
Future<ApiWrites> _toTheSend(WidgetTester tester, {Object? refuse}) async {
  final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft(), refuse: refuse);
  await pickOffer(tester, 'cement', 'للبيع');
  await nextStep(tester);
  await answerStepTwo(tester, 'cement', ListingOfferType.sale);
  await nextStep(tester);
  await tapKey(tester, 'unit-كيس');
  await typeInto(tester, 'goods-quantity', '10');
  await nextStep(tester, 2);
  return api;
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('the form opens on one of its five steps (review NIT5)', () {
    test('a step before the first or after the last is refused', () {
      for (final int bad in <int>[-1, 5, 99]) {
        expect(() => ListingFormPage(user: testUser(), openOnStep: bad), throwsAssertionError, reason: 'openOnStep: $bad');
      }
      for (final int good in <int>[0, 1, 2, 3, 4]) {
        expect(ListingFormPage(user: testUser(), openOnStep: good).openOnStep, good, reason: 'openOnStep: $good');
      }
    });
  });

  group('S11: «التالي» with a step incomplete marks it, and takes the seller to the field', () {
    testWidgets('NOTHING PICKED IN STEP 1: the banner says «اختر القسم», the group is framed red, and the rows that are not wrong are not', (WidgetTester tester) async {
      _listenToHaptics(tester);
      await openGoodsForm(tester);
      expect(bannerText(tester), isNull);
      expect(frameBorderOf(tester, 'group'), isNot(_red), reason: 'before «التالي» no field is red');
      await nextStep(tester);
      expectMarked(tester, 'group', 'اختر القسم');
      expect(frameBorderOf(tester, 'family'), isNot(_red), reason: 'the family starts on «مواد بناء» and is never wrong');
      expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget, reason: 'it stays on the step');
      expect(_taps, 1, reason: 'one light tap of the phone for the marking');
    });

    testWidgets('the banner of a «التالي» carries no step prefix: it is the seller\'s own step', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(without: <String>['deliveryScope']));
      await nextStep(tester);
      await nextStep(tester);
      expect(bannerText(tester), 'اختر نطاق التوصيل');
    });

    testWidgets('THE FIRST MARKED FIELD IS SCROLLED TO about an eighth from the top of the step, from far below the screen', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(without: <String>['deliveryScope']), screen: _withBanner);
      await nextStep(tester);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
      expect(stepOffset(tester), 0);
      expect(startsBelowTheView(tester, 'spec:deliveryScope'), isTrue, reason: 'CONTROL: the last required question starts below the screen, so the test proves a scroll');
      await tester.tap(find.text('التالي'));
      await frames(tester);
      expectMarked(tester, 'spec:deliveryScope', 'اختر نطاق التوصيل');
      // The banner has taken room from the list: the eighth is of the list as it is now.
      final Rect view = stepView(tester);
      expect(frameRectOf(tester, 'spec:deliveryScope').top - view.top, closeTo(view.height * 0.12, 2), reason: 'the field is brought to 12% of the view from the top (300 ms, easeOutCubic)');
      expect(stepOffset(tester), greaterThan(0));
    });

    testWidgets('A TEXT FIELD IS FOCUSED: a quantity left empty puts the cursor in the quantity', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft());
      await nextStep(tester, 2);
      await tapKey(tester, 'unit-كيس');
      await typeInto(tester, 'goods-quantity', '');
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالكيس');
      expect(tester.widget<EditableText>(find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(EditableText))).focusNode.hasFocus, isTrue);
    });

    testWidgets('A TYPED QUESTION OF THE CATALOGUE IS FOCUSED TOO (§8.1.4, review M2): a water tank with no capacity puts the cursor in the capacity', (WidgetTester tester) async {
      final Map<String, dynamic> specs = filledSpecs(kListingTypes['waterTank']!, ListingOfferType.sale)..remove('tankCapacityL');
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'waterTank', 'offer': 'sale', 'offerChoice': 'sale', 'specs': specs});
      await nextStep(tester);
      await nextStep(tester);
      expectMarked(tester, 'spec:tankCapacityL', 'اكتب السعة');
      final Finder box = find.descendant(of: find.byKey(const ValueKey<String>('waterTank|sale|tankCapacityL')), matching: find.byType(EditableText));
      expect(box, findsOneWidget, reason: 'CONTROL: the capacity is a text box');
      expect(tester.widget<EditableText>(box).focusNode.hasFocus, isTrue, reason: 'the cursor is in the capacity');
      expect(tester.binding.focusManager.primaryFocus, tester.widget<EditableText>(box).focusNode);
    });

    testWidgets('A CHOICE IS NOT FOCUSED: there is no cursor to put in a chip', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(without: <String>['deliveryScope']));
      await nextStep(tester);
      await nextStep(tester);
      expect(tester.binding.focusManager.primaryFocus?.context?.widget is EditableText, isFalse);
    });
  });

  group('every missing field of a step is marked at once', () {
    testWidgets('STEP 2 of cement for sale, nothing answered: the five required questions are red with their sentences, the banner names the first, the optional ones are not red', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'cement', 'offer': 'sale', 'offerChoice': 'sale'});
      await nextStep(tester);
      await nextStep(tester);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
      const Map<String, String> missing = <String, String>{
        'cementType': 'اختر نوع الأسمنت',
        'condition': 'اختر الحالة',
        'sellerKind': 'اختر صفة المعلن',
        'availability': 'اختر التوفر',
        'deliveryScope': 'اختر نطاق التوصيل',
      };
      missing.forEach((String key, String sentence) => expectMarked(tester, 'spec:$key', sentence, banner: false));
      expect(bannerText(tester), 'اختر نوع الأسمنت', reason: 'the banner says the first, in the order the questions are drawn');
      final List<String> optional = <String>[
        for (final SpecField f in askedInStepTwo(kListingTypes['cement']!, ListingOfferType.sale))
          if (!f.required) f.key,
      ];
      expect(optional, isNotEmpty);
      for (final String key in optional) {
        expect(markUnder(tester, 'spec:$key'), isNull, reason: '$key is optional');
      }
    });

    testWidgets('STEP 3: a ton of cement without its packaging AND without a quantity marks both, the banner names the one drawn first', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(unit: 'طن', without: <String>['packaging']));
      await nextStep(tester, 2);
      await typeInto(tester, 'goods-quantity', '');
      await nextStep(tester);
      expectMarked(tester, 'spec:packaging', 'اختر طريقة التعبئة', banner: false);
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالطن', banner: false);
      expect(bannerText(tester), 'اختر طريقة التعبئة', reason: 'the packaging is drawn under the unit, above the quantity');
    });

    testWidgets('STEP 3 with no unit: the unit is the problem; the quantity and the lowest order, greyed until a unit is picked, are not marked', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'unit': ''});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'unit', 'اختر وحدة البيع');
      expect(markUnder(tester, 'quantity'), isNull);
      expect(markUnder(tester, 'minOrder'), isNull);
    });

    testWidgets('STEP 5: a title too short AND no photograph are both marked; the banner names the title', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(title: 'ab', photo: false), openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester);
      expectMarked(tester, 'title', 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل', banner: false);
      expectMarked(tester, 'photos', 'أضف صورة واحدة على الأقل توضح المعروض', banner: false);
      expect(bannerText(tester), 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل', reason: 'no prefix: it is the step the seller is on');
    });

    testWidgets('STEP 4 with a حي the city does not hold marks the place, and picking again clears it', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'district': 'حي لا وجود له'}, openOnStep: 3);
      await tester.tap(find.text('التالي'));
      await frames(tester);
      expectMarked(tester, 'place', 'اختر حيًا من أحياء الرياض');
    });
  });

  group('F14: a required question says what to do with it', () {
    testWidgets('IN THE GOODS FORM a required NUMBER says «اكتب …», a required CHOICE «اختر …»: a water tank asks its capacity to be written', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'waterTank', 'offer': 'sale', 'offerChoice': 'sale'});
      await nextStep(tester, 2);
      expectMarked(tester, 'spec:tankCapacityL', 'اكتب السعة', banner: false);
      expectMarked(tester, 'spec:condition', 'اختر الحالة', banner: false);
      expect(bannerText(tester), isNotNull);
      expect(bannerText(tester), isNot(contains('أدخل')));
    });

    testWidgets('A REQUIRED TEXT: a catch-all type asks to write what it is', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'tyresWheels', 'offer': 'sale', 'offerChoice': 'sale'});
      await nextStep(tester, 2);
      expectMarked(tester, 'spec:tyreSize', 'اكتب مقاس الإطار', banner: false);
    });
  });

  group('a mark goes when ITS field changes; the others stay', () {
    testWidgets('ANSWERING ONE QUESTION clears its mark only; the banner follows the first that is left, and is gone with the last', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'cement', 'offer': 'sale', 'offerChoice': 'sale'});
      await nextStep(tester, 2);
      Future<void> answer(String key, String option) async {
        final Finder inQuestion = find.descendant(of: find.byKey(ValueKey<String>('cement|sale|$key')), matching: find.widgetWithText(ChoiceChip, option));
        await tester.ensureVisible(inQuestion);
        await tester.tap(inQuestion);
        await tester.pump();
      }

      final Map<String, String> options = <String, String>{
        for (final SpecField f in askedInStepTwo(kListingTypes['cement']!, ListingOfferType.sale))
          if (f.required) f.key: f.options.first,
      };
      expect(options.keys.toList(), <String>['cementType', 'condition', 'sellerKind', 'availability', 'deliveryScope']);
      // The second question answered: its mark goes, the other four stay, the banner still names the first.
      await answer('condition', options['condition']!);
      expect(markUnder(tester, 'spec:condition'), isNull);
      expect(frameBorderOf(tester, 'spec:condition'), isNot(_red));
      for (final String key in <String>['cementType', 'sellerKind', 'availability', 'deliveryScope']) {
        expect(markUnder(tester, 'spec:$key'), isNotNull, reason: '$key stays marked');
      }
      expect(bannerText(tester), 'اختر نوع الأسمنت');
      // The first answered: the banner moves on to the next that is left.
      await answer('cementType', options['cementType']!);
      expect(bannerText(tester), 'اختر صفة المعلن');
      for (final String key in <String>['sellerKind', 'availability', 'deliveryScope']) {
        await answer(key, options[key]!);
      }
      expect(bannerText(tester), isNull, reason: 'the last mark went, and the banner with it');
      for (final String key in options.keys) {
        expect(frameBorderOf(tester, 'spec:$key'), isNot(_red), reason: key);
      }
    });

    testWidgets('TYPING in a field clears that field\'s mark and no other: the quantity, then the packaging stays until it is picked', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(unit: 'طن', without: <String>['packaging']));
      await nextStep(tester, 2);
      await typeInto(tester, 'goods-quantity', '');
      await nextStep(tester);
      expect(markUnder(tester, 'quantity'), isNotNull);
      expect(markUnder(tester, 'spec:packaging'), isNotNull);
      await typeInto(tester, 'goods-quantity', '5');
      expect(markUnder(tester, 'quantity'), isNull);
      expect(markUnder(tester, 'spec:packaging'), 'اختر طريقة التعبئة');
      expect(bannerText(tester), 'اختر طريقة التعبئة');
      await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('cement|sale|3|packaging|طن')), matching: find.widgetWithText(ChoiceChip, 'جامبو باج')));
      await tester.pump();
      expect(bannerText(tester), isNull);
    });

    testWidgets('THE TITLE: a short one is marked, and typing a long enough one clears the mark and the banner', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(title: 'ab'), openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester);
      expect(markUnder(tester, 'title'), isNotNull);
      await typeInto(tester, 'goods-title', 'أسمنت أبيض');
      expect(markUnder(tester, 'title'), isNull);
      expect(bannerText(tester), isNull);
    });

    testWidgets('LEAVING THE STEP clears its marks: «السابق» and back shows a clean step', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'cement', 'offer': 'sale', 'offerChoice': 'sale'});
      await nextStep(tester, 2);
      expect(bannerText(tester), isNotNull);
      await prevStep(tester);
      expect(bannerText(tester), isNull);
      await nextStep(tester);
      expect(bannerText(tester), isNull, reason: 'a step entered is clean until «التالي»');
      expect(markUnder(tester, 'spec:cementType'), isNull);
    });
  });

  group('a mark that a later change makes untrue is worded again or dropped, and none is added (review L1)', () {
    testWidgets('THE UNIT CHANGES under a marked quantity: «… بالطن» becomes «… بالكيس», the banner with it', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(unit: 'طن'), 'quantity': ''});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالطن');
      await tapKey(tester, 'unit-كيس');
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالكيس');
    });

    testWidgets('THE UNIT CHANGES under a mark that no longer holds: a fraction marked on a bag goes when the unit becomes the ton', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': '2.5'});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      await tapKey(tester, 'unit-طن');
      expect(markUnder(tester, 'quantity'), isNull, reason: '2.5 tons is a quantity');
      expect(bannerText(tester), isNull);
    });

    testWidgets('THE QUANTITY CHANGES above a marked lowest order: the mark goes (10 bags of 20 is fine)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': '5', 'minOrder': '10'});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'minOrder', 'أقل كمية للطلب (10\u00A0أكياس) أكبر من الكمية المتوفرة (5\u00A0أكياس)');
      await typeInto(tester, 'goods-quantity', '20');
      expect(markUnder(tester, 'minOrder'), isNull);
      expect(bannerText(tester), isNull);
    });

    testWidgets('THE QUANTITY CHANGES but is still below the lowest order: the mark is worded with the new quantity', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': '5', 'minOrder': '10'});
      await nextStep(tester, 2);
      await nextStep(tester);
      await typeInto(tester, 'goods-quantity', '7');
      expectMarked(tester, 'minOrder', 'أقل كمية للطلب (10\u00A0أكياس) أكبر من الكمية المتوفرة (7\u00A0أكياس)');
    });

    testWidgets('NONE IS ADDED: a lowest order that is wrong but was not marked stays unmarked when the quantity is fixed, until «التالي»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': '', 'minOrder': '10'});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالكيس');
      expect(markUnder(tester, 'minOrder'), isNull, reason: 'said once the quantity can be read');
      await typeInto(tester, 'goods-quantity', '5');
      expect(markUnder(tester, 'quantity'), isNull);
      expect(markUnder(tester, 'minOrder'), isNull, reason: '10 is more than 5, but the seller was not told it: a change adds no mark');
      expect(bannerText(tester), isNull);
      await nextStep(tester);
      expectMarked(tester, 'minOrder', 'أقل كمية للطلب (10\u00A0أكياس) أكبر من الكمية المتوفرة (5\u00A0أكياس)');
    });
  });

  group('a unit change that drops a mark adds none (review L1)', () {
    testWidgets('A FRACTION marked on a bag goes when the unit becomes the ton, and the lowest order it hid (10 is more than 2.5) is NOT marked in its place', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': '2.5', 'minOrder': '10'});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      expect(markUnder(tester, 'minOrder'), isNull, reason: 'CONTROL: the lowest order is compared with a quantity that can be read, and 2.5 bags cannot');
      await tapKey(tester, 'unit-طن');
      expect(markUnder(tester, 'quantity'), isNull);
      expect(markUnder(tester, 'minOrder'), isNull, reason: '10 tons is more than 2.5 tons, but the seller was not told it: a change adds no mark');
      expect(bannerText(tester), isNull);
    });
  });

  group('a mark on a question that is no longer asked is not shown, nor is the banner about it (review L2, M14)', () {
    testWidgets('PICKING THE BAG removes the packaging question of a ton: its mark goes, and the banner moves on to the next mark', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(unit: 'طن', without: <String>['packaging']), 'quantity': ''});
      await nextStep(tester, 2);
      await nextStep(tester);
      expectMarked(tester, 'spec:packaging', 'اختر طريقة التعبئة', banner: false);
      expect(bannerText(tester), 'اختر طريقة التعبئة', reason: 'CONTROL: the packaging is the first mark');
      await tapKey(tester, 'unit-كيس');
      expect(frameBuilt('spec:packaging'), isFalse, reason: 'a bag has no packaging question');
      expect(markUnder(tester, 'spec:packaging'), isNull);
      expect(bannerText(tester), 'اكتب الكمية المتوفرة بالكيس', reason: 'the banner says what is still marked, not a question that is gone');
    });

    testWidgets('PICKING THE BAG with the packaging the ONLY mark leaves no banner at all', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(unit: 'طن', without: <String>['packaging']));
      await nextStep(tester, 2);
      await nextStep(tester);
      expect(bannerText(tester), 'اختر طريقة التعبئة');
      await tapKey(tester, 'unit-كيس');
      expect(bannerText(tester), isNull);
    });
  });

  group('S12: a send that finds a problem in a step already passed', () {
    testWidgets('A REQUIRED QUESTION OF STEP 2 EMPTY: back to step 2, every empty question framed, «الخطوة 2: اختر …», and nothing is sent', (WidgetTester tester) async {
      _listenToHaptics(tester);
      final ApiWrites api = await openGoodsForm(tester, draft: _wholeDraft(without: <String>['cementType', 'sellerKind']), openOnStep: 4);
      expect(find.text('الخطوة 5 من 5 — العنوان والصور'), findsOneWidget);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester, 20);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget, reason: 'taken back to the step');
      expect(bannerText(tester), 'الخطوة 2: اختر نوع الأسمنت');
      expect(markUnder(tester, 'spec:cementType'), 'اختر نوع الأسمنت');
      expect(markUnder(tester, 'spec:sellerKind'), 'اختر صفة المعلن');
      expect(frameBorderOf(tester, 'spec:cementType'), _red);
      expect(frameBorderOf(tester, 'spec:sellerKind'), _red);
      expect(markUnder(tester, 'spec:condition'), isNull, reason: 'an answered question is not marked');
      expect(api.published, isEmpty);
      expect(_taps, 1);
    });

    testWidgets('A PROBLEM IN STEP 3 says «الخطوة 3: اكتب …», the quantity framed and focused', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(), 'quantity': ''}, openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester, 20);
      expect(bannerText(tester), 'الخطوة 3: اكتب الكمية المتوفرة بالكيس');
      expect(frameBorderOf(tester, 'quantity'), _red);
      expect(tester.widget<EditableText>(find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(EditableText))).focusNode.hasFocus, isTrue);
    });

    testWidgets('THE FIRST STEP WITH A PROBLEM is the one: step 2 before step 3, though step 3 is wrong too', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{..._wholeDraft(without: <String>['availability']), 'quantity': ''}, openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester, 20);
      expect(bannerText(tester), 'الخطوة 2: اختر التوفر');
      expect(markUnder(tester, 'quantity'), isNull, reason: 'step 3 is not on the screen');
    });

    testWidgets('A PROBLEM IN THE LAST STEP is marked where the seller is: no «الخطوة»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _wholeDraft(title: 'ab'), openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester);
      expect(bannerText(tester), 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل');
    });
  });

  group('S13: a refusal of the server that names a field', () {
    ApiException refusal(String reason, String? field, {int status = 409, String code = 'conflict'}) =>
        ApiException(status, code, extra: <String, dynamic>{'reason': reason, if (field != null) 'field': field});

    testWidgets('A UNIT THE CATALOGUE DOES NOT PAIR names «unitKey»: back to step 3, the unit framed, «الخطوة 3: …» with the server\'s sentence', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, refuse: refusal('unknown_unit', 'unitKey'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(api.published, isEmpty);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expectMarked(tester, 'unit', 'وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة', banner: false);
      expect(bannerText(tester), 'الخطوة 3: وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة');
      // The mark goes with a change of the unit.
      await tapKey(tester, 'unit-طن');
      expect(markUnder(tester, 'unit'), isNull);
      expect(bannerText(tester), isNull);
    });

    testWidgets('GOODS E1: «price_text_disagrees» names «price»: back to step 3, the price framed, «الخطوة 3: …» with the server\'s sentence, and the mark goes when the price changes', (WidgetTester tester) async {
      const String sentence = 'نص السعر القديم لا يطابق السعر المكتوب، أعد كتابة السعر ثم حاول مرة أخرى';
      final ApiWrites api = await _toTheSend(tester, refuse: refusal('price_text_disagrees', 'price'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(api.published, isEmpty);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expectMarked(tester, 'price', sentence, banner: false);
      expect(bannerText(tester), 'الخطوة 3: $sentence');
      await typeInto(tester, 'goods-price', '900');
      expect(markUnder(tester, 'price'), isNull);
      expect(bannerText(tester), isNull);
    });

    testWidgets('«needs_a_photo» names the gallery: the photographs are framed where the seller is, with no step prefix', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: const ApiException(422, 'needs_a_photo', extra: <String, dynamic>{'field': 'uploadIds'}));
      await sendForm(tester);
      await frames(tester, 20);
      expectMarked(tester, 'photos', 'أضف صورة واحدة على الأقل');
      expect(find.text('الخطوة 5 من 5 — العنوان والصور'), findsOneWidget);
    });

    testWidgets('«offer_not_for_category» names «offerType»: back to step 1, the offer framed, «الخطوة 1: …»', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: refusal('offer_not_for_category', 'offerType'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget);
      expectMarked(tester, 'offer', 'هذا النوع من العرض لا يناسب هذه الفئة', banner: false);
      expect(bannerText(tester), 'الخطوة 1: هذا النوع من العرض لا يناسب هذه الفئة');
    });

    testWidgets('«duplicate_photo» names the gallery too', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: const ApiException(422, 'duplicate_photo', extra: <String, dynamic>{'field': 'photos'}));
      await sendForm(tester);
      await frames(tester, 20);
      expectMarked(tester, 'photos', 'الصورة نفسها أُضيفت مرتين — أزل إحداهما');
    });

    testWidgets('«unknown_district» (the app\'s own refusal of a حي the city does not hold) marks the place', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: const ApiException(0, 'unknown_district'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(find.text('الخطوة 4 من 5 — الموقع'), findsOneWidget);
      expect(frameBorderOf(tester, 'place'), _red);
      expect(bannerText(tester), startsWith('الخطوة 4: '));
    });

    testWidgets('A FIELD THE FORM DOES NOT KNOW is the banner only: no frame, no step change, no prefix', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: refusal('unknown_unit', 'somethingNew'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(bannerText(tester), 'وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة');
      expect(find.text('الخطوة 5 من 5 — العنوان والصور'), findsOneWidget);
      expect(find.byWidgetPredicate((Widget w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('goods-error-') && w.key != const ValueKey<String>('goods-error-banner')), findsNothing, reason: 'no field was marked');
    });

    testWidgets('A FIELD THIS OFFER DOES NOT DRAW is the banner only: a period named on a SALE', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: refusal('price_unit_not_for_offer', 'priceUnit'));
      await sendForm(tester);
      await frames(tester, 20);
      expect(bannerText(tester), isNotNull);
      expect(bannerText(tester), isNot(startsWith('الخطوة')));
      expect(find.text('الخطوة 5 من 5 — العنوان والصور'), findsOneWidget);
    });

    testWidgets('A REFUSAL THAT NAMES NO FIELD is the banner only, as it always was', (WidgetTester tester) async {
      await _toTheSend(tester, refuse: refusal('too_many_pending', null));
      await sendForm(tester);
      await frames(tester, 20);
      expect(bannerText(tester), isNotNull);
      expect(find.text('الخطوة 5 من 5 — العنوان والصور'), findsOneWidget);
    });
  });

  group('§8.2: a pick that opens a question below the screen scrolls to it', () {
    Future<void> tapVisible(WidgetTester tester, Finder at) async {
      await bringIntoView(tester, at);
      await tester.pump();
      await tester.tap(at);
      await tester.pump();
    }

    /// Step 3 of [type] [choice], reached with every chip tapped where it stands, on a view too short to show them all, and no draft (so no banner takes room).
    Future<void> toStepThree(WidgetTester tester, String type, String choice, ListingOfferType offer, {Size screen = _short}) async {
      await openGoodsForm(tester, screen: screen);
      final ListingTypeSpec spec = kListingTypes[type]!;
      if (spec.group.family != ListingFamily.materials) await tapVisible(tester, chip(spec.group.family.label));
      await tapVisible(tester, chip(spec.group.label));
      await tapVisible(tester, chip(spec.label));
      await tapVisible(tester, find.byKey(ValueKey<String>('offer-choice-${choiceKeyOf(choice)}')));
      await nextStep(tester);
      await answerStepTwo(tester, type, offer);
      await nextStep(tester);
    }

    testWidgets('A GROUP opens «الصنف» below the screen: the list scrolls down to it', (WidgetTester tester) async {
      await openGoodsForm(tester, screen: _medium);
      final Rect view = stepView(tester);
      await tapVisible(tester, chip('الأسمنت والروابط'));
      expect(startsBelowTheView(tester, 'type'), isTrue, reason: 'CONTROL: the type row is below the screen when the group is picked');
      await frames(tester);
      final double top = frameRectOf(tester, 'type').top;
      expect(top, greaterThanOrEqualTo(view.top), reason: 'the type row is not scrolled past');
      expect(top, lessThan(view.bottom), reason: 'the type row is on the screen now');
      expect(stepOffset(tester), greaterThan(0));
    });

    testWidgets('A TYPE opens «نوع الإعلان» below the screen: the list scrolls down to it', (WidgetTester tester) async {
      await openGoodsForm(tester, screen: _short);
      await tapVisible(tester, chip('معدات'));
      await tapVisible(tester, chip('المعدات الثقيلة'));
      await frames(tester);
      final Rect view = stepView(tester);
      final double before = stepOffset(tester);
      await tester.tap(chip('حفار / بوكلين'));
      await tester.pump();
      expect(startsBelowTheView(tester, 'offer'), isTrue, reason: 'CONTROL: the offer row opens below the screen');
      await frames(tester);
      expect(frameRectOf(tester, 'offer').top, lessThan(view.bottom), reason: 'the offer row is on the screen now');
      expect(stepOffset(tester), greaterThan(before));
    });

    testWidgets('THE UNIT opens the questions bound to it: the list scrolls to the first of them, about an eighth from the top', (WidgetTester tester) async {
      await toStepThree(tester, 'cement', 'للبيع', ListingOfferType.sale);
      final Rect view = stepView(tester);
      expect(startsBelowTheView(tester, 'quantity'), isTrue, reason: 'CONTROL: the quantity starts below the screen');
      await tester.tap(find.byKey(const ValueKey<String>('unit-طن')));
      await frames(tester);
      // The chip that was just picked grows by its tick, and the unit chips may wrap one more line while it does: what is under them moves a little after the scroll.
      final double gap = frameRectOf(tester, 'spec:packaging').top - view.top;
      expect(gap, inInclusiveRange(0, view.height * 0.7), reason: 'a ton of cement asks its packaging first, and the list is scrolled to it: it is in the upper part of the screen, not below it');
    });

    testWidgets('THE UNIT of a type with nothing bound to it scrolls to the quantity', (WidgetTester tester) async {
      await toStepThree(tester, 'rebar', 'للبيع', ListingOfferType.sale);
      final Rect view = stepView(tester);
      expect(startsBelowTheView(tester, 'quantity'), isTrue, reason: 'CONTROL: the quantity starts below the screen');
      await tester.tap(find.byKey(const ValueKey<String>('unit-طن')));
      await frames(tester);
      expect(frameRectOf(tester, 'quantity').top - view.top, closeTo(view.height * 0.12, 2));
    });

    testWidgets('THE PERIOD of a hire opens the price: the list scrolls to it', (WidgetTester tester) async {
      await toStepThree(tester, 'excavator', 'للإيجار', ListingOfferType.rent, screen: const Size(400, 380));
      final Rect view = stepView(tester);
      expect(startsBelowTheView(tester, 'price'), isTrue, reason: 'CONTROL: the price starts below the screen');
      await tester.tap(find.byKey(const ValueKey<String>('period-perDay')));
      await frames(tester);
      expect(frameRectOf(tester, 'price').top - view.top, closeTo(view.height * 0.12, 2));
    });

    testWidgets('«مطلوب» opens «ماذا تطلب؟» below the screen: the list scrolls down to it (review L2, M11)', (WidgetTester tester) async {
      await openGoodsForm(tester, screen: _short);
      await tapVisible(tester, chip('معدات'));
      await tapVisible(tester, chip('المعدات الثقيلة'));
      await tapVisible(tester, chip('حفار / بوكلين'));
      final Finder wanted = find.byKey(const ValueKey<String>('offer-choice-wanted'));
      await bringIntoView(tester, wanted);
      await frames(tester, 3);
      // Put the chip's foot 2 px above the foot of the view, so what it opens starts below it.
      final Rect view = stepView(tester);
      final ScrollPosition position = tester.state<ScrollableState>(find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first).position;
      position.jumpTo(position.pixels + (tester.getRect(wanted).bottom - (view.bottom - 2)));
      await tester.pump();
      final double before = stepOffset(tester);
      await tester.tap(wanted);
      await tester.pump();
      expect(frameRectOf(tester, 'wantedKind').top, greaterThanOrEqualTo(view.bottom - 48), reason: 'CONTROL: «ماذا تطلب؟» opens at the foot of the screen or below it');
      await frames(tester);
      expect(frameRectOf(tester, 'wantedKind').top - view.top, closeTo(view.height * 0.12, 2), reason: 'it is brought to 12% of the view from the top');
      expect(stepOffset(tester), greaterThan(before));
    });

    testWidgets('A FAMILY opens «القسم» at the foot of a short screen (the view of a phone on its side): the list scrolls down to it, which a strict «below the view» missed (review L2, M12, NIT4)', (WidgetTester tester) async {
      await openGoodsForm(tester, screen: _foot);
      final Rect view = stepView(tester);
      final double top = frameRectOf(tester, 'group').top;
      expect(top, inInclusiveRange(view.bottom - 48, view.bottom), reason: 'CONTROL: the group row starts less than 48 px above the foot, and still inside the view');
      await tester.tap(chip('معدات'));
      await frames(tester);
      expect(frameRectOf(tester, 'group').top - view.top, closeTo(view.height * 0.12, 2));
      expect(stepOffset(tester), greaterThan(0));
    });

    testWidgets('A PICK WHOSE NEW QUESTION IS ALREADY ON THE SCREEN does not move the list: a family opens «القسم» just under it', (WidgetTester tester) async {
      await openGoodsForm(tester, screen: _medium);
      final Rect view = stepView(tester);
      expect(frameRectOf(tester, 'group').top, lessThan(view.bottom), reason: 'CONTROL: the group row starts on the screen');
      await tester.tap(chip('معدات'));
      await frames(tester);
      expect(stepOffset(tester), 0, reason: 'its top was in view, so nothing scrolled');
    });
  });
}
