// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// STEP 2 OF THE PUBLISH FORM, DRAWN AND WALKED PER MODE (goods plan B5; PLAN.md §3.2, §5.2, §11 S21-S23): what a hire of scaffolding, a hire of a machine and a wish for a machine are asked, and what of it
// is sent. The form is opened on its second step over a draft, as a seller returning to it finds it, and walked with taps. `hitTestWarningShouldBeFatal` is on, so a tap that misses fails the test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('S21: a hire of scaffolding', () {
    testWidgets('asks «التركيب والفك» (three answers, its hint) and no operator, no shift, no fuel, no warranty, no lead time, no unloading; the line under the title says what is marked', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('scaffoldFrame', ListingOfferType.rent));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('مواصفات سقالات معدنية'), findsOneWidget);
      expect(find.text('أسئلة عن سقالات معدنية. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك'), findsOneWidget);
      expect(find.text('التركيب والفك'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('spec-hint-installDismantle')), findsOneWidget);
      expect(find.text('من يركّبها في موقع المستأجر ويفكّها بعد انتهاء الإيجار، وهل لذلك رسوم'), findsOneWidget);
      expect(chipsOf(tester, scopeOf('scaffoldFrame', ListingOfferType.rent, 'installDismantle')), <String>['مشمول', 'على المستأجر', 'برسوم إضافية', 'أخرى']);
      for (final String never in <String>['التأجير مع مشغّل', 'ساعات الوردية', 'الوقود على', 'مدة الضمان', 'مدة التوريد', 'التنزيل والتفريغ', 'التركيب والفك مشمول', 'السعر شامل التوصيل', 'نطاق التوصيل']) {
        expect(find.text(never, skipOffstage: false), findsNothing, reason: never);
      }
      // What a hire still asks: where the machine goes, how long it is hired for, who maintains it, who insures it.
      for (final String asked in <String>['نطاق الخدمة', 'أقل مدة إيجار', 'الصيانة والأعطال على', 'التأمين', 'التوفر', 'الحالة']) {
        expect(find.text(asked, skipOffstage: false), findsOneWidget, reason: asked);
      }
      expect(find.text('إلى أين تنقل المعدة للمستأجر'), findsOneWidget);
    });

    testWidgets('«التركيب والفك» answered is sent; what a draft held of the operator, the fuel and the warranty is not (S21, S22)', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(
        tester,
        stepTwoDraft('scaffoldFrame', ListingOfferType.rent, specs: <String, dynamic>{'installDismantle': 'على المستأجر', 'withOperator': 'مع مشغل', 'shiftHours': 8, 'fuelResponsibility': 'المؤجر', 'warrantyMonths': 6, 'leadTimeDays': 3, 'installationIncluded': true}),
      );
      await nextStep(tester, 3);
      await sendForm(tester);
      final Map<String, dynamic> specs = sentOne(api).specs;
      expect(specs['installDismantle'], 'على المستأجر');
      for (final String dropped in <String>['withOperator', 'shiftHours', 'fuelResponsibility', 'warrantyMonths', 'leadTimeDays', 'installationIncluded']) {
        expect(specs, isNot(contains(dropped)), reason: dropped);
      }
      expect(specs['minRentalPeriod'], isNotNull, reason: 'the hire\'s least period is still sent');
    });

    testWidgets('«التركيب والفك» is NOT asked of a sale of the same scaffolding, nor of a wish', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('scaffoldFrame', ListingOfferType.sale));
      expect(find.text('التركيب والفك', skipOffstage: false), findsNothing);
    });
  });

  group('S22: a hire of a machine', () {
    testWidgets('asks «التأجير مع مشغّل» (required), the shift hours and the fuel; «نطاق الخدمة»; «التوفر» offers two answers and «أخرى»; «أقل مدة إيجار» offers the periods in the order of their length', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent));
      for (final String asked in <String>['التأجير مع مشغّل', 'ساعات الوردية', 'الوقود على', 'نطاق الخدمة']) {
        expect(find.text(asked, skipOffstage: false), findsOneWidget, reason: asked);
      }
      expect(find.text('نطاق التوصيل', skipOffstage: false), findsNothing, reason: 'a hire calls it «نطاق الخدمة»');
      for (final String never in <String>['مدة التوريد', 'التنزيل والتفريغ', 'مدة الضمان', 'السعر شامل التوصيل']) {
        expect(find.text(never, skipOffstage: false), findsNothing, reason: never);
      }
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.rent, 'availability')), <String>['متوفر الآن', 'متوفر حسب الطلب', 'أخرى']);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.rent, 'minRentalPeriod')), <String>['ساعة', 'يوم', 'أسبوع', 'شهر', 'ستة أشهر', 'سنة', 'مدة المشروع', 'أخرى']);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.rent, 'condition')), <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد'], reason: 'no «سكراب», no «فائض مشروع», no «أي حالة» for a hire; and no «أخرى»: the board filters on it');
      // The operator is required: it is marked.
      final Finder operator = scopeOf('excavator', ListingOfferType.rent, 'withOperator');
      expect(inside(operator, find.text(' *')), findsOneWidget);
    });

    testWidgets('an old hire of half a day, with a «3 أشهر» least period, shows what it answered, and is not refused', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent, specs: <String, dynamic>{'minRentalPeriod': 'نصف يوم'}));
      final Finder scope = scopeOf('excavator', ListingOfferType.rent, 'minRentalPeriod');
      expect(chipsOf(tester, scope), contains('نصف يوم'), reason: 'the stored answer stays on screen so it can be seen and changed');
      expect(chipsOf(tester, scope), isNot(contains('3 أشهر')));
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget);
    });
  });

  group('S23: a wish for a machine', () {
    testWidgets('to hire: every question optional, so the line says so; «الحالة المقبولة» with «أي حالة»; «سنة الصنع (من)»; «المشغّل»; no serial number, no ownership proof, no HERC, no supply block', (WidgetTester tester) async {
      // «نطاق الطلب» holds the old answer a draft was filled with (a retired «توريد فقط» would stay on screen so it can be seen): a hire's own is picked.
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.wantedRent, specs: <String, dynamic>{'requestScope': 'تأجير مع مشغل'}));
      expect(find.text('أسئلة عن حفار / بوكلين. كلها اختيارية، وتساعد البائعين على فهم ما تحتاجه'), findsOneWidget);
      expect(starCount(), 0, reason: 'nothing is marked required');
      expect(find.text('الحالة المقبولة'), findsOneWidget);
      expect(find.text('الحالة', skipOffstage: false), findsNothing);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.wantedRent, 'condition')), <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد', 'أي حالة'],
          reason: 'a wish to hire is not offered «سكراب» or «فائض مشروع»: no hire offers them (F12)');
      expect(find.text('سنة الصنع (من)'), findsOneWidget);
      expect(find.text('المشغّل'), findsOneWidget);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.wantedRent, 'requestScope')), <String>['تأجير بدون مشغل', 'تأجير مع مشغل', 'أخرى']);
      expect(find.text('المدة المطلوبة'), findsOneWidget);
      expect(find.text('مطلوب نقلها للموقع'), findsOneWidget);
      expect(find.text('مطلوب قبل تاريخ'), findsOneWidget);
      for (final String never in <String>['الرقم التسلسلي (الشاصي)', 'إثبات الملكية', 'مسجّلة في مركز تنظيم المعدات الثقيلة', 'ساعات التشغيل', 'صلاحية شهادة الفحص الدوري', 'التوفر', 'نطاق التوصيل', 'نطاق الخدمة', 'مدة الضمان', 'مدة التوريد', 'التنزيل والتفريغ', 'أقل مدة إيجار', 'مطلوب التوصيل للموقع', 'نطاق الطلب']) {
        expect(find.text(never, skipOffstage: false), findsNothing, reason: never);
      }
    });

    testWidgets('to buy: «نطاق الطلب» is required, so the line says what is marked and that the rest is optional', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.wantedBuy));
      expect(find.text('أسئلة عن حفار / بوكلين. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه'), findsOneWidget);
      expect(starCount(), 1);
      expect(inside(scopeOf('excavator', ListingOfferType.wantedBuy, 'requestScope'), find.text(' *')), findsOneWidget);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.wantedBuy, 'requestScope')), <String>['توريد فقط', 'توريد وتركيب', 'أخرى']);
      expect(find.text('مطلوب التوصيل للموقع'), findsOneWidget);
      expect(find.text('المدة المطلوبة', skipOffstage: false), findsNothing);
    });

    testWidgets('an «أخرى» type\'s «حدد الصنف» stays required for a wish, and is the one thing marked', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherMiscEquipment', ListingOfferType.wantedRent));
      // The type is called «أخرى», which says nothing of the seller's own item: the title and the line speak of «صنفك» (F9).
      expect(find.text('مواصفات صنفك'), findsOneWidget);
      expect(find.text('أسئلة عن صنفك من معدات أخرى. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه'), findsOneWidget);
      expect(find.text('مواصفات أخرى'), findsNothing);
      expect(starCount(), 1);
    });

    testWidgets('what a draft held of a machine\'s serial number, HERC and delivery scope is not sent as a wish\'s, and a wish carries no delivery', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(
        tester,
        stepTwoDraft('excavator', ListingOfferType.wantedRent, specs: <String, dynamic>{'serialNumber': 'XYZ', 'hercRegistered': true, 'deliveryScope': 'داخل المدينة', 'warrantyMonths': 12, 'requestScope': 'تأجير مع مشغل', 'manufactureYear': 2018}),
      );
      await nextStep(tester, 3);
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(sent.specs.keys.toSet(), <String>{'excavatorClass', 'condition', 'sellerKind', 'requestScope', 'manufactureYear'}, reason: 'what a wish asks, and nothing of the supply block, the machine block or the hire');
      expect(sent.specs['requestScope'], 'تأجير مع مشغل');
      expect(sent.deliveryAvailable, isFalse, reason: 'the scope a wish never asked is not read off the draft for the board');
    });
  });

}
