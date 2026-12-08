// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B10, THE RENT HALF (RT2; owner, 25 Nov 2026, D3: «it can be rated more than one time» — a rental is rated once per rental,
// and a rented good is closed until its owner makes it «متاح للتأجير مرة أخرى»). A good on offer for rent is agreed in a rental's
// words, «استئجار السلعة» where a sale says «أخذ السلعة»: on the strip, in the dialog, on the banner, as the server's notices are
// (0561). A sale's words, a property's, and a deal from a server before RT2 (no `rent`, no `goodRent`) are today's, byte for byte:
// the literals below are what the builders returned before RT2.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/deals/deal_tasks_banner.dart';

const String _n = 'سعيد';
const String _t = 'حفارة كاتربيلر';

Deal _deal({bool rent = false, DealThing thing = DealThing.good, DealPhase phase = DealPhase.proposed, DealSide mine = DealSide.taker}) =>
    Deal(
      id: 'd1',
      thing: thing,
      advertId: 'g1',
      advertTitle: _t,
      phase: phase,
      mine: mine,
      proposedAt: DateTime.utc(2026, 12, 8),
      rent: rent,
    );

DealCandidate _offer({bool rent = false, DealThing thing = DealThing.good, String id = 'g1'}) =>
    DealCandidate(thing: thing, advertId: id, title: _t, rent: rent);

DealTask _task({bool rent = false, DealThing thing = DealThing.good, String title = _t}) =>
    DealTask(dealId: 'd1', thing: thing, title: title, threadId: 'c1', at: DateTime.utc(2026, 12, 8), rent: rent);

Map<String, dynamic> _wireDeal(String kind, Object? goodRent, {bool absent = false}) => <String, dynamic>{
      'id': 'd1', 'kind': kind, 'state': 'proposed', 'mine': 'taker', 'proposedAt': '2026-12-08T10:00:00.000Z', 'answeredAt': null,
      'review': null, 'canRate': false,
      if (kind == 'good') ...<String, dynamic>{'goodId': 'g1', 'goodTitle': _t} else ...<String, dynamic>{'propertyId': 'p1', 'propertyTitle': _t},
      if (!absent) 'goodRent': goodRent,
    };

