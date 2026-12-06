// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF A TOOLS OR A SPARE-PARTS TYPE, DRAWN (goods plan §9, batch B8c): the form is opened on step 2 over a draft of a power tool (a sale and a hire), welding consumables (a sale: its own «القطر» and «الدرجة أو الرتبة»), a ladder (a sale),
// a spare part (a wish to buy one, and a hire of an attachment), the spare-parts type with the most questions (tyres and wheels), and the safety types, and the line under each question is read off the screen by its key `spec-hint-<key>` and by the words
// it holds. A choice, several choices, a yes or a no, a number and a text are each drawn. The words are written out here, never read from the catalogue.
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

const String _powerSource = 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع';
/// «طريقة التشغيل» of a demolition hammer (goods catalogue C4): what the hammer works by, which replaces «مصدر الطاقة» (a pneumatic or a hydraulic hammer is neither a fuel nor electricity).
const String _hammerDrive = 'ما تعمل به الأداة، كما في لوحتها أو كتالوجها';
/// What a WISH reads under it (goods D2): the power it wants, not a plate it does not have.
const String _hammerDriveWish = 'ما تريد أن تعمل به الأداة';
/// What a WISH reads under «تناسب موديل» (goods D2): the plate of the person's OWN machine.
const String _fitsModelWish = 'موديل معدتك كما تجده على لوحتها، مثل PC200';
/// «النوع» of a hammer after C4: size and strength alone (a pneumatic and a hydraulic hammer are retired from it).
const String _hammerKind = 'بحسب حجم الأداة وقوة ضربتها';
const String _saso = 'نعم إن كانت له شهادة من هيئة المواصفات السعودية';
/// «رقم القطعة»: declared by the eight spare-parts types and NOT asked of any of them (goods catalogue C3: the number is written in «الموديل أو رقم القطعة» of step 5). The hint it carried is kept here as the control of its absence.
const String _partNumberHint = 'مكتوب على القطعة أو علبتها، أو في كتالوج قطع المعدة';

