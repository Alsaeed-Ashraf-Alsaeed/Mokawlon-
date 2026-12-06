// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLISH FORM'S STEP 1 AND STEP 3, drawn, for the four modes (goods plan B4; PLAN.md §3.1, §3.3, §4, §11 S1-S8, S10, S21, S24, S25). The form is walked as a seller walks it: a chip tapped, a field typed in, «التالي», the
// send; each sentence it says is written out here from the plan. `hitTestWarningShouldBeFatal` is on, so a tap that misses its target fails the test rather than warning.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';

const ListingPriceUnit _hour = ListingPriceUnit.perHour,
    _day = ListingPriceUnit.perDay,
    _week = ListingPriceUnit.perWeek,
    _month = ListingPriceUnit.perMonth,
    _six = ListingPriceUnit.perSixMonths,
    _year = ListingPriceUnit.perYear;

/// The six periods' chips, in the order they are drawn, and what each is.
const Map<String, ListingPriceUnit> _periodChips = <String, ListingPriceUnit>{
  'بالساعة': _hour,
  'باليوم': _day,
  'بالأسبوع': _week,
  'بالشهر': _month,
  'لستة أشهر': _six,
  'بالسنة': _year,
};

/// The form on step 3, reached by chips: a draft that holds the place, the title and a photograph is restored, and the offer, the answers of step 2 are given by the seller.
Future<void> _toStepThree(WidgetTester tester, String type, String choice, {String? wantedKind, ListingOfferType? offer}) async {
  await openGoodsForm(tester, draft: placeAndTitleDraft());
  await pickOffer(tester, type, choice, wantedKind: wantedKind);
  await nextStep(tester);
  await answerStepTwo(tester, type, offer ?? _offerOf(choice, wantedKind));
  await nextStep(tester);
}

ListingOfferType _offerOf(String choice, String? wantedKind) {
  if (choice == 'للبيع') return ListingOfferType.sale;
  if (choice == 'للإيجار') return ListingOfferType.rent;
  return wantedKind == 'wantedRent' ? ListingOfferType.wantedRent : ListingOfferType.wantedBuy;
}