void main() {
  group('1. EVERY BUILDER: a rental says «استئجار»; a sale and a property say today\'s words, byte for byte', () {
    test('the publisher\'s subtitle', () {
      expect(dealProposeSubtitle(DealThing.good, rent: true), 'تأكيد استئجار السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(DealThing.good), 'تأكيد أخذ السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(DealThing.property), 'تأكيد أخذ العقار يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(null), 'تأكيد الاتفاق يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(DealThing.property, rent: true), dealProposeSubtitle(DealThing.property), reason: 'a property is never a rental');
    });

    test('the dialog\'s title and body: a rental is closed until «متاح للتأجير مرة أخرى» (D3)', () {
      expect(dealDialogTitle(DealThing.good, rent: true), 'تأكيد استئجار السلعة');
      expect(dealDialogTitle(DealThing.good), 'تأكيد أخذ السلعة');
      expect(dealDialogTitle(DealThing.property), 'تأكيد أخذ العقار');
      expect(dealDialogBody(_n, rent: true),
          'سيُغلق الإعلان حتى تختار «متاح للتأجير مرة أخرى» في «عروضي»، ويُطلب من $_n تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.');
      expect(dealDialogBody(_n), 'سيُغلق الإعلان، ويُطلب من $_n تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.');
      expect(dealDialogBody(_n, rent: true), contains(kListingRentAgain), reason: 'the dialog names the sheet\'s own words');
    });

    test('the waiting band, with and without the ad\'s name', () {
      expect(dealWaitingText(_n, '', thing: DealThing.good, rent: true), 'بانتظار تأكيد $_n لاستئجار السلعة');
      expect(dealWaitingText(_n, _t, thing: DealThing.good, rent: true), 'بانتظار تأكيد $_n لاستئجار «$_t»');
      expect(dealWaitingText(_n, '', thing: DealThing.good), 'بانتظار تأكيد $_n لأخذ السلعة');
      expect(dealWaitingText(_n, _t, thing: DealThing.good), 'بانتظار تأكيد $_n لأخذ «$_t»');
      expect(dealWaitingText(_n, ''), 'بانتظار تأكيد $_n لأخذ العقار');
      expect(dealWaitingText(_n, _t, rent: true), 'بانتظار تأكيد $_n لأخذ «$_t»', reason: 'a property is never a rental');
    });

    test('the question and its yes', () {
      expect(dealAnswerTitle(_n, thing: DealThing.good, rent: true), '$_n يؤكد أنك استأجرت السلعة. هل هذا صحيح؟');
      expect(dealAnswerTitle(_n, thing: DealThing.good), '$_n يؤكد أنك أخذت السلعة. هل هذا صحيح؟');
      expect(dealAnswerTitle(_n), '$_n يؤكد أنك أخذت العقار. هل هذا صحيح؟');
      expect(dealYes(DealThing.good, rent: true), 'نعم، استأجرت السلعة');
      expect(dealYes(DealThing.good), 'نعم، أخذت السلعة');
      expect(dealYes(DealThing.property), 'نعم، أخذت العقار');
      expect(dealYes(DealThing.property, rent: true), 'نعم، أخذت العقار');
    });

    test('confirmed and declined', () {
      expect(dealConfirmedTaker(_t, thing: DealThing.good, rent: true), 'أكدت استئجار السلعة وأُغلق الإعلان «$_t»');
      expect(dealConfirmedTaker(_t, thing: DealThing.good), 'أكدت أخذ السلعة وأُغلق الإعلان «$_t»');
      expect(dealConfirmedTaker(''), 'أكدت أخذ العقار وأُغلق الإعلان');
      expect(dealDeclinedOwner(_n, _t, thing: DealThing.good, rent: true), '$_n لم يؤكد استئجار السلعة «$_t»');
      expect(dealDeclinedOwner(_n, _t, thing: DealThing.good), '$_n لم يؤكد أخذ السلعة «$_t»');
      expect(dealDeclinedOwner(_n, ''), '$_n لم يؤكد أخذ العقار');
      // The publisher's own confirmation names no verb: a rental's is a sale's.
      expect(dealConfirmedOwner(_n, _t), 'تم الاتفاق مع $_n وأُغلق الإعلان «$_t»');
    });
  });

  group('2. THE CHOOSERS read the deal\'s own mode', () {
    test('a rental\'s deal: every whole-take place says «استئجار»', () {
      final Deal d = _deal(rent: true);
      expect(dealWaitingOf(d, _n, _t), 'بانتظار تأكيد $_n لاستئجار «$_t»');
      expect(dealAnswerOf(d, _n, _t).question, '$_n يؤكد أنك استأجرت السلعة. هل هذا صحيح؟');
      expect(dealAnswerOf(d, _n, _t).ad, '«$_t»');
      expect(dealYesOf(d), 'نعم، استأجرت السلعة');
      expect(dealDeclinedOf(d, _n, _t), '$_n لم يؤكد استئجار السلعة «$_t»');
      expect(dealConfirmedTakerOf(d, _t), 'أكدت استئجار السلعة وأُغلق الإعلان «$_t»');
      expect(dealConfirmedOwnerOf(_deal(rent: true, mine: DealSide.owner, phase: DealPhase.confirmed), _n, _t), 'تم الاتفاق مع $_n وأُغلق الإعلان «$_t»');
    });

    test('CONTROL: a sale\'s deal says today\'s words', () {
      final Deal d = _deal();
      expect(dealWaitingOf(d, _n, _t), 'بانتظار تأكيد $_n لأخذ «$_t»');
      expect(dealAnswerOf(d, _n, _t).question, '$_n يؤكد أنك أخذت السلعة. هل هذا صحيح؟');
      expect(dealYesOf(d), 'نعم، أخذت السلعة');
      expect(dealDeclinedOf(d, _n, _t), '$_n لم يؤكد أخذ السلعة «$_t»');
      expect(dealConfirmedTakerOf(d, _t), 'أكدت أخذ السلعة وأُغلق الإعلان «$_t»');
    });

    test('the publisher\'s subtitle over the ads offered: one mode names it; a rental beside a sale, or a property beside a good, is «تأكيد الاتفاق»', () {
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(rent: true)]), startsWith('تأكيد استئجار السلعة '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(rent: true), _offer(rent: true, id: 'g2')]), startsWith('تأكيد استئجار السلعة '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer()]), startsWith('تأكيد أخذ السلعة '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(rent: true), _offer(id: 'g2')]), startsWith('تأكيد الاتفاق '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(id: 'g2'), _offer(rent: true)]), startsWith('تأكيد الاتفاق '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(rent: true), _offer(thing: DealThing.property, id: 'p1')]), startsWith('تأكيد الاتفاق '));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(thing: DealThing.property, id: 'p1')]), startsWith('تأكيد أخذ العقار '));
      expect(<bool>[dealRentOfAll(<DealCandidate>[]), dealRentOfAll(<DealCandidate>[_offer(thing: DealThing.property, rent: true)])], <bool>[false, false]);
    });
  });

  group('3. THE BANNER asks a rental as a rental', () {
    test('the question and the yes', () {
      expect(dealTaskQuestion(_task(rent: true)), 'هل استأجرت السلعة «$_t»؟');
      expect(dealTaskQuestion(_task(rent: true, title: '')), 'هل استأجرت السلعة؟');
      expect(dealTaskYes(_task(rent: true)), 'نعم، استأجرت السلعة');
      expect(dealTaskQuestion(_task()), 'هل أخذت السلعة «$_t»؟');
      expect(dealTaskYes(_task()), 'نعم، أخذت السلعة');
      expect(dealTaskQuestion(_task(thing: DealThing.property)), 'هل أخذت العقار «$_t»؟');
      expect(dealTaskQuestion(_task(thing: DealThing.property, rent: true)), 'هل أخذت العقار «$_t»؟');
      expect(dealTaskYes(_task(thing: DealThing.property)), 'نعم، أخذت العقار');
    });
  });

  group('4. THE WIRE: `goodRent` and `rent` are read on a good only, and absent reads as a sale', () {
    test('a deal', () {
      expect(Deal.tryParse(_wireDeal('good', true))!.rent, isTrue);
      expect(Deal.tryParse(_wireDeal('good', false))!.rent, isFalse);
      expect(Deal.tryParse(_wireDeal('good', null, absent: true))!.rent, isFalse, reason: 'a server before RT2');
      expect(Deal.tryParse(_wireDeal('good', 'true'))!.rent, isFalse, reason: 'only a JSON true');
      expect(Deal.tryParse(_wireDeal('property', true))!.rent, isFalse, reason: 'a property is never a rental');
    });

    test('a candidate', () {
      Map<String, dynamic> row(String kind, Object? rent, {bool absent = false}) => <String, dynamic>{
            'kind': kind, 'title': _t, if (kind == 'good') 'goodId': 'g1' else 'propertyId': 'p1', if (!absent) 'rent': rent,
          };
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': null,
        'candidates': <Map<String, dynamic>>[row('good', true), row('good', false), row('good', null, absent: true), row('property', true)],
      });
      expect(t.candidates.map((DealCandidate c) => c.rent), <bool>[true, false, false, false]);
    });

    test('a task', () {
      Map<String, dynamic> row(String kind, Object? rent, {bool absent = false}) => <String, dynamic>{
            'dealId': 'd1', 'kind': kind, 'title': _t, 'threadId': 'c1', 'at': '2026-12-08T10:00:00.000Z', if (!absent) 'goodRent': rent,
          };
      expect(<bool?>[
        DealTask.tryParse(row('good', true))?.rent,
        DealTask.tryParse(row('good', false))?.rent,
        DealTask.tryParse(row('good', null, absent: true))?.rent,
        DealTask.tryParse(row('property', true))?.rent,
      ], <bool>[true, false, false, false]);
    });
  });

  group('5. «عروضي»\'s sheet: a rent rented out offers its way back (D3); the toast keeps «متاح للتأجير»', () {
    Listing listing(String offerType, String dealStatus) => Listing.fromJson(<String, dynamic>{
          'title': 't', 'date': '2026-09-01 10:00:00.000000', 'status': 'approved', 'offerType': offerType, 'price': 900, 'priceUnit': 'perDay',
          'dealStatus': dealStatus,
        }, id: 'x');
    const List<ListingDealStatus> all = <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.reserved, ListingDealStatus.sold];

    test('each mode, each state', () {
      expect(listing('rent', 'sold').mode, ListingMode.rent, reason: 'CONTROL: the fixture is a rent');
      expect(all.map(listing('rent', 'sold').dealChoiceWord), <String>['متاح للتأجير مرة أخرى', 'محجوز', 'تم التأجير']);
      expect(all.map(listing('rent', 'available').dealChoiceWord), <String>['متاح للتأجير', 'محجوز', 'تم التأجير']);
      expect(all.map(listing('rent', 'reserved').dealChoiceWord), <String>['متاح للتأجير', 'محجوز', 'تم التأجير']);
      expect(all.map(listing('sale', 'sold').dealChoiceWord), <String>['متاح', 'محجوز', 'تم البيع']);
      expect(all.map(listing('wantedRent', 'sold').dealChoiceWord), <String>['مفتوح', 'قيد الاتفاق', 'تمت تلبية الطلب']);
      expect(kListingRentAgain, 'متاح للتأجير مرة أخرى');
      expect(listingStatusChangedToast(ListingMode.rent, ListingDealStatus.available), 'تم تحديث حالة الإعلان: متاح للتأجير');
    });
  });
}
