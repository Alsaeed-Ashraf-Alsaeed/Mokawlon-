// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT A GOOD'S PRICE IS PER, now that the form no longer asks «السعر لكل» (goods plan B4; before it, pathwalk item 30 / the walk's F42, 25 Nov 2026). The row of choices was the mistake: it offered «الإجمالي» and the
// hour, day, week and month to any good. A SALE is priced per the unit the seller picked, or not at all; a RENT per one of the six periods; and the form never writes a total or an hour on a sale. This file holds, from
// the plan's own words: the price line each stored pairing reads as, the server's sentence for the one pairing the form no longer makes (an old build might), that sentence reaching the form when the API refuses
// with it, and that «السعر لكل» is nowhere on step 3 of any mode.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';

Listing _line(String offer, ListingPriceUnit unit, {num quantity = 0, String type = 'cement', String unitWord = 'طن'}) => Listing.fromJson(<String, dynamic>{
      'title': 'x', 'category': type, 'offerType': offer, 'price': 2990, 'unit': unitWord, 'quantity': quantity,
      'priceUnit': priceUnitToJson(unit), 'date': '2026-09-01 10:00:00.000000', 'status': 'approved',
    }, id: 'M1');

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('the price line of a good, by what it is priced per (goods B2, B4)', () {
    test('A SALE says its unit; a rent says its period; a wish says «الميزانية» — each from the pairing the form writes', () {
      expect(_line('sale', ListingPriceUnit.perUnit).priceLabel, '2,990 ريال / طن');
      expect(_line('rent', ListingPriceUnit.perHour, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / ساعة');
      expect(_line('rent', ListingPriceUnit.perDay, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / يوم');
      expect(_line('rent', ListingPriceUnit.perWeek, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / أسبوع');
      expect(_line('rent', ListingPriceUnit.perMonth, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / شهر');
      expect(_line('rent', ListingPriceUnit.perSixMonths, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / 6 أشهر');
      expect(_line('rent', ListingPriceUnit.perYear, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / سنة');
      expect(_line('wantedBuy', ListingPriceUnit.perUnit).priceLabel, 'الميزانية 2,990 ريال / طن');
      expect(_line('wantedRent', ListingPriceUnit.perMonth, type: 'excavator', unitWord: '').priceLabel, 'الميزانية 2,990 ريال / شهر');
    });

    test('THE OLD KEYS READ AS THE PERIOD THEIR KEY IS NAMED FOR when a good stores none (the four old rents, priced as a total)', () {
      expect(_line('dailyRent', ListingPriceUnit.total, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / يوم');
      expect(_line('weeklyRent', ListingPriceUnit.total, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / أسبوع');
      expect(_line('monthlyRent', ListingPriceUnit.total, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / شهر');
      expect(_line('withOperator', ListingPriceUnit.total, type: 'excavator', unitWord: '').priceLabel, '2,990 ريال / يوم');
    });
  });

  group('the API\'s refusal of a time unit on an offer that is not a hire', () {
    test('HAS ITS SENTENCE, in both tables, and it is not the generic line', () {
      // B12a's words (the owner, 9 Dec 2026: «2-reword and you pick the best»): all six periods, and the unit price where «الإجمالي» was.
      const String said = 'السعر بالساعة أو باليوم أو بالأسبوع أو بالشهر أو لستة أشهر أو بالسنة للإيجار فقط. للبيع أو الشراء اكتب سعر الوحدة الواحدة';
      expect(kApiMessages['price_unit_not_for_offer'], said);
      expect(kApiConflictMessages['price_unit_not_for_offer'], said);
      expect(
          apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_unit_not_for_offer', 'field': 'priceUnit'})),
          said);
    });

    testWidgets('A SEND THE SERVER REFUSES that way says it on the form, in its own sentence — not the general one', (WidgetTester tester) async {
      // The form would not send it; a stale build, or a client that did, gets the server\'s word and the seller reads what to change.
      const String said = 'السعر بالساعة أو باليوم أو بالأسبوع أو بالشهر أو لستة أشهر أو بالسنة للإيجار فقط. للبيع أو الشراء اكتب سعر الوحدة الواحدة';
      const String general = 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى';
      final ApiWrites api = await openGoodsForm(tester,
          draft: <String, dynamic>{
            ...placeAndTitleDraft(),
            'typeKey': 'cement',
            'offer': 'sale',
            'specs': <String, dynamic>{...filledSpecs(kListingTypes['cement']!, ListingOfferType.sale), 'packaging': 'جامبو باج'},
            'unit': 'طن',
            'quantity': '500',
            'price': '2990',
          },
          refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_unit_not_for_offer', 'field': 'priceUnit'}));
      await nextStep(tester, 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(<int>[find.text(said).evaluate().length, find.text(general).evaluate().length], <int>[1, 0]);
      expect(api.published, isEmpty);
    });
  });

  group('«السعر لكل» is not asked any more', () {
    testWidgets('STEP 3 OF EVERY MODE HAS NO «السعر لكل» ROW, no «الإجمالي» and no «لكل …» choice: the price is per what was picked above it', (WidgetTester tester) async {
      for (final (String, ListingOfferType) c in <(String, ListingOfferType)>[
        ('cement', ListingOfferType.sale),
        ('excavator', ListingOfferType.rent),
        ('cement', ListingOfferType.wantedBuy),
        ('excavator', ListingOfferType.wantedRent),
      ]) {
        await openGoodsForm(tester, draft: <String, dynamic>{
          ...placeAndTitleDraft(),
          'typeKey': c.$1,
          'offer': c.$2.name,
          'specs': filledSpecs(kListingTypes[c.$1]!, c.$2),
        });
        await nextStep(tester, 2);
        expect(find.textContaining('الخطوة 3 من 5'), findsOneWidget, reason: '${c.$1} ${c.$2.name}: the third step');
        for (final String w in <String>['السعر لكل', 'الإجمالي', 'لكل وحدة', 'لكل طن', 'لكل ساعة', 'لكل يوم', 'لكل أسبوع', 'لكل شهر', 'لكل 6 أشهر', 'لكل سنة']) {
          expect(find.text(w), findsNothing, reason: '${c.$1} ${c.$2.name}: «$w»');
        }
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }
    });
  });
}