/// The four questions of the spare-part block that are asked, as they are drawn under every spare-parts type.
const Map<String, String> _part = <String, String>{
  'fitsBrand': 'ماركة المعدة التي تناسبها لا ماركة القطعة، مثل كوماتسو',
  'fitsModel': 'موديل المعدة كما في لوحتها أو كتالوجها، مثل PC200',
  'partGrade': 'الأصلية من الوكيل والتجارية من مصنع آخر، وحالتها تُسأل أدناه',
  'testedWorking': 'نعم إذا جُرّبت القطعة على معدة وثبت أنها تعمل',
};

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('a sale and a hire of a power tool: «النوع» and «مصدر الطاقة» are drawn under each mode, in their own frames', () {
    testWidgets('a SALE: «النوع» says what the tool does, «مصدر الطاقة» says what the machine block says, each under its own label and above its chips', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('powerTool', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('powerToolKind'), 'بحسب عمل الأداة، كالحفر أو القص أو الربط أو الخلط');
      expect(hintDrawn('powerSource'), _powerSource);
      final Finder scope = scopeOf('powerTool', ListingOfferType.sale, 'powerToolKind');
      expect(scope, findsOneWidget);
      expect(inside(scope, find.text('النوع')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-powerToolKind'))), findsOneWidget, reason: 'the hint is in the question\'s own frame, not another\'s');
      final double label = tester.getTopLeft(inside(scope, find.text('النوع'))).dy;
      final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-powerToolKind'))).dy;
      final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, 'شنيور / دريل'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(chip));
      // A tool is asked nothing of the machine block: no year, no hours, no serial number (CONTROL: the two hints above are drawn, so these absences are not a finder that cannot see).
      for (final String key in <String>['manufactureYear', 'operatingHours', 'serialNumber', 'hercRegistered']) {
        expect(hintDrawn(key), isNull, reason: key);
        expect(find.byKey(ValueKey<String>('powerTool|sale|$key'), skipOffstage: false), findsNothing, reason: key);
      }
    });

    testWidgets('a HIRE: the same two questions with the same words under a hire', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('powerTool', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('powerToolKind'), 'بحسب عمل الأداة، كالحفر أو القص أو الربط أو الخلط');
      expect(hintDrawn('powerSource'), _powerSource);
      expect(find.byKey(const ValueKey<String>('powerTool|rent|powerToolKind'), skipOffstage: false), findsOneWidget);
    });

    testWidgets('a WISH TO RENT a hammer: «النوع» says size and strength, «طريقة التشغيل» says what the wish wants it to work by (goods D2), and «مصدر الطاقة» is not asked (C4; CONTROL: the two other hints are drawn)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('demolitionHammer', ListingOfferType.wantedRent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('hammerKind'), _hammerKind);
      expect(hintDrawn('hammerDrive'), _hammerDriveWish);
      expect(hintDrawn('powerSource'), isNull, reason: 'not asked of a hammer');
      expect(find.text('مصدر الطاقة', skipOffstage: false), findsNothing);
    });

    for (final ListingOfferType offer in <ListingOfferType>[ListingOfferType.rent, ListingOfferType.sale]) {
      testWidgets('a ${offer == ListingOfferType.rent ? 'HIRE' : 'SALE'} of a hammer: «طريقة التشغيل» says what the hammer works by, under its own label and above its six chips, and «مصدر الطاقة» is not drawn (the power tool\'s is the shared one, above)', (WidgetTester tester) async {
        await openStepTwo(tester, stepTwoDraft('demolitionHammer', offer));
        expect(stepTwoTitle, findsOneWidget);
        expect(hintDrawn('hammerDrive'), _hammerDrive);
        expect(hintDrawn('powerSource'), isNull);
        expect(scopeOf('demolitionHammer', offer, 'powerSource'), findsNothing);
        final Finder scope = scopeOf('demolitionHammer', offer, 'hammerDrive');
        expect(scope, findsOneWidget);
        expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-hammerDrive'))), findsOneWidget, reason: 'the hint is in the question\'s own frame, not another\'s');
        expect(inside(scope, find.text('طريقة التشغيل')), findsOneWidget);
        final double label = tester.getTopLeft(inside(scope, find.text('طريقة التشغيل'))).dy;
        final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-hammerDrive'))).dy;
        final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, 'كهرباء (سلك)'))).dy;
        expect(label, lessThan(hint));
        expect(hint, lessThan(chip));
        for (final String word in <String>['كهرباء (سلك)', 'بطارية (شحن)', 'بنزين', 'هوائي (كمبروسر)', 'هيدروليك', 'أخرى']) {
          expect(inside(scope, find.widgetWithText(ChoiceChip, word)), findsOneWidget, reason: word);
        }
        // The kind keeps its four chips and offers neither of the two retired ones.
        final Finder kind = scopeOf('demolitionHammer', offer, 'hammerKind');
        for (final String word in <String>['هوائية', 'هيدروليكية']) {
          expect(inside(kind, find.widgetWithText(ChoiceChip, word)), findsNothing, reason: '$word is retired');
        }
        expect(inside(kind, find.widgetWithText(ChoiceChip, 'دريل دقاق')), findsOneWidget, reason: 'CONTROL: the kind is drawn');
      });
    }
  });

  group('a sale of welding consumables draws its OWN «القطر» and «الدرجة أو الرتبة»: a rod is 3.2 mm, not 25', () {
    testWidgets('«النوع», «الأسطوانة معبأة» (a yes or a no), «القطر» (3.2 or 1.2) and «الدرجة أو الرتبة» (E7018)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('weldingConsumables', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('weldConsumableKind'), 'ما يُستهلك في اللحام والقطع: إلكترود أو سلك أو فلكس أو غاز');
      expect(hintDrawn('cylinderFilled'), 'نعم إذا كانت الأسطوانة ممتلئة بالغاز عند التسليم');
      expect(hintDrawn('diameterMm'), 'المكتوب على علبة الإلكترود أو لفة السلك، مثل 3.2 أو 1.2');
      expect(hintDrawn('gradeText'), 'مكتوبة على العلبة أو الأسطوانة، مثل E7018');
      final Finder scope = scopeOf('weldingConsumables', ListingOfferType.sale, 'diameterMm');
      expect(inside(scope, find.text('القطر')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-diameterMm'))), findsOneWidget, reason: 'the hint is in «القطر»\'s own frame');
    });

    testWidgets('CONTROL: the shared «القطر» is still drawn, with «مثل 25», under a sale of wire mesh, which still asks it (a rebar does not any more: its «القطر» is the chip, C1)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('wireMesh', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('diameterMm'), 'القياس الاسمي المكتوب على المنتج، مثل 25');
    });

    testWidgets('a sale of cutting discs and bits: «القطر» and «السماكة» are a disc\'s (125 across, 1.6 thick), and «تناسب ماكينة» names the machine', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('abrasivesBits', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('abrasiveKind'), 'قرص أو لقمة أو ريشة أو صنفرة، بحسب المادة التي تعمل عليها');
      expect(hintDrawn('fitsMachine'), 'الماكينة التي تُستعمل بها القطعة، مثل صاروخ 4.5 بوصة');
      expect(hintDrawn('diameterMm'), 'المكتوب على القرص أو اللقمة أو الريشة بالمليمتر، مثل 115');
      expect(hintDrawn('thicknessMm'), 'المطبوعة على القرص أو الريشة بالمليمتر، مثل 1.6');
    });
  });

  group('a sale of a ladder', () {
    testWidgets('«الطول» says the piece\'s length or the longest it extends to: one number', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('ladder', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('lengthM'), 'طول القطعة بالمتر، أو أقصى طول لها إن كانت تُمدّ، مثل 3');
      final Finder scope = scopeOf('ladder', ListingOfferType.sale, 'lengthM');
      expect(inside(scope, find.text('الطول')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-lengthM'))), findsOneWidget);
    });
  });

  group('a wish to buy a spare part draws the four questions of the block with the words a seller reads, but «تناسب موديل», which reads the plate of the person\'s own machine (goods D2)', () {
    testWidgets('engine parts, a WISH TO BUY: «تناسب ماركة», «تناسب موديل», «نوع القطعة» (a choice) and «مفحوصة وتعمل» (a yes or a no), NO «رقم القطعة» (the model box of step 5 takes it), and no machine block', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('engineParts', ListingOfferType.wantedBuy));
      expect(stepTwoTitle, findsOneWidget);
      for (final MapEntry<String, String> e in _part.entries) {
        expect(hintDrawn(e.key), e.key == 'fitsModel' ? _fitsModelWish : e.value, reason: e.key);
        expect(find.byKey(ValueKey<String>('engineParts|wantedBuy|${e.key}'), skipOffstage: false), findsOneWidget, reason: '${e.key}: the question is drawn in its own frame (CONTROL)');
      }
      expect(hintDrawn('partNumber'), isNull, reason: 'the number is not asked in step 2 (C3), though $_partNumberHint is still the catalogue\'s hint for it');
      expect(find.byKey(const ValueKey<String>('engineParts|wantedBuy|partNumber'), skipOffstage: false), findsNothing);
      // A wish asks the year of nobody but a machine: a part has none, and no hint is drawn without its question.
      expect(hintDrawn('manufactureYear'), isNull);
      expect(find.byKey(const ValueKey<String>('engineParts|wantedBuy|manufactureYear'), skipOffstage: false), findsNothing);
      final Finder scope = scopeOf('engineParts', ListingOfferType.wantedBuy, 'partGrade');
      final double label = tester.getTopLeft(inside(scope, find.text('نوع القطعة'))).dy;
      final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-partGrade'))).dy;
      final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, 'تجارية'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(chip));
    });

    testWidgets('an attachment is HIRED too: a hire asks the same four, with the same words, and no «رقم القطعة»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('equipmentAttachment', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      for (final MapEntry<String, String> e in _part.entries) {
        expect(hintDrawn(e.key), e.value, reason: e.key);
      }
      expect(hintDrawn('partNumber'), isNull);
      expect(find.byKey(const ValueKey<String>('equipmentAttachment|rent|partNumber'), skipOffstage: false), findsNothing);
    });
  });

  group('tyres and wheels, the spare-parts type with the most questions: six, and each draws its hint', () {
    testWidgets('«مقاس الإطار» (a text), «النوع» (a choice), «نسبة النقشة المتبقية» (a number) and the three of the block a tyre is asked (not «رقم القطعة» nor «مفحوصة وتعمل»), in a sale', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('tyresWheels', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('tyreSize'), 'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5');
      expect(hintDrawn('tyreKind'), 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير');
      expect(hintDrawn('treadRemaining'), 'عمق النقش الباقي منسوبًا إلى عمقه في الجديد، مثل 60');
      for (final MapEntry<String, String> e in _part.entries) {
        if (e.key == 'testedWorking') continue;
        expect(hintDrawn(e.key), e.value, reason: e.key);
      }
      for (final String key in <String>['tyreSize', 'tyreKind', 'treadRemaining', ..._part.keys.where((String k) => k != 'testedWorking')]) {
        expect(find.byKey(ValueKey<String>('tyresWheels|sale|$key'), skipOffstage: false), findsOneWidget, reason: '$key: six questions in six frames');
      }
      // «مفحوصة وتعمل» is declared and not asked of a tyre (C1): no hint, no frame. CONTROL: the same question IS drawn under engine parts, in the test above (`matchRoot` is not needed: the frame is found by its key, not scoped under another).
      expect(hintDrawn('testedWorking'), isNull);
      expect(find.byKey(const ValueKey<String>('tyresWheels|sale|testedWorking'), skipOffstage: false), findsNothing);
      final Finder scope = scopeOf('tyresWheels', ListingOfferType.sale, 'tyreSize');
      expect(inside(scope, find.text('مقاس الإطار')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-tyreSize'))), findsOneWidget);
    });

    testWidgets('a WISH TO BUY tyres draws the same six; «مقاس الإطار» reads the person\'s own tyre (goods D2)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('tyresWheels', ListingOfferType.wantedBuy));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('tyreSize'), 'المكتوب على إطارك الحالي، مثل 17.5R25 أو 315/80R22.5');
      expect(hintDrawn('tyreKind'), 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير');
      expect(hintDrawn('treadRemaining'), 'عمق النقش الباقي منسوبًا إلى عمقه في الجديد، مثل 60');
      expect(hintDrawn('partNumber'), isNull, reason: 'CONTROL above: the six are drawn, so this absence is a finder that can see');
    });
  });

  group('the safety types', () {
    testWidgets('a SALE of personal protection: «النوع» (several choices) and «مطابق للمواصفة السعودية (SASO)» (a yes or a no)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('ppe', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('ppeKind'), 'المهمات التي يشملها الإعلان، واختر كل ما ينطبق');
      expect(hintDrawn('sasoCertified'), _saso);
    });

    testWidgets('a HIRE of fall protection: «النوع», «المواصفة» (a choice) and the certificate', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('fallProtection', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('fallProtectionKind'), 'القطعة الرئيسية في الإعلان، كالحزام أو الحبل أو خط الحياة');
      expect(hintDrawn('safetyStandard'), 'المطبوعة على بطاقة القطعة أو في دليل المنتج');
      expect(hintDrawn('sasoCertified'), _saso);
    });

    testWidgets('a HIRE of barriers and cones: «المقاس» is the shared one, «اللون» is its OWN (a cone is orange, with no paint number)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('trafficSafety', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م');
      expect(hintDrawn('colour'), 'الغالب على القطعة، مثل برتقالي أو أحمر وأبيض');
    });
  });
}
