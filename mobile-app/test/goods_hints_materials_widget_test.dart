// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF A MATERIALS TYPE, DRAWN (goods plan §9, batch B8a): the form is opened on step 2 over a draft of cement, rebar, sand and tiles and on step 3 over a draft of cement and a door, and
// the line under each question is read off the screen by its key `spec-hint-<key>` and by the words it holds. A choice, several choices, a yes or a no, a number, a text and a day are each drawn.
// The words are written out here, never read from the catalogue.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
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

/// The characters of [p]'s text from [from] to [to], in the order they are DRAWN, left to right on the screen: each character's own glyph box is read off the laid-out paragraph and the characters are sorted by where the box sits. A code
/// is read by the eye in this order, not in the order it is written in the string; a right-to-left paragraph lays a number run out right to left, so a code its characters split into two runs is drawn the other way round. The order is
/// the bidirectional algorithm's, a property of the characters and not of the font, so it reads the same in the test's face and in the phone's.
String drawnLeftToRight(RenderParagraph p, int from, int to) {
  final List<(double, String)> glyphs = <(double, String)>[];
  final String text = (p.text as TextSpan).toPlainText();
  for (int i = from; i < to; i++) {
    final List<TextBox> boxes = p.getBoxesForSelection(TextSelection(baseOffset: i, extentOffset: i + 1));
    expect(boxes, isNotEmpty, reason: 'the character at $i («${text[i]}») has a glyph box');
    glyphs.add((boxes.first.left, text[i]));
  }
  glyphs.sort(((double, String) a, (double, String) b) => a.$1.compareTo(b.$1));
  return glyphs.map(((double, String) g) => g.$2).join();
}

/// The code that [pattern] finds in the hint under [key], as the paragraph draws it, left to right. The pattern is the code with its sign left open («4[x×]16»), so a hint that signs it the other way is still found, and read.
String drawnCode(WidgetTester tester, String key, RegExp pattern) {
  final RenderParagraph p = tester.renderObject<RenderParagraph>(find.byKey(ValueKey<String>('spec-hint-$key'), skipOffstage: false));
  final String text = (p.text as TextSpan).toPlainText();
  final RegExpMatch? m = pattern.firstMatch(text);
  expect(m, isNotNull, reason: 'a code like ${pattern.pattern} is in the hint of $key: «$text»');
  return drawnLeftToRight(p, m!.start, m.end);
}

