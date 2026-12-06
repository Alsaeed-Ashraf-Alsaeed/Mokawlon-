// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HINTS OF AN EQUIPMENT TYPE, DRAWN (goods plan §9, batch B8b): the form is opened on step 2 over a draft of an excavator (a sale), a mobile crane (a hire), a bulldozer (a wish to rent), a portable cabin (a sale) and a
// generator set (a hire: the machine block outside the equipment family), and on step 3 over a draft of a scaffold, and the line under each question is read off the screen by its key `spec-hint-<key>` and by the words it holds.
// A choice, several choices, a yes or a no, a number, a text and a day are each drawn. The words are written out here, never read from the catalogue.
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

/// The machine block's words (the same as `goods_hints_equipment_test.dart` holds, written out again: this file reads the SCREEN).
const String _year = 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018';
/// «سنة الصنع (من)» of a WISH says its own words: the oldest model it accepts (a buyer has no plate to read).
const String _wishYear = 'أقدم سنة صنع تقبلها، مثل 2018';
const String _hours = 'من عداد الساعات في المعدة لا الكيلومترات، مثل 4500 ساعة';
const String _powerSource = 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع';
const String _serial = 'مختوم على هيكل المعدة أو لوحتها، وفي الاستمارة إن وُجدت';
const String _herc = 'نعم إن سُجّلت المعدة في المركز التابع لهيئة المواصفات';
const String _hp = 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا';
const String _cabinAc = 'نعم إذا كانت الكابينة مغلقة ومكيّفة، لا إن كانت مكشوفة';
const String _inspection = 'تاريخ انتهاء الشهادة كما هو مكتوب عليها، لا تاريخ إصدارها';
const String _maintenance = 'بالوكالة عند وكيل الماركة المعتمد، وبورشة عند ورشة أخرى';
const String _ownership = 'وثيقة باسم المالك، أو البيان الجمركي إن كانت مستوردة';

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('a sale of an excavator draws a hint under each of its questions, the machine block\'s included', () {
    testWidgets('«فئة الحفار» (a choice), «قدرة المحرك» and «عمق الحفر» (numbers), «خط هيدروليك للمطرقة» and «كابينة مكيفة» (a yes or a no), «الملحقات المرفقة» (several choices), each under its own label and in its own frame', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('excavatorClass'), 'أقرب فئة لوزن التشغيل، أو نوع خاص كالعجل والذراع الطويل');
      expect(hintDrawn('enginePowerHp'), 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا');
      expect(hintDrawn('operatingWeightTon'), 'وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20');
      expect(hintDrawn('bucketCapacityM3'), 'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2');
      expect(hintDrawn('driveType'), 'ما تسير عليه المعدة بنفسها', reason: 'goods B17: it is not offered «ثابت» or «مقطورة», so its words do not name them');
      expect(hintDrawn('cabinAc'), 'نعم إذا كانت الكابينة مغلقة ومكيّفة، لا إن كانت مكشوفة');
      expect(hintDrawn('attachmentsIncluded'), 'الملحقات التي تأتي مع المعدة، واختر كل ما ينطبق');
      expect(hintDrawn('digDepthM'), 'أقصى عمق يصل إليه الحفار، من كتالوجه، مثل 6.5');
      expect(hintDrawn('hammerLine'), 'نعم إذا كان في الحفار خط هيدروليك جاهز لمطرقة الهدم');
      final Finder scope = scopeOf('excavator', ListingOfferType.sale, 'excavatorClass');
      expect(inside(scope, find.text('فئة الحفار')), findsOneWidget);
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-hint-excavatorClass'))), findsOneWidget, reason: 'the hint is in the question\'s own frame, not another\'s');
      final double label = tester.getTopLeft(inside(scope, find.text('فئة الحفار'))).dy;
      final double hint = tester.getTopLeft(find.byKey(const ValueKey<String>('spec-hint-excavatorClass'))).dy;
      final double chip = tester.getTopLeft(inside(scope, find.widgetWithText(ChoiceChip, 'متوسط (15-30 طن)'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(chip));
    });

    testWidgets('the MACHINE BLOCK: «سنة الصنع», «ساعات التشغيل», «مصدر الطاقة», «الرقم التسلسلي (الشاصي)», «مسجّلة في مركز تنظيم المعدات الثقيلة», «حالة الصيانة», «إثبات الملكية» and the day of «صلاحية شهادة الفحص الدوري»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.sale));
      expect(hintDrawn('manufactureYear'), _year);
      expect(hintDrawn('operatingHours'), _hours);
      expect(hintDrawn('powerSource'), _powerSource);
      expect(hintDrawn('serialNumber'), _serial);
      expect(hintDrawn('hercRegistered'), _herc);
      expect(hintDrawn('maintenanceStatus'), _maintenance);
      expect(hintDrawn('ownershipDoc'), _ownership);
      // The day is the form's own field, which draws its hint without the key the shared input gives: found by its words, under its label and above its picker.
      expect(find.text(_inspection), findsOneWidget);
      expect(find.text('صلاحية شهادة الفحص الدوري'), findsOneWidget);
      final double label = tester.getTopLeft(find.text('صلاحية شهادة الفحص الدوري')).dy;
      final double hint = tester.getTopLeft(find.text(_inspection)).dy;
      final double field = tester.getTopLeft(find.byKey(const ValueKey<String>('goods-date-inspectionValidTo'))).dy;
      expect(label, lessThan(hint));
      expect(hint, lessThan(field));
    });
  });

  group('a hire of a mobile crane: the lifting questions and the machine block are drawn under a hire as under a sale', () {
    testWidgets('«الحمولة», «أقصى ارتفاع أو وصول», «أرجل استناد (جكات)», «جدول أحمال متوفر», «صالحة للاستخدام الداخلي», and the machine block\'s', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('mobileCrane', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('capacityTons'), 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته');
      expect(hintDrawn('reachMeters'), 'ارتفاع الرفع أو مدى الذراع بالمتر، كما في كتالوج المعدة');
      expect(hintDrawn('outriggers'), 'نعم إذا كان لها أرجل تمتد لتثبيتها أثناء الرفع');
      expect(hintDrawn('loadChart'), 'نعم إذا كان معها جدول يبيّن الحمولة عند كل ارتفاع ومدى');
      expect(hintDrawn('indoorUse'), 'نعم إذا كانت مصممة للعمل داخل المباني، كالكهربائية');
      expect(hintDrawn('driveType'), 'ما تسير عليه المعدة بنفسها', reason: 'goods B17: it is not offered «ثابت» or «مقطورة», so its words do not name them');
      expect(hintDrawn('manufactureYear'), _year);
      expect(hintDrawn('operatingHours'), _hours);
      expect(hintDrawn('serialNumber'), _serial);
      expect(hintDrawn('powerSource'), _powerSource);
      expect(find.text(_inspection), findsOneWidget);
      // A hire is not asked the engine's «مصدر الطاقة» of a machine without one: this one has one, and is.
      expect(find.text('مصدر الطاقة', skipOffstage: false), findsOneWidget);
    });
  });

  group('a wish to rent a bulldozer: the same questions, the same words under them but the ones a wish words for itself: «سنة الصنع (من)» for the year, and «وزن التشغيل» says what it needs, not a catalogue (goods D2)', () {
    testWidgets('the wish asks the year alone of the machine block, says «سنة الصنع (من)» and the wish\'s own words under it; the questions of the machine only a machine is asked are not drawn', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('bulldozer', ListingOfferType.wantedRent));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('سنة الصنع (من)', skipOffstage: false), findsOneWidget);
      expect(find.text('سنة الصنع', skipOffstage: false), findsNothing, reason: 'the wish says «(من)»: the oldest model it accepts');
      expect(hintDrawn('manufactureYear'), _wishYear);
      // CONTROL (a-key-scoped-finder-skips-its-root): the year\'s hint IS drawn, so the absences below are not a finder that cannot see.
      for (final String key in <String>['operatingHours', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc', 'powerSource']) {
        expect(hintDrawn(key), isNull, reason: key);
      }
      expect(hintDrawn('enginePowerHp'), 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا');
      expect(hintDrawn('operatingWeightTon'), 'وزن المعدة الذي تحتاجه جاهزة للعمل بالطن، مثل 20');
      // A bulldozer has no bucket (C1): the question is declared and not asked, so no hint is drawn for it. CONTROL: its neighbours in the same list, a few lines above and below, are drawn.
      expect(hintDrawn('bucketCapacityM3'), isNull);
      expect(find.byKey(const ValueKey<String>('bulldozer|wantedRent|bucketCapacityM3'), skipOffstage: false), findsNothing);
      expect(find.byKey(const ValueKey<String>('bulldozer|wantedRent|operatingWeightTon'), skipOffstage: false), findsOneWidget);
      expect(hintDrawn('attachmentsIncluded'), 'الملحقات التي تأتي مع المعدة، واختر كل ما ينطبق');
      expect(hintDrawn('cabinAc'), 'نعم إذا كانت الكابينة مغلقة ومكيّفة، لا إن كانت مكشوفة');
    });
  });

  group('«سنة الصنع» of an excavator under each of its four offers: a wish says the oldest model it accepts, a sale and a hire say where the seller reads the year', () {
    // The label and the words are read off the SAME frame (`type|offer|manufactureYear`), so a hint of another question under the label cannot satisfy them.
    Future<void> drawsYear(WidgetTester tester, ListingOfferType offer, {required String label, required String words, required String notLabel, required String notWords}) async {
      await openStepTwo(tester, stepTwoDraft('excavator', offer));
      expect(stepTwoTitle, findsOneWidget);
      final Finder frame = scopeOf('excavator', offer, 'manufactureYear');
      expect(frame, findsOneWidget, reason: offer.name);
      expect(inside(frame, find.text(label)), findsOneWidget, reason: '${offer.name}: «$label»');
      expect(inside(frame, find.text(notLabel)), findsNothing, reason: '${offer.name}: not «$notLabel»');
      expect(inside(frame, find.byKey(const ValueKey<String>('spec-hint-manufactureYear'))), findsOneWidget, reason: '${offer.name}: the hint is in the year\'s own frame');
      expect(hintDrawn('manufactureYear'), words, reason: offer.name);
      expect(hintDrawn('manufactureYear'), isNot(notWords), reason: offer.name);
    }

    testWidgets('a WISH TO BUY: «سنة الصنع (من)» with «أقدم سنة صنع تقبلها، مثل 2018»', (WidgetTester tester) async {
      await drawsYear(tester, ListingOfferType.wantedBuy, label: 'سنة الصنع (من)', words: _wishYear, notLabel: 'سنة الصنع', notWords: _year);
    });

    testWidgets('a WISH TO RENT: «سنة الصنع (من)» with «أقدم سنة صنع تقبلها، مثل 2018»', (WidgetTester tester) async {
      await drawsYear(tester, ListingOfferType.wantedRent, label: 'سنة الصنع (من)', words: _wishYear, notLabel: 'سنة الصنع', notWords: _year);
    });

    testWidgets('a SALE: «سنة الصنع» with «من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018»', (WidgetTester tester) async {
      await drawsYear(tester, ListingOfferType.sale, label: 'سنة الصنع', words: _year, notLabel: 'سنة الصنع (من)', notWords: _wishYear);
    });

    testWidgets('a HIRE: «سنة الصنع» with the same words as a sale', (WidgetTester tester) async {
      await drawsYear(tester, ListingOfferType.rent, label: 'سنة الصنع', words: _year, notLabel: 'سنة الصنع (من)', notWords: _wishYear);
    });
  });

  group('the words of the review\'s table, drawn: a plateless type\'s year, a prop\'s length, a piling rig\'s two questions, a gantry crane\'s kind', () {
    testWidgets('a SALE of steel formwork (no plate, no registration): the year says «من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018», and the maintenance and the inspection their new words', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('steelFormwork', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('manufactureYear'), _year);
      expect(hintDrawn('maintenanceStatus'), _maintenance);
      expect(find.text(_inspection), findsOneWidget);
      // A thing with no engine is not asked the registration: the words below are the block\'s, never a hint without a question.
      expect(hintDrawn('hercRegistered'), isNull);
      expect(find.byKey(const ValueKey<String>('steelFormwork|sale|hercRegistered'), skipOffstage: false), findsNothing);
    });

    testWidgets('a HIRE of a prop jack: «الطول» says the piece\'s length and the longest it extends to', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('propJack', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('lengthM'), 'طول القطعة بالمتر، أو أقصى طول لها إن كانت تُمدّ، مثل 3');
    });

    testWidgets('a SALE of a piling rig: «أقصى قطر وتد» and «أقصى عمق» say what the rig carries out, and the machine block\'s registration its new words', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('pilingRig', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('maxPileDiameterMm'), 'أكبر قطر وتد تنفّذه المعدة بالمليمتر، مثل 1200');
      expect(hintDrawn('maxPileDepthM'), 'أعمق وتد تنفّذه المعدة بالمتر كما في كتالوجها، مثل 40');
      expect(hintDrawn('hercRegistered'), _herc);
      expect(hintDrawn('enginePowerHp'), _hp);
      expect(hintDrawn('cabinAc'), _cabinAc);
    });

    testWidgets('a SALE of a gantry crane: «النوع» says what the crane hangs from', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('gantryCrane', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('gantryKind'), 'بحسب ما تُعلّق عليه الرافعة من جسر أو بوابة أو ذراع');
    });

    testWidgets('a HIRE of a tower crane: «طول الذراع» says where the jib is measured from', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('towerCrane', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('jibLengthM'), 'من محور البرج إلى طرف الذراع، كما في الكتالوج، مثل 50');
    });
  });

  group('a sale of a portable cabin: a thing with no engine is asked four of the machine block\'s questions, and a cabin\'s own', () {
    testWidgets('«النوع» and «المقاس» (a cabin\'s metres), and the year, the inspection, the maintenance and the proof of ownership; not the hours, the serial number or the registration', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('portableCabin', ListingOfferType.sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('cabinKind'), 'بحسب ما يُستخدم فيه الكرفان في الموقع');
      expect(hintDrawn('dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م');
      expect(hintDrawn('manufactureYear'), _year);
      expect(hintDrawn('maintenanceStatus'), _maintenance);
      expect(hintDrawn('ownershipDoc'), _ownership);
      expect(find.text(_inspection), findsOneWidget);
      // CONTROL: the frames are keyed `type|offer|key`, and the year\'s is found, so the absences below are not a finder that cannot see.
      expect(find.byKey(const ValueKey<String>('portableCabin|sale|manufactureYear'), skipOffstage: false), findsOneWidget);
      for (final String key in <String>['operatingHours', 'serialNumber', 'hercRegistered', 'powerSource']) {
        expect(hintDrawn(key), isNull, reason: '$key: a cabin has no engine (CONTROL: the year\'s hint above is drawn)');
        expect(find.byKey(ValueKey<String>('portableCabin|sale|$key'), skipOffstage: false), findsNothing, reason: key);
      }
    });
  });

  group('a hire of a generator set (the machine block outside the equipment family)', () {
    testWidgets('«مصدر الطاقة» says the generator\'s own words under a generator that is hired (the fuel of its engine, not the machine block\'s), beside the generator\'s own «القدرة»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('generatorSet', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(hintDrawn('powerSource'), 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته');
      expect(hintDrawn('powerSource'), isNot(_powerSource), reason: 'not the machine block\'s words');
      expect(hintDrawn('powerKva'), 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100');
      // The generator set takes no serial number from the block: it is not of the family that is asked it (CONTROL: its own «مصدر الطاقة» frame is found under the same key). Since goods catalogue C4 it asks its OWN year and hours, with the words
      // of a generator for the hours: «من عداد ساعات المولد، مثل 4500 ساعة», and the machine block\'s year words, as every machine says them.
      expect(find.byKey(const ValueKey<String>('generatorSet|rent|powerSource'), skipOffstage: false), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('generatorSet|rent|serialNumber'), skipOffstage: false), findsNothing, reason: 'serialNumber');
      for (final String key in <String>['manufactureYear', 'operatingHours']) {
        expect(find.byKey(ValueKey<String>('generatorSet|rent|$key'), skipOffstage: false), findsOneWidget, reason: key);
      }
      expect(hintDrawn('operatingHours'), 'من عداد ساعات المولد، مثل 4500 ساعة');
      expect(hintDrawn('operatingHours'), isNot(_hours), reason: 'not the machine block\'s words (a vehicle\'s kilometres)');
      expect(hintDrawn('manufactureYear'), _year);
      expect(find.text('ساعات التشغيل', skipOffstage: false), findsOneWidget);
      expect(find.text('سنة الصنع', skipOffstage: false), findsOneWidget);
    });
  });

  group('a hire of scaffolding and a sale of it: «التركيب والفك» under a hire, «التركيب والفك مشمول» under the price of a sale', () {
    testWidgets('a HIRE of a scaffold draws «التركيب والفك» with the words of a hire, and the sale\'s «التركيب والفك مشمول» is not asked', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('scaffoldFrame', ListingOfferType.rent));
      expect(hintDrawn('installDismantle'), 'من يركّبها ويفكّها عند المستأجر، وهل في ذلك رسوم');
      expect(hintDrawn('systemType'), 'بحسب طريقة ربط الأعمدة والعوارض ببعضها');
      expect(hintDrawn('maxHeightM'), 'أعلى ارتفاع للسقالة بحسب بيانات المصنع بالمتر، مثل 12');
      expect(hintDrawn('galvanized'), 'نعم إذا كانت القطع مغطاة بطبقة زنك ضد الصدأ');
      expect(hintDrawn('installationIncluded'), isNull, reason: 'a hire asks «التركيب والفك», not «مشمول»');
    });

    testWidgets('step 3 of a SALE of scaffolding: «التركيب والفك مشمول» is a price term and draws its hint under the price', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('scaffoldFrame', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'قطعة', 'quantity': '40'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.text('التركيب والفك مشمول'), findsOneWidget);
      expect(hintDrawn('installationIncluded'), 'نعم إذا كان السعر يشمل تركيب السقالة وفكها في الموقع');
    });
  });
}
