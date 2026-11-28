// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF A MATERIALS TYPE, DRAWN (goods plan §9, batch B8a): the form is opened on step 2 over a draft of cement, rebar, sand and tiles and on step 3 over a draft of cement and a door, and
// the line under each question is read off the screen by its key `spec-hint-<key>` and by the words it holds. A choice, several choices, a yes or a no, a number, a text and a day are each drawn.
// The words are written out here, never read from the catalogue.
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

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('step 2 of a sale of cement draws a hint under each of its questions', () {
    testWidgets('«رتبة المقاومة» (a choice): «مكتوبة على الكيس، مثل 42.5N», under its own label and in its own frame', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('strengthClass'), 'مكتوبة على الكيس، مثل 42.5N');
      final Finder scope = scopeOf('cement', ListingOfferType.sale, 'strengthClass');
      expect(inside(scope, find.text('رتبة المقاومة')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-strengthClass'))), findsOneWidget, reason: 'the hint is in the question\'s own frame, not another\'s');
      // The label is above the hint, and the chips below it.
      final double label = tester.getTopLeft(inside(scope, find.text('رتبة المقاومة'))).dy;
      final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-strengthClass'))).dy;
      final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, '42.5N'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(chip));
    });

    testWidgets('a yes or a no («مطابق للمواصفة السعودية»), a number («مدة الصلاحية المتبقية»), a choice («نوع الأسمنت», «ظروف التخزين») and a day («تاريخ الإنتاج أو التشغيلة») each draw theirs', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', ListingOfferType.sale));
      expect(hintDrawn('sasoCertified'), 'نعم إن كانت له شهادة من الهيئة السعودية للمواصفات والمقاييس والجودة');
      expect(hintDrawn('shelfLifeMonths'), 'كم شهرًا بقي قبل انتهاء الصلاحية المطبوعة عليه، مثل 6');
      expect(hintDrawn('cementType'), 'كما هو مكتوب على الكيس أو في بيانات المصنع');
      expect(hintDrawn('storageCondition'), 'أين تُحفظ الأكياس الآن، فالرطوبة تضر بالمنتج');
      expect(hintDrawn('saberCert'), 'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر');
      // The day is the form's own field, which draws its hint without the key the shared input gives: found by its words, under its label.
      expect(find.text('التاريخ المطبوع على العبوة أو الكيس كتاريخ إنتاج'), findsOneWidget);
      expect(find.text('تاريخ الإنتاج أو التشغيلة'), findsOneWidget);
      final double label = tester.getTopLeft(find.text('تاريخ الإنتاج أو التشغيلة')).dy;
      final double hint = tester.getTopLeft(find.text('التاريخ المطبوع على العبوة أو الكيس كتاريخ إنتاج')).dy;
      final double field = tester.getTopLeft(find.byKey(const ValueKey<String>('goods-date-batchDate'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(field));
    });

    testWidgets('«الحالة» and the other questions of the shared blocks draw none yet: they are batch B8d\'s (CONTROL that the walk above is not drawing hints everywhere)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', ListingOfferType.sale));
      expect(find.text('الحالة', skipOffstage: false), findsOneWidget);
      expect(hintDrawn('strengthClass'), isNotNull, reason: 'CONTROL: the finder sees a hint where one is drawn');
      expect(hintDrawn('condition'), isNull);
      expect(hintDrawn('origin'), isNull);
    });
  });

  group('a wish to buy rebar asks the same questions with the same words under them', () {
    testWidgets('«درجة الحديد» (a choice), «الدرجة أو الرتبة» (a text), «خدمة القص والثني متاحة» (a yes or a no), «شهادة مصنع» and «المعالجة السطحية»; the rebar\'s own questions are optional and the hints are the sale\'s', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('rebar', ListingOfferType.wantedBuy));
      expect(starCount(), 1, reason: 'a wish to buy requires «نطاق الطلب» and nothing else: the rebar\'s own «درجة الحديد», «القطر» and «الشكل» are optional');
      expect(inside(scopeOf('rebar', ListingOfferType.wantedBuy, 'requestScope'), find.text(' *')), findsOneWidget);
      expect(find.text('الحالة المقبولة'), findsOneWidget, reason: 'the label of a wish is reworded: «الحالة» is of a shared block, B8d\'s hint');
      expect(hintDrawn('rebarGrade'), 'مختومة على السيخ نفسه وفي شهادة المصنع');
      expect(hintDrawn('rebarDiameter'), 'مقاس السيخ الاسمي كما في شهادة المصنع');
      expect(hintDrawn('rebarForm'), 'شكل الحديد عند التسليم، وليس قطره أو درجته');
      expect(hintDrawn('cutAndBendService'), 'نعم إذا كان الحديد يُقصّ ويُثنى حسب مخطط المشتري');
      expect(hintDrawn('gradeText'), 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة');
      expect(hintDrawn('diameterMm'), 'القياس الاسمي المكتوب على المنتج، مثل 25');
      expect(hintDrawn('thicknessMm'), 'سُمك المنتج نفسه بالمليمتر دون التغليف، مثل 12');
      expect(hintDrawn('coating'), 'ما يغطي سطح المعدن لحمايته من الصدأ أو للتزيين');
      expect(hintDrawn('millCertificate'), 'نعم إذا توفرت شهادة المصنع بتحليل المعدن وخواصه');
      expect(hintDrawn('saberCert'), 'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر');
    });
  });

  group('a sale of sand: a number, a yes or a no, a text and a choice', () {
    testWidgets('«حجم النقلة» (a number), «مغسول» and «مفحوص أملاح / كبريتات» (a yes or a no), «المصدر / الكسارة» (a text), «النوع» (a choice)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('sand', ListingOfferType.sale));
      expect(hintDrawn('truckLoadM3'), 'حمولة الشاحنة الواحدة بالمتر المكعب، مثل 20');
      expect(hintDrawn('nominalSizeMm'), 'أكبر حجم لحبّات المادة، مثل 20 للبحص');
      expect(hintDrawn('washed'), 'نعم إذا غُسلت المادة من الطين والأتربة قبل البيع');
      expect(hintDrawn('sulfateTested'), 'نعم إذا فُحص محتوى الأملاح والكبريتات بمختبر');
      expect(hintDrawn('sourceQuarry'), 'اسم الكسارة أو المنطقة التي جُلبت منها المادة');
      expect(hintDrawn('aggregateKind'), 'الاسم المتداول في السوق بحسب اللون أو المقاس');
      // A yes or a no draws its hint beside its switch, in the label's own column.
      expect(inside(scopeOf('sand', ListingOfferType.sale, 'washed'), find.byType(Switch)), findsOneWidget);
    });
  });

  group('a sale of tiles: several choices, a number, a text', () {
    testWidgets('«الاستخدام» (several choices), «المساحة في الصندوق» is asked at step 3 and not here, «مقاومة الاحتكاك (PEI)», «امتصاص الماء», «المقاس», «اللون»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('ceramicPorcelain', ListingOfferType.sale));
      expect(hintDrawn('application'), 'الأماكن التي تصلح لها القطعة بحسب بيانات المنتج');
      expect(hintDrawn('peiRating'), 'تحمّل السطح للتآكل من 1 إلى 5، وليس مقاومة الانزلاق');
      expect(hintDrawn('waterAbsorption'), 'نسبة وزن الماء الذي تمتصه القطعة إلى وزنها، من تقرير الفحص');
      expect(hintDrawn('dimensions'), 'الأبعاد مع وحدتها، مثل 60×60 سم');
      expect(hintDrawn('colour'), 'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع');
      expect(hintDrawn('surfaceFinish'), 'ملمس وجه القطعة ولمعانه');
      expect(hintDrawn('tileBody'), 'مادة جسم البلاطة وطريقة تصنيعها');
      // The question is moved to step 3, where it is asked under the unit.
      expect(hintDrawn('areaPerBox'), isNull, reason: 'moved to step 3: not drawn on step 2');
      expect(find.byKey(const ValueKey<String>('spec-hint-application'), skipOffstage: false), findsOneWidget);
    });
  });

  group('step 3: the unit-bound question is drawn under the label of the unit, with its hint', () {
    testWidgets('a sale of cement by the pallet: «عدد الأكياس في الطبلية الواحدة»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.text('عدد الأكياس في الطبلية الواحدة'), findsOneWidget);
      expect(hintDrawn('palletCount'), 'عدد الأكياس كما تُرصّ عند التحميل، مثل 40');
    });

    testWidgets('a WISH to buy cement by the ton: «طريقة التعبئة» (the label step 3 gives «التعبئة»), with the hint of «التعبئة»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.wantedBuy, extra: <String, dynamic>{'unit': 'طن', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('طريقة التعبئة'), findsOneWidget);
      expect(find.text('التعبئة', skipOffstage: false), findsNothing, reason: 'the question is asked under its reworded label only');
      expect(hintDrawn('packaging'), 'كيف يُحمَّل الأسمنت ويُسلَّم عند الحساب بالطن');
    });

    testWidgets('a sale of tiles by the carton: «المساحة في الكرتون الواحد» (the question step 2 did not draw) is drawn here with its hint: CONTROL of the absence on step 2', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('ceramicPorcelain', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'كرتون', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('المساحة في الكرتون الواحد'), findsOneWidget);
      expect(hintDrawn('areaPerBox'), 'مكتوبة على الكرتون أو الصندوق، مثل 1.44');
    });

    testWidgets('a sale of a wooden door: «السعر شامل التركيب» is a price term of step 3 and draws its hint there', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('doorWood', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'قطعة', 'quantity': '4'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('السعر شامل التركيب'), findsOneWidget);
      expect(hintDrawn('installationIncluded'), 'نعم إذا كان السعر يشمل تركيبه في الموقع');
    });
  });

  group('a hire of a generator set (the one materials type that is hired)', () {
    testWidgets('«القدرة» (a number) and «صامت (كاتم)» (a yes or a no) draw their hints under a hire as they do under a sale', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('generatorSet', ListingOfferType.rent));
      expect(hintDrawn('powerKva'), 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100');
      expect(hintDrawn('soundProof'), 'نعم إذا كان المولد داخل غطاء عازل للصوت');
      expect(hintDrawn('powerSource'), 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الجهاز');
    });
  });
}