/// The cable code of the hints, whichever sign it is written with (a Latin «x», or the multiplication sign).
final RegExp _sheathCode = RegExp('4[x\u00D7]16');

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
      expect(hintDrawn('sasoCertified'), 'نعم إن كانت له شهادة من هيئة المواصفات السعودية');
      expect(hintDrawn('shelfLifeMonths'), 'كم شهرًا بقي قبل انتهاء الصلاحية المطبوعة عليه، مثل 6');
      expect(hintDrawn('cementType'), 'كما هو مكتوب على الكيس أو في بيانات المصنع');
      expect(hintDrawn('storageCondition'), 'مكان حفظ الأكياس قبل التسليم، فالرطوبة تُفسد ما فيها');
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
  });

  group('a wish to buy rebar asks the same questions with the same words under them', () {
    testWidgets('«درجة الحديد» (a choice), «القطر» (a choice), «خدمة القص والثني متاحة» (a yes or a no), «شهادة مصنع» and «المعالجة السطحية»; the rebar\'s own questions are optional, and the four that sent a seller to the bar, the mill\'s certificate or «سابر» say what a wish needs (goods D2); «الدرجة أو الرتبة», the number «القطر» and «السماكة» are not asked of a rebar (C1)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('rebar', ListingOfferType.wantedBuy));
      expect(starCount(), 1, reason: 'a wish to buy requires «نطاق الطلب» and nothing else: the rebar\'s own «درجة الحديد», «القطر» and «الشكل» are optional');
      expect(inside(scopeOf('rebar', ListingOfferType.wantedBuy, 'requestScope'), find.text(' *')), findsOneWidget);
      expect(find.text('الحالة المقبولة'), findsOneWidget, reason: 'the label of a wish is reworded: «الحالة» is of a shared block, whose hint is B8d\'s (`goods_hints_shared_widget_test.dart`)');
      expect(hintDrawn('rebarGrade'), 'الدرجة التي يحددها مخطط المشروع أو مهندسه');
      expect(hintDrawn('rebarDiameter'), 'مقاس السيخ الاسمي الذي تحتاجه');
      expect(hintDrawn('rebarForm'), 'كيف يُسلَّم الحديد — بطول السيخ أو لفة أو مقصوصًا جاهزًا');
      expect(hintDrawn('cutAndBendService'), 'نعم إذا كان الحديد يُقصّ ويُثنى حسب مخطط المشتري');
      // A rebar's grade and diameter are the chips above; the text «الدرجة أو الرتبة», the number «القطر» in mm and «السماكة» are declared and not asked of it: no hint, no frame. CONTROL: the chips' hints above are drawn, and a wire mesh (below) is still asked all three.
      for (final String key in <String>['gradeText', 'diameterMm', 'thicknessMm']) {
        expect(hintDrawn(key), isNull, reason: key);
        expect(scopeOf('rebar', ListingOfferType.wantedBuy, key), findsNothing, reason: key);
      }
      expect(hintDrawn('coating'), 'ما يغطي سطح المعدن لحمايته من الصدأ أو للتزيين');
      expect(hintDrawn('millCertificate'), 'نعم إن كنت تطلب معه شهادة المصنع بتحليل المعدن وخواصه');
      expect(hintDrawn('saberCert'), 'اتركه فارغًا إلا إن كنت تطلب منتجًا برقم شهادة سابر بعينه');
    });
  });

  group('a wish to buy wire mesh: the grade and the diameter are asked as text and as a number, and the thickness is not', () {
    testWidgets('«الدرجة أو الرتبة» and «القطر» say the wish\'s words for what it needs (goods D2; CONTROL of the rebar above, which is asked neither), and «السماكة» is not asked of a mesh', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('wireMesh', ListingOfferType.wantedBuy));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('gradeText'), 'الدرجة التي تحتاجها كما تسمّيها مواصفة المشروع');
      expect(hintDrawn('diameterMm'), 'القياس الاسمي الذي تحتاجه بالمليمتر، مثل 25');
      expect(hintDrawn('thicknessMm'), isNull);
      expect(scopeOf('wireMesh', ListingOfferType.wantedBuy, 'diameterMm'), findsOneWidget);
      expect(scopeOf('wireMesh', ListingOfferType.wantedBuy, 'thicknessMm'), findsNothing);
    });
  });

  group('a wish to buy cement: the hints are written for a buyer too', () {
    testWidgets('«مطابق للمواصفة السعودية (SASO)» is told by one short line (46 characters in a wish, asking FOR the certificate: goods D2), «رتبة المقاومة» says the class it needs, and «ظروف التخزين» says where the bags are kept before delivery, not now', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', ListingOfferType.wantedBuy));
      expect(hintDrawn('sasoCertified'), 'نعم إن طلبته بشهادة من هيئة المواصفات السعودية');
      expect(hintDrawn('storageCondition'), 'مكان حفظ الأكياس قبل التسليم، فالرطوبة تُفسد ما فيها');
      expect(hintDrawn('strengthClass'), 'الرتبة التي تحتاجها، مثل 42.5N');
    });
  });

  group('a sale of blocks asks «المقاس» once (C1): the wall it builds; a brick still asks the piece\'s three dimensions under the same label', () {
    testWidgets('«المقاس» of the concrete block is the wall it builds (a choice) and the piece\'s «المقاس» (the three dimensions, a text) is not asked: «مقاس خاص» and «أخرى» of the first cover it', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('concreteBlock', ListingOfferType.sale));
      expect(find.text('المقاس', skipOffstage: false), findsOneWidget);
      final Finder block = scopeOf('concreteBlock', ListingOfferType.sale, 'blockSize');
      expect(inside(block, find.text('المقاس')), findsOneWidget);
      expect(hintDrawn('blockSize'), 'سماكة الجدار الذي يبنيه، مثل 20 للبلوك 40×20×20');
      expect(inside(block, find.byKey(const ValueKey<String>('spec-hint-blockSize'))), findsOneWidget);
      expect(hintDrawn('dimensions'), isNull);
      expect(scopeOf('concreteBlock', ListingOfferType.sale, 'dimensions'), findsNothing);
    });

    testWidgets('CONTROL: a red brick is asked the piece\'s «المقاس» (the three dimensions, a text), so the absence above is not a finder that cannot see it', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('redBrick', ListingOfferType.sale));
      expect(find.text('المقاس', skipOffstage: false), findsOneWidget);
      expect(hintDrawn('dimensions'), 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم');
      expect(inside(scopeOf('redBrick', ListingOfferType.sale, 'dimensions'), find.byKey(const ValueKey<String>('spec-hint-dimensions'))), findsOneWidget);
    });
  });

  group('a sale of cable: the number of the conductor, the number of the cores and the voltage of the network', () {
    testWidgets('«مقطع الموصل» is told per core («مثل 16 لكابل 4x16»), «عدد العروق» counts the insulated conductors («مثل 4 لكابل 4x16») and «الجهد» is the network\'s, not read off the sheath', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cablesWires', ListingOfferType.sale));
      expect(hintDrawn('conductorSize'), 'مقطع العرق الواحد بالمليمتر المربع، مثل 16 لكابل 4x16');
      expect(hintDrawn('coresCount'), 'الموصلات المعزولة داخل الغلاف، مثل 4 لكابل 4x16');
      expect(hintDrawn('voltageRating'), 'جهد الشبكة التي يُمدّ عليها الكابل، مثل 380 فولت');
      expect(hintDrawn('conductorMaterial'), 'المعدن الذي يمرّ به التيار داخل الكابل');
    });

    // THE CODE ON THE SHEATH IS 4x16 (cores, then mm²), and an electrician reads the hint's example left to right, as he reads the sheath. In a right-to-left line, «×» (a neutral) splits «4×16» into two number runs that are laid out right to left,
    // so it was DRAWN «16×4» (review of B8c, T1); a Latin «x» starts a left-to-right run and keeps the whole code as printed. Read from the glyph boxes, not from the string.
    testWidgets('CONTROL: the reading is not blind: «4×16» (a multiplication sign) in a right-to-left line is drawn «16×4», and «4x16» (a Latin x) as written', (WidgetTester tester) async {
      await tester.pumpWidget(const Directionality(
        textDirection: TextDirection.rtl,
        child: Column(children: <Widget>[
          Text('مثل 16 لكابل 4×16', key: ValueKey<String>('spec-hint-times')),
          Text('مثل 16 لكابل 4x16', key: ValueKey<String>('spec-hint-latin')),
        ]),
      ));
      expect(drawnCode(tester, 'times', _sheathCode), '16×4');
      expect(drawnCode(tester, 'latin', _sheathCode), '4x16');
    });

    testWidgets('the cable code is DRAWN as it is printed on the sheath, «4x16»: «4» left of «x» left of «16», in both hints that show it', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cablesWires', ListingOfferType.sale));
      expect(hintDrawn('conductorSize'), isNotNull);
      expect(drawnCode(tester, 'conductorSize', _sheathCode), '4x16');
      expect(drawnCode(tester, 'coresCount', _sheathCode), '4x16');
    });
  });

  group('a sale of sand: a number, a yes or a no, a text and a choice', () {
    testWidgets('«حجم النقلة» (a number), «مغسول» and «مفحوص أملاح / كبريتات» (a yes or a no), «المصدر / الكسارة» (a text), «النوع» (a choice)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('sand', ListingOfferType.sale));
      expect(hintDrawn('truckLoadM3'), 'حمولة الشاحنة الواحدة بالمتر المكعب، مثل 20');
      expect(hintDrawn('nominalSizeMm'), 'أكبر حجم لحبّات المادة بالمليمتر، مثل 19 لبحص 3/4');
      expect(hintDrawn('washed'), 'نعم إذا غُسلت المادة من الطين والأتربة قبل البيع');
      expect(hintDrawn('sulfateTested'), 'نعم إذا فُحص محتوى الأملاح والكبريتات بمختبر');
      expect(hintDrawn('sourceQuarry'), 'اسم الكسارة أو المنطقة التي جُلبت منها المادة');
      expect(hintDrawn('aggregateKind'), 'اسمها المتداول عند المقاولين، باللون أو المقاس أو الاستعمال');
      // A yes or a no draws its hint beside its switch, in the label's own column.
      expect(inside(scopeOf('sand', ListingOfferType.sale, 'washed'), find.byType(Switch)), findsOneWidget);
    });
  });

  group('a sale of tiles: several choices, a number, a text', () {
    testWidgets('«الاستخدام» (several choices), «المساحة في الصندوق» is asked at step 3 and not here, «مقاومة الاحتكاك (PEI)», «امتصاص الماء», «المقاس», «اللون»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('ceramicPorcelain', ListingOfferType.sale));
      expect(hintDrawn('application'), 'الأماكن التي تصلح لها القطعة بحسب بيانات المنتج');
      expect(hintDrawn('peiRating'), 'تحمّل السطح للتآكل من 1 إلى 5 والأعلى أقوى، لا الانزلاق');
      expect(hintDrawn('waterAbsorption'), 'نسبة وزن الماء الذي تمتصه القطعة إلى وزنها، من تقرير الفحص');
      expect(hintDrawn('dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م');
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
      expect(hintDrawn('palletCount'), 'كما تصل من المصنع، مثل 40 كيسًا');
    });

    testWidgets('a WISH to buy cement by the ton: «طريقة التعبئة» (the label step 3 gives «التعبئة»), with the hint of «التعبئة»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.wantedBuy, extra: <String, dynamic>{'unit': 'طن', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('طريقة التعبئة'), findsOneWidget);
      expect(find.text('التعبئة', skipOffstage: false), findsNothing, reason: 'the question is asked under its reworded label only');
      expect(hintDrawn('packaging'), 'كيف يُسلَّم الطن — سائبًا في صهريج أو معبّأً في أكياس');
    });

    testWidgets('a WISH to buy cement by the pallet: «عدد الأكياس في الطبلية الواحدة» says how the bags arrive from the factory, a buyer\'s words as much as a seller\'s', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', ListingOfferType.wantedBuy, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('عدد الأكياس في الطبلية الواحدة'), findsOneWidget);
      expect(hintDrawn('palletCount'), 'كما تصل من المصنع، مثل 40 كيسًا');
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

  group('a hire of a portable cabin (equipment): the shared «المقاس» says a cabin\'s metres as well as a door\'s centimetres', () {
    testWidgets('«المقاس» draws «الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م», the words of every type that shares the question', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('portableCabin', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م');
    });
  });

  group('a hire of a generator set (the one materials type that is hired)', () {
    testWidgets('«القدرة» (a number) and «صامت (كاتم)» (a yes or a no) draw their hints under a hire as they do under a sale', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('generatorSet', ListingOfferType.rent));
      expect(hintDrawn('powerKva'), 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100');
      expect(hintDrawn('soundProof'), 'نعم إذا كان المولد داخل غطاء عازل للصوت');
      expect(hintDrawn('powerSource'), 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته');
    });
  });
}
