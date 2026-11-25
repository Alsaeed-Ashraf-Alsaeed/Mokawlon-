// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What «حدد مواعيد التنفيذ» / «حدد السعر» sends for the milestones where the price STANDS (offrw B2 review, A-F7): no note. The door reads
// the offer's own milestones back and compares a note only when the key is PRESENT (0513 :280, `e.v ? 'note'`), and the list it writes
// is the stored one (:284). The app re-normalises a note on the way in (`ProposedStage.fromJson` runs `clampRoundNote`: trim, collapse),
// so a stored note with a newline or a double space would never match the app's copy of it: `stages_changed`, on every press.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/quotes_api.dart' show priceDraftToApi;
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart' show QuoteSheetValues;
import 'package:real_state/ui/widgets/quotes/set_price.dart';

import 'offer_edits_support.dart';

/// The contractor's offer with NO length and no dates, its milestones as given.
ServiceApplication _bare({num price = 0, List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': 'pending', 'price': price, 'filedPrice': price,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'warranty': '', 'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none',
      'rounds': <Map<String, dynamic>>[], 'durationDays': 0, 'priceMode': 'total',
      if (stages.isNotEmpty) 'proposedStages': stages,
    });

void main() {
  group('where the price stands the milestones go without their notes', () {
    // The server reads the offer's own milestones back and compares a note only when the key is PRESENT (0513 :280, `e.v ? 'note'`);
    // the list it writes is the stored one (:284). `ProposedStage.fromJson` trims and collapses a note on the way in, so a stored note
    // with a newline or a double space would never match the app's copy of it: stages_changed, on every press.
    ServiceApplication offer({num price = 40000}) => _bare(price: price, stages: offerTestStages());
    QuoteSheetValues values() => QuoteSheetValues(
          total: 99,
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          stages: <ProposedStage>[
            ProposedStage(id: 'k1', title: 'الحفر', amount: 25000, note: 'أعمال الحفر', endsOn: '2026-12-10'),
            ProposedStage(id: 'k2', title: 'التشطيب', amount: 15000, endsOn: '2026-12-31'),
          ],
        );

    test('THE PRICE STANDS: each milestone is its key, name, amount, length and the new end day; no note', () {
      final OfferPriceDraft draft = setPriceDraftOf(values(), offer());
      expect(draft.price, isNull, reason: 'the price stands');
      final List<dynamic> stages = priceDraftToApi(draft)['proposedStages'] as List<dynamic>;
      expect(stages, hasLength(2));
      for (final dynamic s in stages) {
        expect((s as Map<String, dynamic>).containsKey('note'), isFalse, reason: 'a note is the stored one: not sent back, normalised');
        expect(s.keys.toSet(), <String>{'stageKey', 'title', 'amount', 'durationDays', 'endsOn'});
      }
      expect((stages.first as Map<String, dynamic>)['endsOn'], '2026-12-10');
    });

    test('THE PRICE IS OWED: the sheet\'s own milestones go with their notes (CONTROL: this is the contractor\'s own list)', () {
      final OfferPriceDraft draft = setPriceDraftOf(values(), _bare(price: 0, stages: offerTestStages()));
      expect(draft.price, 99);
      final List<dynamic> stages = priceDraftToApi(draft)['proposedStages'] as List<dynamic>;
      expect((stages.first as Map<String, dynamic>)['note'], 'أعمال الحفر');
      expect((stages.last as Map<String, dynamic>)['note'], '');
    });
  });
}
