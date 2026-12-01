// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF THE FIVE SHARED BLOCKS AND OF THE «أخرى» TYPES, DRAWN (goods plan §9, batch B8d): the form is opened on step 2 and on step 3 over a draft of a sale of cement, a hire of an excavator, a wish to buy rebar, a wish to rent a crane,
// and the «أخرى» type of two families (a binder, a heavy machine) and of a third (a tool, a wish), and the line under each question is read off the screen by its key `spec-hint-<key>` and by the words it holds. A choice, a number, a yes or a no, a
// text and a day are each drawn; so is a question a mode words for itself (a sale's, a hire's and a wish's «الحالة», a wish's «صفة المعلن», a hire's «التوفر», a wish to rent's «المشغّل»), each drawn in its own mode and found absent from the others. The words are written out here, never read from the catalogue.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

/// The words of the hint under the question [key], or null while none is drawn.
String? hintDrawn(String key) {
  final Finder found = find.byKey(ValueKey<String>('spec-hint-$key'), skipOffstage: false);
  if (found.evaluate().isEmpty) return null;
  return (found.evaluate().single.widget as Text).data;
}

/// Whether the hint under [key] holds exactly [words]: the keyed Text is the ROOT of the finder, so it is `matchRoot: true` (a descendant search never matches the widget that carries the key, and `findsNothing` would be green for any words).
Finder hintHolding(String key, String words) => find.descendant(of: find.byKey(ValueKey<String>('spec-hint-$key'), skipOffstage: false), matching: find.text(words, skipOffstage: false), matchRoot: true, skipOffstage: false);

const String _conditionSale = 'فائض مشروع: جديد زاد عن مشروع، ومجدّد: مستعمل أُعيد تأهيله';
const String _conditionHire = 'جديد لم يُستعمل أبدًا، ومجدّد أُعيد تأهيله بعد الاستعمال';
const String _conditionWish = 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك';
const String _origin = 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان';
const String _sellerKind = 'صفتك أنت كصاحب الإعلان، لا صفة الشركة المصنّعة';
const String _sellerKindWish = 'صفتك أنت كصاحب الطلب، مثل مقاول أو مصنع أو فرد';
const String _payment = 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم';
const String _availabilitySale = 'جاهزة عندك للتسليم، أو تجهّزها بعد الطلب، أو في دفعة قادمة';
const String _availabilityHire = 'جاهزة عندك للتأجير، أو تجهّزها للمستأجر بعد الطلب';
const String _neededByDate = 'آخر يوم تقبل أن تستلم فيه ما تطلبه';
const String _otherKind = 'اسمه الشائع عند التجار، مع نوعه أو مقاسه أو موديله';

