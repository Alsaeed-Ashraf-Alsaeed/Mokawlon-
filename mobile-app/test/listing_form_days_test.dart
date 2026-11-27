// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE THREE DATE QUESTIONS OF THE GOODS FORM (goods plan B5; F40): «تاريخ الإنتاج أو التشغيلة», «صلاحية شهادة الفحص الدوري» and «مطلوب قبل تاريخ» open a date picker and store YYYY-MM-DD in western digits; a question that
// is not required can be cleared; an old row's free text is shown as it was written, and is never refused.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteNow;

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
    quoteNow = DateTime.now;
  });

  group('the three date questions open a picker and store YYYY-MM-DD (F40)', () {
    Future<ApiWrites> open(WidgetTester tester, String type, ListingOfferType offer, {Map<String, dynamic> specs = const <String, dynamic>{}, Map<String, dynamic> extra = const <String, dynamic>{}}) async {
      quoteNow = () => DateTime.utc(2026, 11, 27, 9);
      // The date picker is Material: it needs the Material words of the language it is drawn in.
      return openGoodsForm(tester, draft: stepTwoDraft(type, offer, specs: specs, extra: extra), screen: kTallStep, openOnStep: 1, localized: true);
    }

    // Cement is sold by the bag, the pallet or the ton: a draft of a sale of it holds ten bags.
    const Map<String, dynamic> bags = <String, dynamic>{'unit': 'كيس', 'quantity': '10'};

    DatePickerDialog dialog(WidgetTester tester) => tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));

    testWidgets('«تاريخ الإنتاج أو التشغيلة» of a sale of cement: a field that says «اختر اليوم», opens a picker from 15 years ago to today, and the day picked is stored with western digits and shown as the app says a day', (WidgetTester tester) async {
      final ApiWrites api = await open(tester, 'cement', ListingOfferType.sale, extra: bags);
      expect(find.text('تاريخ الإنتاج أو التشغيلة'), findsOneWidget);
      expect(find.descendant(of: scopeOf('cement', ListingOfferType.sale, 'batchDate'), matching: find.byType(TextField), skipOffstage: false), findsNothing, reason: 'not a text box');
      expect(find.byKey(const ValueKey<String>('goods-date-text-batchDate')), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, 'اختر اليوم');
      expect(find.byKey(const ValueKey<String>('goods-date-clear-batchDate')), findsNothing, reason: 'nothing to clear');
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-batchDate')));
      await tester.pumpAndSettle();
      expect(dialog(tester).firstDate, DateTime(2011, 11, 27));
      expect(dialog(tester).lastDate, DateTime(2026, 11, 27));
      expect(dialog(tester).initialDate, DateTime(2026, 11, 27));
      await tester.tap(find.text('تم'));
      await tester.pumpAndSettle();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, '27 نوفمبر', reason: 'the app\'s day words: «27 نوفمبر», the year only when it is not this one\'s');
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['batchDate'], '2026-11-27', reason: 'YYYY-MM-DD in western digits');
    });

    testWidgets('THE CLEAR BUTTON takes the day away (a question that is not required has one), and nothing is sent for it', (WidgetTester tester) async {
      final ApiWrites api = await open(tester, 'cement', ListingOfferType.sale, specs: <String, dynamic>{'batchDate': '2024-03-05'}, extra: bags);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, '5 مارس 2024');
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-clear-batchDate')));
      await tester.pump();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, 'اختر اليوم');
      expect(find.byKey(const ValueKey<String>('goods-date-clear-batchDate')), findsNothing);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('batchDate')));
    });

    testWidgets('AN OLD FREE-TEXT ANSWER, on an edit, is shown as it was written, is not refused, and is replaced by a day when one is picked', (WidgetTester tester) async {
      quoteNow = () => DateTime.utc(2026, 11, 27, 9);
      final Listing old = savedListing(
        type: 'cement',
        offer: ListingOfferType.sale,
        priceUnit: ListingPriceUnit.perUnit,
        unit: 'كيس',
        quantity: 100,
        price: 20,
        specs: <String, dynamic>{...filledSpecs(kListingTypes['cement']!, ListingOfferType.sale), 'batchDate': 'دفعة يناير الماضي'},
      );
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1, localized: true);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, 'دفعة يناير الماضي');
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'a text an old row was published with is not refused');
      await prevStep(tester);
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-batchDate')));
      await tester.pumpAndSettle();
      expect(dialog(tester).initialDate, DateTime(2026, 11, 27), reason: 'nothing to open on but today');
      await tester.tap(find.text('تم'));
      await tester.pumpAndSettle();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-batchDate'))).data, '27 نوفمبر');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['batchDate'], '2026-11-27');
    });

    testWidgets('«صلاحية شهادة الفحص الدوري» of a machine runs from 2 years ago to 10 years ahead, and opens on a day it holds', (WidgetTester tester) async {
      await open(tester, 'excavator', ListingOfferType.sale, specs: <String, dynamic>{'inspectionValidTo': '2030-06-15'});
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-inspectionValidTo'))).data, '15 يونيو 2030');
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-inspectionValidTo')));
      await tester.pumpAndSettle();
      expect(dialog(tester).firstDate, DateTime(2024, 11, 27));
      expect(dialog(tester).lastDate, DateTime(2036, 11, 27));
      expect(dialog(tester).initialDate, DateTime(2030, 6, 15));
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('goods-date-text-inspectionValidTo'))).data, '15 يونيو 2030', reason: 'cancelling keeps the day');
    });

    testWidgets('«مطلوب قبل تاريخ» of a wish runs from today to 2 years ahead', (WidgetTester tester) async {
      await open(tester, 'excavator', ListingOfferType.wantedBuy);
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-neededByDate')));
      await tester.pumpAndSettle();
      expect(dialog(tester).firstDate, DateTime(2026, 11, 27));
      expect(dialog(tester).lastDate, DateTime(2028, 11, 27));
      expect(dialog(tester).helpText, 'مطلوب قبل تاريخ');
    });
  });


  group('the range of each date, by hand (listingDateRange)', () {
    final DateTime today = DateTime.utc(2026, 11, 27);

    test('batch date: 15 years back to today; inspection: 2 years back to 10 ahead; needed by: today to 2 ahead; nothing else is a day', () {
      expect(listingDateRange('batchDate', today), (first: DateTime.utc(2011, 11, 27), last: today));
      expect(listingDateRange('inspectionValidTo', today), (first: DateTime.utc(2024, 11, 27), last: DateTime.utc(2036, 11, 27)));
      expect(listingDateRange('neededByDate', today), (first: today, last: DateTime.utc(2028, 11, 27)));
      expect(listingDateRange('neededDuration', today), isNull);
      expect(listingDateRange('manufactureYear', today), isNull);
      expect(kListingDateKeys, <String>{'batchDate', 'inspectionValidTo', 'neededByDate'});
    });

    test('a stored day is YYYY-MM-DD, western digits, a day that exists; anything else is an old free text', () {
      for (final String day in <String>['2026-11-27', '2024-02-29', '1999-01-01']) {
        expect(isListingDay(day), isTrue, reason: day);
      }
      for (final String text in <String>['', 'دفعة يناير', '2026-13-01', '2026-02-30', '2023-02-29', '٢٠٢٦-١١-٢٧', '2026-1-5', '2026/11/27', ' 2026-11-27', '2026-11-27 ']) {
        expect(isListingDay(text), isFalse, reason: text);
      }
    });
  });
}