Finder _header(String title) => find.text('الخطوة 3 من 5 — $title');

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    // A tap that misses its target only WARNS by default, and the test goes on as if it had landed.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('step 1: three chips for what a type has (§3.1)', () {
    testWidgets('CEMENT is never hired: «للبيع» and «مطلوب», and the offer line says why there are two', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'الأسمنت والروابط');
      await tapChip(tester, 'أسمنت');
      expect(find.byKey(const ValueKey<String>('offer-choice-sale')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('offer-choice-wanted')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('offer-choice-rent')), findsNothing);
      for (final String old in <String>['تصفية', 'مبادلة', 'إيجار يومي', 'إيجار أسبوعي', 'إيجار شهري', 'إيجار مع مشغّل', 'مطلوب للشراء', 'مطلوب للإيجار']) {
        expect(chip(old), findsNothing, reason: old);
      }
      expect(find.text('نوع الإعلان'), findsOneWidget);
      expect(find.text('للبيع: تعرض ما تملكه للبيع. مطلوب: تبحث عمّن يبيعك ما تحتاجه. هذا الصنف لا يُعرض للإيجار.'), findsOneWidget);
    });

    testWidgets('AN EXCAVATOR is hired: three chips, and the offer line explains each', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'معدات');
      await tapChip(tester, 'المعدات الثقيلة');
      await tapChip(tester, 'حفار / بوكلين');
      for (final String c in <String>['sale', 'rent', 'wanted']) {
        expect(find.byKey(ValueKey<String>('offer-choice-$c')), findsOneWidget, reason: c);
      }
      expect(chip('للبيع'), findsOneWidget);
      expect(chip('للإيجار'), findsOneWidget);
      expect(chip('مطلوب'), findsOneWidget);
      expect(find.text('للبيع: تبيع ما تملك. للإيجار: تؤجّره بسعر لكل مدة. مطلوب: تبحث عمّن يبيعك أو يؤجّرك'), findsOneWidget);
    });

    testWidgets('THE HINTS under the family, the group, the type and the offer are the plan\'s', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'الأسمنت والروابط');
      await tapChip(tester, 'أسمنت');
      expect(find.text('اختر ما ينطبق على ما تعرضه: مواد بناء، أو معدة، أو عدة وأداة، أو قطعة غيار'), findsOneWidget);
      expect(find.text('القسم يحدد أين يظهر إعلانك في السوق'), findsOneWidget);
      expect(find.text('اختر الأقرب لما تعرضه، فالأسئلة التالية تتغير حسبه'), findsOneWidget);
    });

    testWidgets('«مطلوب» after a type that is hired asks «ماذا تطلب؟» with «شراء» and «استئجار», and says what a wish is', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'معدات');
      await tapChip(tester, 'المعدات الثقيلة');
      await tapChip(tester, 'حفار / بوكلين');
      expect(find.text('ماذا تطلب؟'), findsNothing, reason: 'not before «مطلوب»');
      await tapKey(tester, 'offer-choice-wanted');
      expect(find.text('ماذا تطلب؟'), findsOneWidget);
      expect(find.text('الشراء يُسعَّر بالوحدة، والاستئجار يُسعَّر بالمدة'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('wanted-kind-wantedBuy')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('wanted-kind-wantedRent')), findsOneWidget);
      expect(chip('شراء'), findsOneWidget);
      expect(chip('استئجار'), findsOneWidget);
      expect(find.text('إعلان «مطلوب» يصف ما تبحث عنه، والميزانية فيه اختيارية'), findsOneWidget);
    });

    testWidgets('«مطلوب» after a type that is never hired is a line, «مطلوب للشراء», instead of two chips (S6)', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'الأسمنت والروابط');
      await tapChip(tester, 'أسمنت');
      await tapKey(tester, 'offer-choice-wanted');
      expect(find.byKey(const ValueKey<String>('wanted-buy-only')), findsOneWidget);
      expect(find.text('مطلوب للشراء'), findsOneWidget);
      expect(chip('شراء'), findsNothing);
      expect(chip('استئجار'), findsNothing);
      expect(find.text('إعلان «مطلوب» يصف ما تبحث عنه، والميزانية فيه اختيارية'), findsOneWidget);
      // The wish is known without a second answer: «التالي» goes on.
      await nextStep(tester);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
    });

    testWidgets('A TOWER CRANE can be wished for bought AND hired (S7, F2)', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await tapChip(tester, 'معدات');
      await tapChip(tester, 'الرافعات والمنصات');
      await tapChip(tester, 'تاور كرين');
      await tapKey(tester, 'offer-choice-wanted');
      expect(chip('شراء'), findsOneWidget);
      expect(chip('استئجار'), findsOneWidget);
    });

    testWidgets('M1: «مطلوب» PICKED ON A TYPE THAT IS HIRED, THE WAY OF WANTING NOT ANSWERED, THEN A TYPE THAT NEVER IS: its one way is picked, «التالي» goes on, and a wish to buy is sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await tapChip(tester, ListingGroup.binders.label);
      // «أخرى» is a group and a type: the type's chip is the one drawn last. It is hired, so «مطلوب» asks «ماذا تطلب؟».
      await tester.tap(find.widgetWithText(ChoiceChip, 'أخرى').last);
      await tester.pump();
      expect(kListingTypes['otherBinders']!.offerTypes, contains(ListingOfferType.rent));
      await tapKey(tester, 'offer-choice-wanted');
      expect(find.text('ماذا تطلب؟'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('wanted-kind-wantedBuy')), findsOneWidget);
      // Now cement, which is never hired, with nothing answered: the line takes the place of the chips, and the wish is known.
      await tapChip(tester, 'أسمنت');
      expect(find.byKey(const ValueKey<String>('wanted-buy-only')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('wanted-kind-wantedBuy')), findsNothing);
      await nextStep(tester);
      expect(find.text('اختر ما تطلبه: شراء أو استئجار'), findsNothing, reason: 'there is no chip to tap for it');
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
      await answerStepTwo(tester, 'cement', ListingOfferType.wantedBuy);
      await nextStep(tester);
      await tapKey(tester, 'unit-كيس');
      await typeInto(tester, 'goods-quantity', '40');
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.offerType, sent.category, sent.unit, sent.quantity], <Object>[ListingOfferType.wantedBuy, 'cement', 'كيس', 40]);
    });

    testWidgets('M1 CONTROL: «مطلوب» ON A TYPE THAT IS HIRED, then ANOTHER type that is hired, still asks «ماذا تطلب؟» and refuses «التالي» until it is answered', (WidgetTester tester) async {
      await openGoodsForm(tester);
      final ListingGroup group = kListingTypes['excavator']!.group;
      final ListingTypeSpec other = kListingTypes.values.firstWhere((ListingTypeSpec t) => t.group == group && t.key != 'excavator' && t.offerTypes.contains(ListingOfferType.rent));
      await tapChip(tester, group.family.label);
      await tapChip(tester, group.label);
      await tapChip(tester, kListingTypes['excavator']!.label);
      await tapKey(tester, 'offer-choice-wanted');
      await tapChip(tester, other.label);
      expect(find.text('ماذا تطلب؟'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('wanted-buy-only')), findsNothing);
      await nextStep(tester);
      expectMarked(tester, 'wantedKind', 'اختر ما تطلبه: شراء أو استئجار');
      expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget);
      // A way picked on the first type survives a switch to another that is hired (the offer is still one it has).
      await tapKey(tester, 'wanted-kind-wantedRent');
      await tapChip(tester, kListingTypes['excavator']!.label);
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('wanted-kind-wantedRent'))).selected, isTrue);
    });

    testWidgets('«التالي» WITH NOTHING PICKED says what is missing, in order: the group, the type, the offer, the way of wanting', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await nextStep(tester);
      expectMarked(tester, 'group', 'اختر القسم');
      await tapChip(tester, 'الأسمنت والروابط');
      await nextStep(tester);
      expectMarked(tester, 'type', 'اختر الصنف');
      await tapChip(tester, 'أسمنت');
      await nextStep(tester);
      expectMarked(tester, 'offer', 'اختر نوع الإعلان: للبيع أو للإيجار أو مطلوب');
      // A type that is hired, «مطلوب» picked and no way of wanting.
      await tapChip(tester, 'معدات');
      await tapChip(tester, 'المعدات الثقيلة');
      await tapChip(tester, 'حفار / بوكلين');
      await tapKey(tester, 'offer-choice-wanted');
      await nextStep(tester);
      expectMarked(tester, 'wantedKind', 'اختر ما تطلبه: شراء أو استئجار');
      await tapKey(tester, 'wanted-kind-wantedRent');
      await nextStep(tester);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
    });

    testWidgets('CLEARING (§3.1): the offer clears the answers, the unit, the quantity and the price; a new type keeps the unit only if it sells in it', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '200');
      await typeInto(tester, 'goods-price', '900');
      // Back to step 1 and a change of offer: «مطلوب».
      await prevStep(tester, 2);
      await tapKey(tester, 'offer-choice-wanted');
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', ListingOfferType.wantedBuy);
      await nextStep(tester);
      expect(_header('الكمية والميزانية'), findsOneWidget);
      expect(chipSelected(tester, 'بالطن'), isFalse, reason: 'the unit went with the offer');
      expect(textOf(tester, 'goods-quantity'), '');
      expect(textOf(tester, 'goods-price'), '');
    });

    testWidgets('A NEW TYPE OF THE SAME GROUP KEEPS THE OFFER, and the unit only if it sells in it', (WidgetTester tester) async {
      await _toStepThree(tester, 'rebar', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await prevStep(tester, 2);
      // Steel sections are sold by the ton too: the offer stays picked, and the unit stays.
      await tapChip(tester, 'مقاطع ومسطحات حديد');
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-sale'))).selected, isTrue);
      await nextStep(tester);
      await answerStepTwo(tester, 'steelSections', ListingOfferType.sale);
      await nextStep(tester);
      expect(chipSelected(tester, 'بالطن'), isTrue);
      // Wire mesh is not: the unit goes, and the fields wait for one.
      await prevStep(tester, 2);
      await tapChip(tester, 'شبك حديد (حصيرة)');
      await nextStep(tester);
      await answerStepTwo(tester, 'wireMesh', ListingOfferType.sale);
      await nextStep(tester);
      expect(chipDrawn('بالطن'), isFalse);
      for (final String unit in <String>['بالقطعة', 'بالمتر المربع', 'بالطبلية']) {
        expect(chipSelected(tester, unit), isFalse, reason: unit);
      }
      expect(fieldEnabled(tester, 'goods-quantity'), isFalse);
    });

    testWidgets('A NEW GROUP CLEARS THE TYPE AND THE OFFER with it (§3.1)', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await prevStep(tester, 2);
      await tapChip(tester, 'الحديد والمعادن');
      expect(find.byKey(const ValueKey<String>('offer-choice-sale')), findsNothing);
      await nextStep(tester);
      expectMarked(tester, 'type', 'اختر الصنف');
    });
  });

  group('step 3 for a sale (§3.3, S1, S2, S5, S10, S24, S25)', () {
    testWidgets('S1: PICKING «طن» draws «طن» at once in the quantity, the lowest order and the price, which were greyed with «اختر وحدة البيع أولًا، ثم اكتب الكمية والسعر» until then', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      expect(_header('الكمية والسعر'), findsOneWidget);
      // Before a unit: greyed, and the sentence says what to do; nothing is drawn as a unit yet.
      for (final String key in <String>['goods-quantity', 'goods-min-order', 'goods-price']) {
        expect(fieldEnabled(tester, key), isFalse, reason: key);
        expect(pillIn(tester, key), isNull, reason: key);
      }
      expect(find.text('اختر وحدة البيع أولًا، ثم اكتب الكمية والسعر'), findsNWidgets(3));
      expect(find.text('وحدة البيع'), findsOneWidget);
      expect(find.text('الوحدة التي تُحسب بها الكمية والسعر، مثل الطن أو الكيس أو المتر المربع'), findsOneWidget);
      expect(find.text('السعر'), findsOneWidget, reason: 'nothing to be per yet');
      await tapKey(tester, 'unit-طن');
      // The pills are drawn while every field is still EMPTY.
      expect(textOf(tester, 'goods-quantity'), '');
      expect(pillIn(tester, 'goods-quantity'), 'طن');
      expect(pillIn(tester, 'goods-min-order'), 'طن');
      expect(pillIn(tester, 'goods-price'), 'ريال / طن');
      for (final String key in <String>['goods-quantity', 'goods-min-order', 'goods-price']) {
        expect(fieldEnabled(tester, key), isTrue, reason: key);
      }
      expect(find.text('اختر وحدة البيع أولًا، ثم اكتب الكمية والسعر'), findsNothing);
      // The labels and the hints follow the unit.
      expect(find.text('الكمية المتوفرة'), findsOneWidget);
      expect(find.text('اكتب عدد الأطنان المتوفرة للبيع الآن'), findsOneWidget);
      expect(find.text('أقل كمية للطلب'), findsOneWidget);
      expect(find.text('أقل عدد من الأطنان تقبل بيعه في الطلب الواحد. اتركه فارغًا إن كنت تبيع أي كمية'), findsOneWidget);
      expect(find.text('سعر الطن الواحد'), findsOneWidget);
      expect(find.text('اكتب سعر الطن الواحد بالريال، لا سعر الكمية كلها. اتركه فارغًا ليظهر «السعر عند الطلب»'), findsOneWidget);
      expect(find.text('السعر قابل للتفاوض'), findsOneWidget);
      expect(find.text('يظهر للمشتري أنك تقبل التفاوض على السعر'), findsOneWidget);
      expect(find.text('يظهر للمستأجر أنك تقبل التفاوض على السعر'), findsNothing, reason: 'the one who sees a sale\'s switch is a buyer');
      // The preview says what the card will: with no price, «السعر عند الطلب».
      expect(find.text('سيظهر في إعلانك: السعر عند الطلب'), findsOneWidget);
    });

    testWidgets('S2: «طن» → «كيس» AFTER 200 WAS TYPED: the number stays; the pill, the label, the hint, the preview and the unit-bound questions follow', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '200');
      await typeInto(tester, 'goods-price', '900');
      expect(find.text('سيظهر في إعلانك: 900 ريال / طن'), findsOneWidget);
      expect(find.text('طريقة التعبئة'), findsOneWidget, reason: 'a ton of cement asks how it is packaged');
      await tapKey(tester, 'unit-كيس');
      expect(textOf(tester, 'goods-quantity'), '200');
      expect(textOf(tester, 'goods-price'), '900');
      expect(pillIn(tester, 'goods-quantity'), 'كيس');
      expect(pillIn(tester, 'goods-price'), 'ريال / كيس');
      expect(find.text('سعر الكيس الواحد'), findsOneWidget);
      expect(find.text('اكتب عدد الأكياس المتوفرة للبيع الآن'), findsOneWidget);
      expect(find.text('سيظهر في إعلانك: 900 ريال / كيس'), findsOneWidget);
      expect(find.text('طريقة التعبئة'), findsNothing, reason: 'a bag is «كيس»: not asked');
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
    });

    testWidgets('S10: THE TOTAL HELPER shows the absurd total of a seller who typed the price of the whole lot, and only when both are typed', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '200');
      expect(find.byKey(const ValueKey<String>('price-total')), findsNothing);
      await typeInto(tester, 'goods-price', '900');
      expect(find.text('قيمة الكمية المتوفرة كلها بهذا السعر: 180,000 ريال'), findsOneWidget);
      await typeInto(tester, 'goods-price', '');
      expect(find.byKey(const ValueKey<String>('price-total')), findsNothing);
    });

    testWidgets('S5: A MACHINE for sale: «يُباع هذا الصنف بالوحدة، فاكتب عدد الوحدات المتوفرة», no unit to choose, and the quantity starts at 1', (WidgetTester tester) async {
      await _toStepThree(tester, 'excavator', 'للبيع');
      expect(find.byKey(const ValueKey<String>('fixed-unit')), findsOneWidget);
      expect(find.text('يُباع هذا الصنف بالوحدة، فاكتب عدد الوحدات المتوفرة'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('unit-وحدة')), findsNothing);
      expect(textOf(tester, 'goods-quantity'), '1');
      expect(pillIn(tester, 'goods-quantity'), 'وحدة');
      expect(pillIn(tester, 'goods-price'), 'ريال / وحدة');
      expect(find.text('سعر الوحدة الواحدة'), findsOneWidget);
      expect(fieldEnabled(tester, 'goods-quantity'), isTrue);
    });

    testWidgets('READY-MIX is sold in one unit too, the cubic metre, and its quantity starts at 1; its second minimum is gone from step 2', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'readyMixConcrete', 'للبيع');
      await nextStep(tester);
      expect(find.text('أقل كمية للصبة'), findsNothing);
      await answerStepTwo(tester, 'readyMixConcrete', ListingOfferType.sale);
      await nextStep(tester);
      expect(find.text('يُباع هذا الصنف بالمتر المكعب، فاكتب عدد الأمتار المكعبة المتوفرة'), findsOneWidget);
      expect(textOf(tester, 'goods-quantity'), '1');
      expect(find.text('أقل كمية للطلب'), findsOneWidget, reason: 'step 3\'s is the one minimum');
    });

    testWidgets('S25: 2.5 طن and 3.75 ريال / كيلوجرام ARE ACCEPTED; a counted unit takes no point; a fourth decimal, or a third of a price, is not typed', (WidgetTester tester) async {
      await _toStepThree(tester, 'rebar', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '2.5');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      await typeInto(tester, 'goods-quantity', '2.5555');
      expect(textOf(tester, 'goods-quantity'), '2.5', reason: 'the fourth decimal is refused: the field keeps what it had');
      await typeInto(tester, 'goods-quantity', '2.555');
      expect(textOf(tester, 'goods-quantity'), '2.555');
      await tapKey(tester, 'unit-كيلوجرام');
      await typeInto(tester, 'goods-price', '3.75');
      expect(textOf(tester, 'goods-price'), '3.75');
      expect(find.text('سيظهر في إعلانك: 3.75 ريال / كيلوجرام'), findsOneWidget);
      // IN-4: a third decimal of a price is KEPT and named («10.000» was «10.00»: ten riyals), and the preview waits for the mend; a 4th decimal after an all-digit tail is still refused.
      await typeInto(tester, 'goods-price', '3.756');
      expect(textOf(tester, 'goods-price'), '3.756', reason: 'halalas: two decimals; a third is named, never cut');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-marks-price'))).data, 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف');
      expect(find.byKey(const ValueKey<String>('price-preview')), findsNothing, reason: 'the preview waits while the price is named');
      await typeInto(tester, 'goods-price', '3.7565');
      expect(textOf(tester, 'goods-price'), '3.756', reason: 'a 4th decimal after an all-digit tail is refused: the field keeps what it had');
      await typeInto(tester, 'goods-price', '3.75');
      expect(find.text('سيظهر في إعلانك: 3.75 ريال / كيلوجرام'), findsOneWidget, reason: 'mended, the preview is back');
      // A counted unit: whole numbers only. IN-3 (R32): a point typed or pasted into its box is KEPT and NAMED under it, no longer refused (the box refused it without a word and the next digit
      // landed after it: «2.5» was 25); the gate refuses the fraction with the same sentence (goods_number_boxes_test.dart).
      await tapKey(tester, 'unit-قطعة');
      await typeInto(tester, 'goods-quantity', '7');
      expect(find.byKey(const ValueKey<String>('goods-whole-quantity')), findsNothing, reason: 'CONTROL: «7» says nothing');
      await typeInto(tester, 'goods-quantity', '7.5');
      expect(textOf(tester, 'goods-quantity'), '7.5');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-whole-quantity'))).data, 'تُحسب القطع بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      // What a keyboard in Arabic types is read as the digits and the point.
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '٢٫٥');
      expect(textOf(tester, 'goods-quantity'), '2.5');
    });

    testWidgets('L2 (P5): A LOWEST ORDER OF 2.5 طن, THEN THE UNIT BECOMES A BAG: «تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3», never «أكبر من الكمية المتوفرة»', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '10');
      await typeInto(tester, 'goods-min-order', '2.5');
      await tapKey(tester, 'unit-كيس');
      expect(textOf(tester, 'goods-min-order'), '2.5', reason: 'the number stays when the unit changes: the form must say what is wrong with it');
      await nextStep(tester);
      expectMarked(tester, 'minOrder', 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      expect(find.textContaining('أقل كمية للطلب ('), findsNothing);
      expect(_header('الكمية والسعر'), findsOneWidget, reason: 'it stays on step 3');
      // The quantity's own fraction, the same way.
      await typeInto(tester, 'goods-min-order', '');
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '2.5');
      await tapKey(tester, 'unit-كيس');
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      expect(find.text('اكتب الكمية المتوفرة بالكيس'), findsNothing);
      // CONTROL: whole numbers, with the lowest order over the quantity, is the comparison.
      await typeInto(tester, 'goods-quantity', '2');
      await typeInto(tester, 'goods-min-order', '3');
      await nextStep(tester);
      expectMarked(tester, 'minOrder', 'أقل كمية للطلب (3\u00A0أكياس) أكبر من الكمية المتوفرة (كيسان)');
      expect(find.text('تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3'), findsNothing);
    });

    testWidgets('L3: «٫» AND «.» ARE THE POINT, «,» AND «٬» GROUP THOUSANDS: «1,500» is 1500 and never 1.5, typed or pasted', (WidgetTester tester) async {
      await _toStepThree(tester, 'rebar', 'للبيع');
      await tapKey(tester, 'unit-طن');
      // A whole text arriving at once is a paste. IN-4: a clean grouping is KEPT as written and READ (the box showed «1500» and now shows what was typed: a mark dropped at the key is silent).
      await typeInto(tester, 'goods-quantity', '1,500');
      expect(textOf(tester, 'goods-quantity'), '1,500');
      expect(find.byKey(const ValueKey<String>('goods-marks-quantity')), findsNothing, reason: 'a clean grouping is a number: nothing is said');
      await typeInto(tester, 'goods-quantity', '1٬500٫25');
      expect(textOf(tester, 'goods-quantity'), '1٬500.25', reason: 'the digits and «٫» are written as 0-9 and «.», the mark is kept');
      expect(find.byKey(const ValueKey<String>('goods-marks-quantity')), findsNothing);
      await typeInto(tester, 'goods-quantity', '٢٫٥');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      await typeInto(tester, 'goods-quantity', '2.5');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      await typeInto(tester, 'goods-price', '12,345.75');
      expect(textOf(tester, 'goods-price'), '12,345.75');
      expect(find.text('سيظهر في إعلانك: 12,345.75 ريال / طن'), findsOneWidget);
      // A comma with nothing after it is no number («9,» was «9» and a ×10 for the next digit): kept and named.
      await typeInto(tester, 'goods-price', '9,');
      expect(textOf(tester, 'goods-price'), '9,');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-marks-price'))).data, 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة');
      // A counted unit takes the thousands mark the same way. A point on it is KEPT and named (IN-3, R32): «1٫5» is «1.5» with the whole-number sentence under it, and was «15» before.
      await tapKey(tester, 'unit-قطعة');
      await typeInto(tester, 'goods-quantity', '1,500');
      expect(textOf(tester, 'goods-quantity'), '1,500');
      expect(find.byKey(const ValueKey<String>('goods-marks-quantity')), findsNothing);
      await typeInto(tester, 'goods-quantity', '1٫5');
      expect(textOf(tester, 'goods-quantity'), '1.5', reason: 'a point on a counted unit is kept, never read away: «15» was the bug');
      expect(find.byKey(const ValueKey<String>('goods-whole-quantity')), findsOneWidget);
    });

    testWidgets('THE SALE\'S SEND, in full: what the API is given', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'cement', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', ListingOfferType.sale);
      await nextStep(tester);
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '200.5');
      await typeInto(tester, 'goods-min-order', '10');
      await typeInto(tester, 'goods-price', '900');
      await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('cement|sale|3|packaging|طن')), matching: find.widgetWithText(ChoiceChip, 'جامبو باج')));
      await tester.pump();
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.offerType, sent.unit, sent.quantity, sent.minOrder, sent.price, sent.priceUnit],
          <Object>[ListingOfferType.sale, 'طن', 200.5, 10, 900, ListingPriceUnit.perUnit]);
      expect(sent.specs['packaging'], 'جامبو باج');
      expect(sent.priceText, '');
    });
  });

  group('step 3 for a rent (§3.3, S3, S8, S21)', () {
    for (final String type in <String>['excavator', 'powerTool', 'scaffoldFrame', 'otherTools', 'towerCrane']) {
      testWidgets('SIX PERIOD CHIPS, in order, on $type; no unit, no quantity, no lowest order', (WidgetTester tester) async {
        if (type.startsWith('other')) {
          // An «أخرى» type\'s label is the family\'s own, so it is opened by the draft rather than by its chip.
          await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': type, 'offer': 'rent'});
        } else {
          await openGoodsForm(tester, draft: placeAndTitleDraft());
          await pickOffer(tester, type, 'للإيجار');
        }
        await nextStep(tester);
        await answerStepTwo(tester, type, ListingOfferType.rent);
        await nextStep(tester);
        expect(_header('مدة الإيجار والسعر'), findsOneWidget);
        expect(<String>[for (final String w in _periodChips.keys) if (chipDrawn(w)) w], _periodChips.keys.toList());
        expect(find.byKey(const ValueKey<String>('goods-quantity')), findsNothing);
        expect(find.byKey(const ValueKey<String>('goods-min-order')), findsNothing);
        expect(find.text('وحدة البيع'), findsNothing);
        expect(find.text('مدة التسعير'), findsOneWidget);
        expect(find.text('اختر المدة التي تحدد سعرها، ويظهر السعر في إعلانك لكل مدة منها'), findsOneWidget);
        expect(find.text('اختر مدة الإيجار أولًا، ثم اكتب سعرها'), findsOneWidget, reason: 'the price is greyed until a period');
        expect(fieldEnabled(tester, 'goods-price'), isFalse);
        expect(pillIn(tester, 'goods-price'), isNull);
      });
    }

    testWidgets('CEMENT HAS NO «للإيجار» AND SO NO PERIOD CHIP at all', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      for (final String w in _periodChips.keys) {
        expect(chipDrawn(w), isFalse, reason: w);
      }
      expect(find.text('مدة التسعير'), findsNothing);
    });

    for (final MapEntry<String, ListingPriceUnit> e in _periodChips.entries) {
      testWidgets('THE PERIOD «${e.key}» draws its pill, its price label and its hint, and the preview says what the card will', (WidgetTester tester) async {
        await _toStepThree(tester, 'excavator', 'للإيجار');
        await tapChip(tester, e.key);
        const Map<String, List<String>> words = <String, List<String>>{
          'بالساعة': <String>['ريال / ساعة', 'سعر الإيجار للساعة الواحدة', 'اكتب سعر تأجير الساعة الواحدة بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار بالساعة'],
          'باليوم': <String>['ريال / يوم', 'سعر الإيجار لليوم الواحد', 'اكتب سعر تأجير اليوم الواحد بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار يومي'],
          'بالأسبوع': <String>['ريال / أسبوع', 'سعر الإيجار للأسبوع الواحد', 'اكتب سعر تأجير الأسبوع الواحد بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار أسبوعي'],
          'بالشهر': <String>['ريال / شهر', 'سعر الإيجار للشهر الواحد', 'اكتب سعر تأجير الشهر الواحد بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار شهري'],
          'لستة أشهر': <String>['ريال / 6 أشهر', 'سعر الإيجار لستة أشهر', 'اكتب سعر تأجير ستة أشهر بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار لستة أشهر'],
          'بالسنة': <String>['ريال / سنة', 'سعر الإيجار للسنة الواحدة', 'اكتب سعر تأجير السنة الواحدة بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»', 'إيجار سنوي'],
        };
        final List<String> w = words[e.key]!;
        expect(chipSelected(tester, e.key), isTrue);
        expect(fieldEnabled(tester, 'goods-price'), isTrue);
        expect(pillIn(tester, 'goods-price'), w[0]);
        expect(find.text(w[1]), findsOneWidget);
        expect(find.text(w[2]), findsOneWidget);
        // S8: no price, and the period still says which hire it is.
        expect(find.text('سيظهر في إعلانك: ${w[3]} · السعر عند الطلب'), findsOneWidget);
        await typeInto(tester, 'goods-price', '450');
        expect(find.text('سيظهر في إعلانك: 450 ${w[0]}'), findsOneWidget);
      });
    }

    testWidgets('S8: A RENT WITH NO PRICE IS SENT with its period — and no unit, no quantity, no lowest order, and «التفاوض» as set', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'excavator', 'للإيجار');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', ListingOfferType.rent);
      await nextStep(tester);
      await tapChip(tester, 'بالأسبوع');
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.offerType, sent.priceUnit, sent.price, sent.unit, sent.quantity, sent.minOrder, sent.priceNegotiable],
          <Object>[ListingOfferType.rent, ListingPriceUnit.perWeek, 0, '', 0, 0, false]);
      expect(sent.priceLabel, 'إيجار أسبوعي · السعر عند الطلب');
    });

    testWidgets('A RENT WITH A PRICE is sent per its period; the price terms of a rent are asked under the price, with the plan\'s words', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'excavator', 'للإيجار');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', ListingOfferType.rent);
      // The walk answers «نطاق الخدمة» with its first answer, «بدون توصيل», which takes the transport term away (F13): a hire that moves the machine is picked.
      await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('excavator|rent|deliveryScope')), matching: find.widgetWithText(ChoiceChip, 'داخل المدينة')));
      await tester.pump();
      await nextStep(tester);
      await tapChip(tester, 'لستة أشهر');
      await typeInto(tester, 'goods-price', '40000');
      expect(find.text('السعر شامل النقل إلى الموقع'), findsOneWidget);
      expect(find.text('مبلغ التأمين (الضمان)'), findsOneWidget);
      expect(find.text('طريقة السداد'), findsOneWidget);
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.priceUnit, sent.price, sent.unit, sent.quantity], <Object>[ListingPriceUnit.perSixMonths, 40000, '', 0]);
      expect(sent.priceLabel, '40,000 ريال / 6 أشهر');
    });

    for (final bool priced in <bool>[true, false]) {
      testWidgets('L4: A RENT ${priced ? 'WITH' : 'WITHOUT'} A PRICE, form to wire: the body has no unit and counts nothing, and carries the period${priced ? ' and the price' : ' even with no price'}', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
        await pickOffer(tester, 'excavator', 'للإيجار');
        await nextStep(tester);
        await answerStepTwo(tester, 'excavator', ListingOfferType.rent);
        await nextStep(tester);
        await tapChip(tester, 'لستة أشهر');
        if (priced) await typeInto(tester, 'goods-price', '40000');
        await nextStep(tester, 2);
        await sendForm(tester);
        final Map<String, dynamic> body = wireBodyOf(sentOne(api));
        expect(<String, Object?>{for (final String k in <String>['offerType', 'unitKey', 'unitRaw', 'quantity', 'minOrder', 'price', 'priceUnit', 'categoryKey']) k: body[k]},
            <String, Object?>{
              'offerType': 'rent', 'unitKey': null, 'unitRaw': null, 'quantity': 0, 'minOrder': 0,
              'price': priced ? 40000 : null, 'priceUnit': 'perSixMonths', 'categoryKey': 'excavator',
            });
      });
    }

    testWidgets('S3: «للبيع» → «للإيجار» AFTER STEP 3: the unit, the quantity, the lowest order and the price are cleared, and the periods are shown', (WidgetTester tester) async {
      await _toStepThree(tester, 'excavator', 'للبيع');
      await typeInto(tester, 'goods-quantity', '3');
      await typeInto(tester, 'goods-min-order', '1');
      await typeInto(tester, 'goods-price', '250000');
      await prevStep(tester, 2);
      await tapKey(tester, 'offer-choice-rent');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', ListingOfferType.rent);
      await nextStep(tester);
      expect(_header('مدة الإيجار والسعر'), findsOneWidget);
      for (final String w in _periodChips.keys) {
        expect(chipDrawn(w), isTrue, reason: w);
        expect(chipSelected(tester, w), isFalse, reason: w);
      }
      expect(textOf(tester, 'goods-price'), '');
      // And back to a sale: nothing of the rent, nothing of the old sale.
      await prevStep(tester, 2);
      await tapKey(tester, 'offer-choice-sale');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', ListingOfferType.sale);
      await nextStep(tester);
      expect(textOf(tester, 'goods-quantity'), '1', reason: 'a machine\'s quantity starts at 1 again');
      expect(textOf(tester, 'goods-min-order'), '');
      expect(textOf(tester, 'goods-price'), '');
    });

    testWidgets('S21: SCAFFOLDING FOR RENT keeps what step 2 asked of it (B5 narrows that), and step 3 is the rent\'s: a period, a price, three terms', (WidgetTester tester) async {
      await _toStepThree(tester, 'scaffoldFrame', 'للإيجار');
      expect(_header('مدة الإيجار والسعر'), findsOneWidget);
      expect(chipDrawn('بالشهر'), isTrue);
      // The walk answered «نطاق الخدمة» «بدون توصيل», so the transport term is not asked (F13); it is asked once the scaffold is moved (the scope is changed in step 2).
      expect(find.text('السعر شامل النقل إلى الموقع'), findsNothing);
      await prevStep(tester);
      await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('scaffoldFrame|rent|deliveryScope')), matching: find.widgetWithText(ChoiceChip, 'داخل المنطقة')));
      await tester.pump();
      await nextStep(tester);
      expect(find.text('السعر شامل النقل إلى الموقع'), findsOneWidget);
    });

    testWidgets('S26: THE SWITCH «السعر قابل للتفاوض» OF A HIRE tells the HIRER («يظهر للمستأجر…»), not a buyer, and sits beside its switch', (WidgetTester tester) async {
      await _toStepThree(tester, 'powerTool', 'للإيجار');
      expect(_header('مدة الإيجار والسعر'), findsOneWidget);
      expect(find.text('السعر قابل للتفاوض'), findsOneWidget);
      expect(find.text('يظهر للمستأجر أنك تقبل التفاوض على السعر'), findsOneWidget);
      expect(find.text('يظهر للمشتري أنك تقبل التفاوض على السعر'), findsNothing, reason: 'the one who sees a hire\'s switch is a hirer');
      // Under its label, beside the switch.
      final double label = tester.getTopLeft(find.text('السعر قابل للتفاوض')).dy;
      final double hint = tester.getTopLeft(find.text('يظهر للمستأجر أنك تقبل التفاوض على السعر')).dy;
      expect(label, lessThan(hint));
      expect(find.byType(Switch), findsOneWidget);
    });
  });

  group('step 3 for a wish (§3.3)', () {
    testWidgets('A WISH TO BUY: «الوحدة», «الكمية المطلوبة», «ميزانيتك للطن الواحد (اختياري)» with their hints, no lowest order, no «التفاوض», «طريقة السداد» alone', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'مطلوب');
      expect(_header('الكمية والميزانية'), findsOneWidget);
      expect(find.text('الوحدة'), findsOneWidget);
      expect(find.text('الوحدة التي تُحسب بها الكمية التي تطلبها'), findsOneWidget);
      expect(find.text('اختر الوحدة أولًا، ثم اكتب الكمية والميزانية'), findsNWidgets(2));
      expect(find.byKey(const ValueKey<String>('goods-min-order')), findsNothing);
      expect(find.text('السعر قابل للتفاوض'), findsNothing);
      await tapKey(tester, 'unit-طن');
      expect(find.text('الكمية المطلوبة'), findsOneWidget);
      expect(find.text('اكتب عدد الأطنان التي تحتاجها'), findsOneWidget);
      expect(find.text('ميزانيتك للطن الواحد (اختياري)'), findsOneWidget);
      expect(find.text('السعر الذي تقبل الشراء به للطن الواحد. اختياري، ويساعد البائعين على الرد بعروض مناسبة'), findsOneWidget);
      expect(pillIn(tester, 'goods-quantity'), 'طن');
      expect(pillIn(tester, 'goods-price'), 'ريال / طن');
      expect(find.text('سيظهر في إعلانك: الميزانية غير محددة'), findsOneWidget);
      await typeInto(tester, 'goods-price', '900');
      expect(find.text('سيظهر في إعلانك: الميزانية 900 ريال / طن'), findsOneWidget);
      expect(find.text('طريقة السداد'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('price-total')), findsNothing, reason: 'the total helper is a sale\'s');
    });

    testWidgets('A WISH TO RENT: «مدة الاستئجار», the six periods, «ميزانيتك لليوم الواحد (اختياري)»; sent with its period and a budget or none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'excavator', 'مطلوب', wantedKind: 'wantedRent');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', ListingOfferType.wantedRent);
      await nextStep(tester);
      expect(_header('مدة الاستئجار والميزانية'), findsOneWidget);
      expect(find.text('مدة الاستئجار'), findsOneWidget);
      expect(find.text('اختر المدة التي تريد الاستئجار بها'), findsOneWidget);
      expect(find.text('اختر مدة الاستئجار أولًا، ثم اكتب ميزانيتك لها'), findsOneWidget);
      for (final String w in _periodChips.keys) {
        expect(chipDrawn(w), isTrue, reason: w);
      }
      await tapChip(tester, 'باليوم');
      expect(find.text('ميزانيتك لليوم الواحد (اختياري)'), findsOneWidget);
      expect(find.text('المبلغ الذي تقبل دفعه لليوم الواحد. اختياري'), findsOneWidget);
      expect(pillIn(tester, 'goods-price'), 'ريال / يوم');
      expect(find.text('سيظهر في إعلانك: استئجار يومي · الميزانية غير محددة'), findsOneWidget);
      await typeInto(tester, 'goods-price', '450');
      expect(find.text('سيظهر في إعلانك: الميزانية 450 ريال / يوم'), findsOneWidget);
      await typeInto(tester, 'goods-price', '');
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.offerType, sent.priceUnit, sent.price, sent.unit, sent.quantity, sent.images],
          <Object>[ListingOfferType.wantedRent, ListingPriceUnit.perDay, 0, '', 0, <String>[]]);
    });

    for (final bool priced in <bool>[true, false]) {
      testWidgets('L4: A WISH TO RENT ${priced ? 'WITH' : 'WITHOUT'} A BUDGET, form to wire: no unit, nothing counted, the period${priced ? ' and the budget' : ' with no budget'}, no photographs', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
        await pickOffer(tester, 'excavator', 'مطلوب', wantedKind: 'wantedRent');
        await nextStep(tester);
        await answerStepTwo(tester, 'excavator', ListingOfferType.wantedRent);
        await nextStep(tester);
        await tapChip(tester, 'بالأسبوع');
        if (priced) await typeInto(tester, 'goods-price', '2500');
        await nextStep(tester, 2);
        await sendForm(tester);
        final Map<String, dynamic> body = wireBodyOf(sentOne(api));
        expect(<String, Object?>{for (final String k in <String>['offerType', 'unitKey', 'unitRaw', 'quantity', 'minOrder', 'price', 'priceUnit', 'uploadIds']) k: body[k]},
            <String, Object?>{
              'offerType': 'wantedRent', 'unitKey': null, 'unitRaw': null, 'quantity': 0, 'minOrder': 0,
              'price': priced ? 2500 : null, 'priceUnit': 'perWeek', 'uploadIds': <String>[],
            });
      });
    }

    testWidgets('A WISH TO BUY IS SENT with its unit and quantity, a budget per unit, and no photographs', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'cement', 'مطلوب');
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', ListingOfferType.wantedBuy);
      await nextStep(tester);
      await tapKey(tester, 'unit-كيس');
      await typeInto(tester, 'goods-quantity', '500');
      await typeInto(tester, 'goods-price', '14.5');
      await nextStep(tester, 2);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(<Object>[sent.offerType, sent.unit, sent.quantity, sent.minOrder, sent.price, sent.priceUnit, sent.images, sent.priceNegotiable],
          <Object>[ListingOfferType.wantedBuy, 'كيس', 500, 0, 14.5, ListingPriceUnit.perUnit, <String>[], false]);
      expect(sent.priceLabel, 'الميزانية 14.5 ريال / كيس');
    });

    testWidgets('A WISH TO BUY needs a unit and a quantity: «اختر الوحدة», then «اكتب الكمية المطلوبة بالطن»', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'مطلوب');
      await nextStep(tester);
      expectMarked(tester, 'unit', 'اختر الوحدة');
      await tapKey(tester, 'unit-طن');
      expect(bannerText(tester), isNull, reason: 'the unit was the only mark, and it changed');
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'اكتب الكمية المطلوبة بالطن');
    });
  });

  group('the unit-bound questions and the price terms, drawn in step 3 (§5.3, §3.3)', () {
    testWidgets('S24: CEMENT BY «كيس» stores «كيس» and does not ask; by «طن» asks «طريقة التعبئة» with «سائب (بلك)، جامبو باج، كيس»; by «طبلية» asks the pallet', (WidgetTester tester) async {
      await _toStepThree(tester, 'cement', 'للبيع');
      await tapKey(tester, 'unit-كيس');
      expect(find.text('طريقة التعبئة'), findsNothing);
      await tapKey(tester, 'unit-طن');
      expect(find.text('طريقة التعبئة'), findsOneWidget);
      for (final String o in <String>['سائب (بلك)', 'جامبو باج', 'كيس']) {
        expect(find.descendant(of: find.byKey(const ValueKey<String>('cement|sale|3|packaging|طن')), matching: find.widgetWithText(ChoiceChip, o)), findsOneWidget, reason: o);
      }
      await tapKey(tester, 'unit-طبلية');
      expect(find.text('عدد الأكياس في الطبلية الواحدة'), findsOneWidget);
      // C1: the bags are the count of a pallet of cement, and its pieces are not asked beside them. CONTROL: the question above, which sits right where the other one was, is found, and `goods_hints_shared_widget_test.dart` finds «عدد القطع في الطبلية الواحدة» under a pallet of pavers.
      expect(find.text('عدد القطع في الطبلية الواحدة', skipOffstage: false), findsNothing);
      // None of them is in step 2 any more.
      await prevStep(tester);
      for (final String moved in <String>['عدد الأكياس في الطبلية', 'عدد القطع في الوحدة', 'وزن العبوة', 'التعبئة', 'طريقة السداد', 'السعر شامل التوصيل']) {
        expect(find.text(moved), findsNothing, reason: moved);
      }
    });

    testWidgets('A TON OF CEMENT WITHOUT ITS PACKAGING is refused in the plan\'s sentence, and the packaging chosen is what is sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'cement', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', ListingOfferType.sale);
      await nextStep(tester);
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '20');
      await nextStep(tester);
      expectMarked(tester, 'spec:packaging', 'اختر طريقة التعبئة');
      await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('cement|sale|3|packaging|طن')), matching: find.widgetWithText(ChoiceChip, 'سائب (بلك)')));
      await tester.pump();
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).specs['packaging'], 'سائب (بلك)');
    });

    for (final MapEntry<String, bool> e in <String, bool>{'بدون توصيل': false, 'داخل المدينة': true, 'جميع مناطق المملكة': true}.entries) {
      testWidgets('«السعر شامل التوصيل» is ${e.value ? 'asked' : 'not asked'} under the price when step 2 said «${e.key}»', (WidgetTester tester) async {
        await openGoodsForm(tester, draft: <String, dynamic>{
          ...placeAndTitleDraft(),
          'typeKey': 'cement',
          'offer': 'sale',
          'specs': <String, dynamic>{...filledSpecs(kListingTypes['cement']!, ListingOfferType.sale), 'deliveryScope': e.key},
        });
        await nextStep(tester, 2);
        expect(_header('الكمية والسعر'), findsOneWidget);
        expect(find.text('السعر شامل التوصيل'), e.value ? findsOneWidget : findsNothing);
        expect(find.text('طريقة السداد'), findsOneWidget);
      });
    }

    testWidgets('PAINT BY «برميل» asks the coverage per barrel; by «لتر» per litre; «ملليلتر» is offered and asks nothing', (WidgetTester tester) async {
      await _toStepThree(tester, 'paint', 'للبيع');
      for (final String unit in <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة']) {
        expect(find.byKey(ValueKey<String>('unit-$unit')), findsOneWidget, reason: unit);
      }
      await tapKey(tester, 'unit-برميل');
      expect(find.text('التغطية لكل برميل'), findsOneWidget);
      await tapKey(tester, 'unit-ملليلتر');
      expect(find.text('التغطية لكل برميل'), findsNothing);
      expect(pillIn(tester, 'goods-quantity'), 'ملليلتر');
      expect(find.text('سعر الملليلتر الواحد'), findsOneWidget);
      await tapKey(tester, 'unit-علبة');
      expect(find.text('حجم العلبة الواحدة'), findsOneWidget);
      expect(find.text('التغطية لكل علبة'), findsOneWidget);
      expect(find.text('وزن العلبة الواحدة'), findsOneWidget);
    });
  });
}