/// A draft of a sale or a wish to buy of [type] that has reached step 3 with [unit] picked and a delivery scope that delivers (so «السعر شامل التوصيل» is asked).
Map<String, dynamic> _step3(String type, ListingOfferType offer, {String? unit, Map<String, dynamic> specs = const <String, dynamic>{'deliveryScope': 'داخل المدينة'}}) =>
    stepTwoDraft(type, offer, specs: specs, extra: unit == null ? const <String, dynamic>{} : <String, dynamic>{'unit': unit, 'quantity': '10'});

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('a sale of cement: step 2 draws the block hints in their own frames, and step 3 the unit-bound and price ones', () {
    testWidgets('step 2: «الحالة» (a choice), «بلد المنشأ» (a text), «صفة المعلن», «التوفر», «مدة التوريد» (a number), «نطاق التوصيل» (a choice), «التنزيل والتفريغ» and «مدة الضمان», each under its own label and above its chips', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('condition'), _conditionSale);
      expect(hintDrawn('origin'), _origin);
      expect(hintDrawn('sellerKind'), _sellerKind);
      expect(hintDrawn('availability'), _availabilitySale);
      expect(hintDrawn('leadTimeDays'), 'من تأكيد الطلب حتى تسليمه للمشتري، مثل 3');
      expect(hintDrawn('deliveryScope'), 'أبعد مكان توصّل إليه، وبدون توصيل إن كان الاستلام من عندك');
      expect(hintDrawn('offloading'), 'من ينزّل البضاعة عند وصولها للمشتري، وهل في ذلك رسوم');
      expect(hintDrawn('warrantyMonths'), 'ضمان العيوب منك أو من الوكيل، واتركها فارغة إن لم يكن ضمان');
      final Finder scope = scopeOf('cement', ListingOfferType.sale, 'condition');
      expect(inside(scope, find.text('الحالة')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-condition'))), findsOneWidget, reason: 'the hint is in the question\'s own frame, not another\'s');
      final double label = tester.getTopLeft(inside(scope, find.text('الحالة'))).dy;
      final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-condition'))).dy;
      final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, 'جديد'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(chip));
      // The words are IN the keyed line (the finder searches the root itself); a hire's words are not, and the same finder finds the sale's: a control for the absence.
      expect(hintHolding('availability', _availabilitySale), findsOneWidget);
      expect(hintHolding('availability', _availabilityHire), findsNothing);
      // «الحالة» and «صفة المعلن» are drawn in the sale\'s words: a hire\'s and a wish\'s are not (each finder is held by the one that finds the sale\'s).
      expect(hintHolding('condition', _conditionSale), findsOneWidget);
      expect(hintHolding('condition', _conditionHire), findsNothing, reason: 'a sale is offered «فائض مشروع»; the hire\'s sentence does not explain it');
      expect(hintHolding('condition', _conditionWish), findsNothing);
      expect(hintHolding('sellerKind', _sellerKind), findsOneWidget);
      expect(hintHolding('sellerKind', _sellerKindWish), findsNothing);
      // A sale of cement is asked none of a hire's questions: no operator, no shift, no deposit; and none of a wish's.
      for (final String key in <String>['withOperator', 'minRentalPeriod', 'shiftHours', 'fuelResponsibility', 'insuranceCover', 'requestScope', 'neededDuration']) {
        expect(hintDrawn(key), isNull, reason: key);
      }
    });

    testWidgets('step 3 by the pallet: «عدد الأكياس في الطبلية الواحدة» draws its hint under the label of the unit and «عدد القطع في الطبلية الواحدة» is not asked (C1), then «السعر شامل التوصيل» (a yes or a no) and «طريقة السداد»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('cement', ListingOfferType.sale, unit: 'طبلية'), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.text('عدد الأكياس في الطبلية الواحدة'), findsOneWidget);
      expect(hintDrawn('palletCount'), 'كما تصل من المصنع، مثل 40 كيسًا');
      // B12: then the weight of ONE bag, with the block's hint, and never «وزن الطبلية الواحدة» (a pallet is not weighed by the seller).
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
      expect(hintDrawn('packageWeight'), 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50');
      expect(find.text('وزن الطبلية الواحدة', skipOffstage: false), findsNothing);
      expect(tester.getTopLeft(find.text('وزن الكيس الواحد')).dy, greaterThan(tester.getTopLeft(find.text('عدد الأكياس في الطبلية الواحدة')).dy), reason: 'the weight is drawn below the count');
      // The same pallet is not asked its pieces as well: the bags are the count. CONTROL: the question above is found, and the next test finds «عدد القطع في الطبلية الواحدة» under a type that does not count bags.
      expect(find.text('عدد القطع في الطبلية الواحدة', skipOffstage: false), findsNothing);
      expect(hintDrawn('piecesPerUnit'), isNull);
      expect(find.text('السعر شامل التوصيل'), findsOneWidget);
      expect(hintDrawn('deliveryIncluded'), 'نعم إذا لم يدفع المشتري أجرة إضافية للتوصيل إلى موقعه');
      expect(find.text('طريقة السداد'), findsOneWidget);
      expect(hintDrawn('paymentTerms'), _payment);
      // A yes or a no draws its switch beside its hint, in the frame of its own question (step 3 keys a price term by type, offer, the step and the key).
      final Finder delivery = find.byKey(const ValueKey<String>('cement|sale|3|deliveryIncluded'), skipOffstage: false);
      expect(delivery, findsOneWidget);
      expect(inside(delivery, find.byType(Switch)), findsOneWidget);
      expect(inside(delivery, find.byKey(const ValueKey<String>('spec-hint-deliveryIncluded'))), findsOneWidget);
    });

    testWidgets('CONTROL of the pallet above: a sale of interlock pavers by the pallet is asked «عدد القطع في الطبلية الواحدة» and no count of bags, with the block\'s hint', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('interlockPavers', ListingOfferType.sale, unit: 'طبلية'), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.text('عدد القطع في الطبلية الواحدة'), findsOneWidget);
      expect(hintDrawn('piecesPerUnit'), 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة');
      expect(find.text('عدد الأكياس في الطبلية الواحدة', skipOffstage: false), findsNothing);
      expect(hintDrawn('palletCount'), isNull);
      // B12: nor the weight of a bag: the pallet of pavers has none, and neither of the two words of it is drawn.
      expect(find.text('وزن الكيس الواحد', skipOffstage: false), findsNothing);
      expect(find.text('وزن الطبلية الواحدة', skipOffstage: false), findsNothing);
      expect(hintDrawn('packageWeight'), isNull);
    });

    testWidgets('step 3 by the bag: «وزن الكيس الواحد» says the weight of what is in the bag, and with no delivery «السعر شامل التوصيل» is not asked, so its hint is not drawn (control: it is, with delivery)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('cement', ListingOfferType.sale, unit: 'كيس', specs: const <String, dynamic>{'deliveryScope': 'بدون توصيل'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
      expect(hintDrawn('packageWeight'), 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50');
      expect(hintDrawn('deliveryIncluded'), isNull);
      expect(hintDrawn('paymentTerms'), _payment);
    });
  });

  group('a hire of an excavator: the hire\'s words, never the sale\'s', () {
    testWidgets('step 2: «الحالة» and «التوفر» (a hire\'s own words, no shipment on its way), «نطاق الخدمة» (B5\'s), the operator, the shift, the minimum period, the fuel, the maintenance and the insurance', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('condition'), _conditionHire);
      expect(hintHolding('condition', _conditionSale), findsNothing, reason: 'a hire is not offered «فائض مشروع»: the sale\'s sentence explains it');
      expect(hintHolding('condition', _conditionWish), findsNothing);
      expect(hintDrawn('availability'), _availabilityHire);
      expect(hintHolding('availability', _availabilitySale), findsNothing);
      expect(hintDrawn('deliveryScope'), 'إلى أين تنقل المعدة للمستأجر');
      expect(find.text('نطاق الخدمة'), findsOneWidget);
      expect(hintDrawn('withOperator'), 'هل يرافقها مشغّل من عندك، أم يشغّلها المستأجر بنفسه');
      expect(hintDrawn('minRentalPeriod'), 'أقصر مدة تقبل التأجير بها، ومدة المشروع: حتى ينتهي العمل');
      expect(hintDrawn('shiftHours'), 'ساعات العمل في اليوم التي يغطيها السعر، مثل 8 أو 10');
      expect(hintDrawn('fuelResponsibility'), 'من يدفع ثمن الوقود، وإن دفعه المؤجر فهو داخل الإيجار');
      expect(hintDrawn('maintenanceResponsibility'), 'على من تقع الصيانة الدورية وإصلاح الأعطال أثناء الإيجار');
      expect(hintDrawn('insuranceCover'), 'وثيقة تأمين على المعدة لدى شركة تأمين، لا مبلغ الضمان');
      expect(hintDrawn('origin'), _origin);
      expect(hintDrawn('sellerKind'), _sellerKind);
      expect(hintHolding('sellerKind', _sellerKindWish), findsNothing, reason: 'a hire is not a request');
      // The machine block is the family\'s and keeps its words (B8b); a hire is asked none of a sale\'s supply questions (CONTROL of the absences: the hire\'s are drawn above).
      expect(hintDrawn('manufactureYear'), 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018');
      for (final String key in <String>['leadTimeDays', 'offloading', 'warrantyMonths', 'requestScope']) {
        expect(hintDrawn(key), isNull, reason: key);
      }
    });

    testWidgets('step 3: «السعر شامل النقل إلى الموقع» (a yes or a no), «مبلغ التأمين (الضمان)» (a number) and «طريقة السداد»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('excavator', ListingOfferType.rent), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget);
      expect(find.text('السعر شامل النقل إلى الموقع'), findsOneWidget);
      expect(hintDrawn('transportIncluded'), 'نعم إذا لم يدفع المستأجر أجرة نقل المعدة إلى موقعه');
      expect(find.text('مبلغ التأمين (الضمان)'), findsOneWidget);
      expect(hintDrawn('rentDeposit'), 'مبلغ تأخذه من المستأجر ضمانًا لسلامة المعدة وإعادتها');
      expect(hintDrawn('paymentTerms'), _payment);
      expect(hintDrawn('deliveryIncluded'), isNull, reason: 'a hire has no «السعر شامل التوصيل»');
    });
  });

  group('a wish to buy rebar: the questions are the buyer\'s, with the words a buyer needs', () {
    testWidgets('step 2: «الحالة المقبولة» says what the buyer accepts, «نطاق الطلب» asks about the fitting, «مطلوب التوصيل للموقع» says the order reaches the site, «مطلوب قبل تاريخ» (a day) says the last day', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('rebar', ListingOfferType.wantedBuy));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('الحالة المقبولة'), findsOneWidget);
      expect(hintDrawn('condition'), _conditionWish);
      expect(hintHolding('condition', _conditionSale), findsNothing, reason: 'the seller\'s words are not a buyer\'s');
      expect(hintHolding('condition', _conditionHire), findsNothing, reason: 'the hirer\'s words are not a buyer\'s');
      expect(hintDrawn('requestScope'), 'هل تريد التوريد وحده، أم معه التركيب في موقعك');
      expect(hintDrawn('deliveryToSite'), 'نعم إذا كنت لا تريد استلام الطلب بنفسك من المورّد');
      expect(hintDrawn('origin'), _origin);
      expect(hintDrawn('sellerKind'), _sellerKindWish);
      expect(hintHolding('sellerKind', _sellerKindWish), findsOneWidget);
      expect(hintHolding('sellerKind', _sellerKind), findsNothing, reason: 'a request has no ad and no maker to confuse the person with');
      // The day is the form\'s own field, which draws its hint without the key the shared input gives: found by its words, under its label and above its field.
      expect(find.text(_neededByDate), findsOneWidget);
      expect(find.text('مطلوب قبل تاريخ'), findsOneWidget);
      final double label = tester.getTopLeft(find.text('مطلوب قبل تاريخ')).dy;
      final double hint = tester.getTopLeft(find.text(_neededByDate)).dy;
      final double field = tester.getTopLeft(find.byKey(const ValueKey<String>('goods-date-neededByDate'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(field));
      // A wish is asked none of a seller\'s supply: no availability, no lead time, no warranty (CONTROL: the buyer\'s are drawn above).
      for (final String key in <String>['availability', 'leadTimeDays', 'warrantyMonths', 'offloading', 'withOperator']) {
        expect(hintDrawn(key), isNull, reason: key);
      }
    });

    testWidgets('step 3 by the ton: «الكمية والميزانية» asks «طريقة السداد», in the buyer\'s words as the seller\'s: one sentence for the payment', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('rebar', ListingOfferType.wantedBuy, unit: 'طن'), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والميزانية'), findsOneWidget);
      expect(hintDrawn('paymentTerms'), _payment);
      expect(hintDrawn('deliveryIncluded'), isNull);
    });
  });

  group('a wish to rent a crane: «المشغّل» and «مطلوب نقلها للموقع» are the hirer\'s, and the duration is asked', () {
    testWidgets('step 2: «الحالة المقبولة», «المشغّل» (who drives it), «المدة المطلوبة» (a text), «مطلوب نقلها للموقع» (the hirer need not carry it) and the day', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('mobileCrane', ListingOfferType.wantedRent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('condition'), _conditionWish);
      expect(find.text('المشغّل'), findsOneWidget);
      expect(hintDrawn('requestScope'), 'هل تريدها مع مشغّل من المؤجّر، أم تشغّلها بنفسك');
      expect(hintHolding('requestScope', 'هل تريد التوريد وحده، أم معه التركيب في موقعك'), findsNothing, reason: 'a wish to rent is not asked about a fitting');
      expect(find.text('المدة المطلوبة'), findsOneWidget);
      expect(hintDrawn('neededDuration'), 'كم تحتاج المعدة في الموقع، مثل 10 أيام أو 3 أشهر');
      expect(find.text('مطلوب نقلها للموقع'), findsOneWidget);
      expect(hintDrawn('deliveryToSite'), 'نعم إذا كنت لا تريد نقل المعدة بنفسك إلى موقعك');
      expect(find.text(_neededByDate), findsOneWidget);
      expect(hintDrawn('origin'), _origin);
      expect(hintDrawn('sellerKind'), _sellerKindWish);
      expect(hintHolding('sellerKind', _sellerKind), findsNothing, reason: 'a wish to hire is a request too');
      expect(hintHolding('condition', _conditionHire), findsNothing, reason: 'a wish to hire says what it accepts, not what a hire explains');
      expect(hintHolding('condition', _conditionSale), findsNothing);
    });

    testWidgets('step 3: «مدة الاستئجار والميزانية» asks «طريقة السداد» alone', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('mobileCrane', ListingOfferType.wantedRent), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — مدة الاستئجار والميزانية'), findsOneWidget);
      expect(hintDrawn('paymentTerms'), _payment);
      for (final String key in <String>['transportIncluded', 'rentDeposit', 'deliveryIncluded']) {
        expect(hintDrawn(key), isNull, reason: '$key is a seller\'s or a hirer\'s price term, not a wish\'s');
      }
    });
  });

  group('the «أخرى» type of a materials group, of an equipment group and of a tools group: «حدد الصنف» says how to name any thing, and the blocks say their words', () {
    testWidgets('a SALE of «أخرى» in the binders group: «حدد الصنف» (required, a text) first, then the blocks of a counted thing, with their hints; step 3 has «عدد القطع» and «وزن العبوة» by unit', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherBinders', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('حدد الصنف'), findsOneWidget);
      expect(hintDrawn('otherKind'), _otherKind);
      expect(hintHolding('otherKind', _otherKind), findsOneWidget);
      final Finder scope = scopeOf('otherBinders', ListingOfferType.sale, 'otherKind');
      expect(inside(scope, find.text(' *')), findsOneWidget, reason: '«حدد الصنف» is required');
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-otherKind'))), findsOneWidget);
      expect(tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-otherKind'))).dy, lessThan(tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-condition'))).dy), reason: 'the one question of its own is first');
      expect(hintDrawn('condition'), _conditionSale);
      expect(hintDrawn('origin'), _origin);
      expect(hintDrawn('availability'), _availabilitySale);
      expect(hintDrawn('warrantyMonths'), 'ضمان العيوب منك أو من الوكيل، واتركها فارغة إن لم يكن ضمان');
    });

    testWidgets('step 3 of that sale, by the carton: «عدد القطع في الكرتون الواحد» and «وزن الكرتون الواحد», with the blocks\' words', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _step3('otherBinders', ListingOfferType.sale, unit: 'كرتون'), screen: kTallStep, openOnStep: 2);
      expect(find.text('عدد القطع في الكرتون الواحد'), findsOneWidget);
      expect(hintDrawn('piecesPerUnit'), 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة');
      expect(find.text('وزن الكرتون الواحد'), findsOneWidget);
      expect(hintDrawn('packageWeight'), 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50');
      expect(hintDrawn('deliveryIncluded'), 'نعم إذا لم يدفع المشتري أجرة إضافية للتوصيل إلى موقعه');
    });

    testWidgets('a HIRE of «أخرى» in the heavy-equipment group: «حدد الصنف», then the machine block with its B8b words, then the hire\'s blocks', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherHeavyEquipment', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('otherKind'), _otherKind);
      expect(hintDrawn('condition'), _conditionHire);
      expect(hintDrawn('manufactureYear'), 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018');
      expect(hintDrawn('operatingHours'), 'من عداد الساعات في المعدة لا الكيلومترات، مثل 4500 ساعة');
      expect(hintDrawn('availability'), _availabilityHire);
      expect(hintDrawn('deliveryScope'), 'إلى أين تنقل المعدة للمستأجر');
      expect(hintDrawn('withOperator'), 'هل يرافقها مشغّل من عندك، أم يشغّلها المستأجر بنفسه');
      expect(hintDrawn('minRentalPeriod'), 'أقصر مدة تقبل التأجير بها، ومدة المشروع: حتى ينتهي العمل');
      expect(hintDrawn('insuranceCover'), 'وثيقة تأمين على المعدة لدى شركة تأمين، لا مبلغ الضمان');
    });

    testWidgets('a WISH to buy of «أخرى» in the tools group: «حدد الصنف» is asked of a wish too (a moderator must know what it is), then «الحالة المقبولة» and «نطاق الطلب»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherTools', ListingOfferType.wantedBuy));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('otherKind'), _otherKind);
      expect(find.text('الحالة المقبولة'), findsOneWidget);
      expect(hintDrawn('condition'), _conditionWish);
      expect(hintDrawn('sellerKind'), _sellerKindWish);
      expect(hintDrawn('requestScope'), 'هل تريد التوريد وحده، أم معه التركيب في موقعك');
      expect(hintDrawn('deliveryToSite'), 'نعم إذا كنت لا تريد استلام الطلب بنفسك من المورّد');
    });
  });
}
