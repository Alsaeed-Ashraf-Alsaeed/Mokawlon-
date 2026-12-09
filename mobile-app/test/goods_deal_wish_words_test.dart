// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B10, THE WANTED HALF (0568; the owner, 9 Dec 2026: «there should be only one rating that the user will give the supplier then
// the ad should be closed whatever happens for this», «1-a», and «go on strat» on goods/wanted PLAN v3). A wanted post's customer asks
// the supplier who met it, in a wish's words, «تلبية الطلب» (plan §6); the supplier's yes closes the post for good, and the CUSTOMER
// rates the supplier, so the rate question and the rated line turn round. A sale's, a rental's and a property's words are today's,
// byte for byte (the literals below are what the builders returned before the wanted half).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/deals/deal_tasks_banner.dart';

const String _n = 'سعيد';
const String _t = 'مطلوب أسمنت مقاوم';

Deal _deal({bool wish = false, bool rent = false, DealThing thing = DealThing.good, DealPhase phase = DealPhase.proposed,
        DealSide mine = DealSide.taker, bool canRate = false, double? quantity}) =>
    Deal(
      id: 'd1',
      thing: thing,
      advertId: 'g1',
      advertTitle: _t,
      phase: phase,
      mine: mine,
      proposedAt: DateTime.utc(2026, 12, 9),
      canRate: canRate,
      rent: rent,
      wish: wish,
      quantity: quantity,
      unitKey: quantity == null ? null : 'كيس',
    );

DealCandidate _offer({bool wish = false, bool rent = false, DealThing thing = DealThing.good}) =>
    DealCandidate(thing: thing, advertId: 'g1', title: _t, rent: rent, wish: wish);

DealTask _task({bool wish = false, bool rent = false, DealThing thing = DealThing.good, String title = _t}) =>
    DealTask(dealId: 'd1', thing: thing, title: title, threadId: 'c1', at: DateTime.utc(2026, 12, 9), rent: rent, wish: wish);

void main() {
  group('1. EVERY BUILDER: a wish says «تلبية الطلب» (plan §6); a sale, a rental and a property say today\'s words', () {
    test('the customer\'s line under «تم الاتفاق»: it turns round, the customer rates', () {
      expect(dealProposeSubtitle(DealThing.good, wish: true),
          'تأكيد تلبية الطلب يتيح لك تقييمه، وتقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه');
      expect(dealProposeSubtitle(DealThing.good), 'تأكيد أخذ السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(DealThing.good, rent: true), 'تأكيد استئجار السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك');
      expect(dealProposeSubtitle(DealThing.property, wish: true), dealProposeSubtitle(DealThing.property), reason: 'a property is never a wish');
      expect(dealProposeTitle(_n), 'اتفقت مع $_n؟');
    });

    test('over the ads offered: all wishes say the wish\'s line; a wish beside a sale says «تأكيد الاتفاق»', () {
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(wish: true)]), dealProposeSubtitle(DealThing.good, wish: true));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(wish: true), _offer()]), dealProposeSubtitle(null));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(), _offer()]), dealProposeSubtitle(DealThing.good));
      expect(dealProposeSubtitleOf(<DealCandidate>[_offer(rent: true)]), dealProposeSubtitle(DealThing.good, rent: true));
    });

    test('the customer\'s dialog: closed for good once the supplier says yes, then the customer rates', () {
      expect(dealDialogTitle(DealThing.good, wish: true), 'تأكيد تلبية الطلب');
      expect(dealDialogBody(_n, wish: true),
          'سيُغلق طلبك نهائيًا بعد أن يؤكد $_n أنه لبّاه، ثم يمكنك تقييمه. التقييمات تظهر للآخرين وتساعدهم على اختيار من يتعاملون معه.');
      expect(dealDialogTitle(DealThing.good), 'تأكيد أخذ السلعة');
      expect(dealDialogBody(_n), 'سيُغلق الإعلان، ويُطلب من $_n تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.');
    });

    test('the customer waits; the supplier is asked, and told what the yes does', () {
      expect(dealWaitingOf(_deal(wish: true, mine: DealSide.owner), _n, _t), 'بانتظار تأكيد $_n لتلبية الطلب «$_t»');
      expect(dealWaitingOf(_deal(wish: true, mine: DealSide.owner), _n, ''), 'بانتظار تأكيد $_n لتلبية الطلب');
      expect(dealWaitingOf(_deal(mine: DealSide.owner), _n, _t), 'بانتظار تأكيد $_n لأخذ «$_t»');
      final ({String question, String? ad, String? note}) wish = dealAnswerOf(_deal(wish: true), _n, _t);
      expect(<String?>[wish.question, wish.ad, wish.note], <String?>['$_n يؤكد أنك لبّيت طلبه. هل هذا صحيح؟', '«$_t»', kDealWishYesNote]);
      expect(kDealWishYesNote, 'تأكيدك يُغلق طلبه نهائيًا ويتيح له تقييمك.');
      expect(dealYesOf(_deal(wish: true)), 'نعم، لبّيت الطلب');
      final ({String question, String? ad, String? note}) sale = dealAnswerOf(_deal(), _n, _t);
      expect(<String?>[sale.question, sale.ad, sale.note], <String?>['$_n يؤكد أنك أخذت السلعة. هل هذا صحيح؟', '«$_t»', null]);
      expect(dealYesOf(_deal()), 'نعم، أخذت السلعة');
      expect(dealAnswerOf(_deal(rent: true), _n, _t).note, isNull, reason: 'only a wish carries the note');
    });

    test('after the yes and the no', () {
      expect(dealConfirmedOwnerOf(_deal(wish: true, mine: DealSide.owner, phase: DealPhase.confirmed), _n, _t), 'تم الاتفاق مع $_n وأُغلق الطلب «$_t»');
      expect(dealConfirmedTakerOf(_deal(wish: true, phase: DealPhase.confirmed), _t), 'أكدت تلبية الطلب وأُغلق الإعلان «$_t»');
      expect(dealDeclinedOf(_deal(wish: true, mine: DealSide.owner, phase: DealPhase.declined), _n, _t), '$_n لم يؤكد تلبية الطلب «$_t»');
      expect(dealConfirmedOwnerOf(_deal(mine: DealSide.owner, phase: DealPhase.confirmed), _n, _t), 'تم الاتفاق مع $_n وأُغلق الإعلان «$_t»');
      expect(dealConfirmedTakerOf(_deal(phase: DealPhase.confirmed), _t), 'أكدت أخذ السلعة وأُغلق الإعلان «$_t»');
      expect(dealDeclinedOf(_deal(mine: DealSide.owner, phase: DealPhase.declined), _n, _t), '$_n لم يؤكد أخذ السلعة «$_t»');
    });

    test('a property flagged a wish keeps a property\'s words everywhere', () {
      final Deal p = _deal(wish: true, thing: DealThing.property);
      expect(dealAnswerOf(p, _n, _t).question, '$_n يؤكد أنك أخذت العقار. هل هذا صحيح؟');
      expect(dealAnswerOf(p, _n, _t).note, isNull);
      expect(dealYesOf(p), 'نعم، أخذت العقار');
    });
  });

  group('2. WHO RATES: a wish\'s customer (the owner), everyone else\'s taker', () {
    test('the rate question goes to the rater only', () {
      expect(dealNoteOf(_deal(wish: true, mine: DealSide.owner, phase: DealPhase.confirmed, canRate: true)), DealNote.rate);
      expect(dealNoteOf(_deal(wish: true, mine: DealSide.taker, phase: DealPhase.confirmed, canRate: true)), DealNote.none,
          reason: 'the supplier is never asked, whatever the server says');
      expect(dealNoteOf(_deal(mine: DealSide.taker, phase: DealPhase.confirmed, canRate: true)), DealNote.rate);
      expect(dealNoteOf(_deal(mine: DealSide.owner, phase: DealPhase.confirmed, canRate: true)), DealNote.none);
      expect(<DealSide>[_deal(wish: true).rater, _deal().rater, _deal(rent: true).rater], <DealSide>[DealSide.owner, DealSide.taker, DealSide.taker]);
    });

    test('the rated line turns round with it', () {
      expect(dealRatedLineOf(_deal(wish: true, mine: DealSide.owner), _n), 'قيّمت $_n');
      expect(dealRatedLineOf(_deal(wish: true, mine: DealSide.taker), _n), '$_n قيّمك');
      expect(dealRatedLineOf(_deal(mine: DealSide.taker), _n), 'قيّمت $_n');
      expect(dealRatedLineOf(_deal(mine: DealSide.owner), _n), '$_n قيّمك');
    });
  });

  group('3. THE BANNER', () {
    test('the supplier is asked «هل لبّيت الطلب»; the customer rates «من لبّى طلب»', () {
      expect(dealTaskQuestion(_task(wish: true)), 'هل لبّيت الطلب «$_t»؟');
      expect(dealTaskQuestion(_task(wish: true, title: '')), 'هل لبّيت الطلب؟');
      expect(dealTaskYes(_task(wish: true)), 'نعم، لبّيت الطلب');
      expect(dealTaskRateTitle(_task(wish: true)), 'قيّم من لبّى طلب «$_t»');
      expect(dealTaskRateTitle(_task(wish: true, title: '')), 'قيّم من لبّى طلبك');
      expect(dealTaskQuestion(_task()), 'هل أخذت السلعة «$_t»؟');
      expect(dealTaskRateTitle(_task()), 'قيّم ناشر «$_t»');
      expect(dealTaskRateTitle(_task(wish: true, thing: DealThing.property)), 'قيّم ناشر «$_t»', reason: 'a property is never a wish');
    });
  });

  group('4. THE WIRE: `goodWanted` and `wanted` are read on a good only, and absent reads as no', () {
    Map<String, dynamic> deal(String kind, Object? wanted, {bool absent = false}) => <String, dynamic>{
          'id': 'd1', 'kind': kind, 'state': 'proposed', 'mine': 'owner', 'proposedAt': '2026-12-09T10:00:00.000Z', 'answeredAt': null,
          'review': null, 'canRate': false,
          if (kind == 'good') ...<String, dynamic>{'goodId': 'g1', 'goodTitle': _t} else ...<String, dynamic>{'propertyId': 'p1', 'propertyTitle': _t},
          if (!absent) 'goodWanted': wanted,
        };
    test('a deal', () {
      expect(<bool>[
        Deal.tryParse(deal('good', true))!.wish,
        Deal.tryParse(deal('good', false))!.wish,
        Deal.tryParse(deal('good', null, absent: true))!.wish,
        Deal.tryParse(deal('good', 'true'))!.wish,
        Deal.tryParse(deal('property', true))!.wish,
      ], <bool>[true, false, false, false, false]);
    });

    test('a candidate', () {
      Map<String, dynamic> row(String kind, Object? wanted, {bool absent = false}) => <String, dynamic>{
            'kind': kind, 'title': _t, if (kind == 'good') 'goodId': 'g1' else 'propertyId': 'p1', if (!absent) 'wanted': wanted,
          };
      final ThreadDeal t = ThreadDeal.fromJson(<String, dynamic>{
        'deal': null,
        'candidates': <Map<String, dynamic>>[row('good', true), row('good', false), row('good', null, absent: true), row('property', true)],
      });
      expect(t.candidates.map((DealCandidate c) => c.wish), <bool>[true, false, false, false]);
    });

    test('a task', () {
      Map<String, dynamic> row(String kind, Object? wanted, {bool absent = false}) => <String, dynamic>{
            'dealId': 'd1', 'kind': kind, 'title': _t, 'threadId': 'c1', 'at': '2026-12-09T10:00:00.000Z', if (!absent) 'goodWanted': wanted,
          };
      expect(<bool?>[
        DealTask.tryParse(row('good', true))?.wish,
        DealTask.tryParse(row('good', false))?.wish,
        DealTask.tryParse(row('good', null, absent: true))?.wish,
        DealTask.tryParse(row('property', true))?.wish,
      ], <bool>[true, false, false, false]);
    });
  });

  group('5. «عروضي» (1-a): an open wish offers «مفتوح» and «قيد الاتفاق» only; a met one nothing, and «حذف» alone', () {
    Listing listing(String offerType, String dealStatus) => Listing.fromJson(<String, dynamic>{
          'title': 't', 'date': '2026-09-01 10:00:00.000000', 'status': 'approved', 'offerType': offerType,
          if (offerType == 'sale') 'price': 22, 'dealStatus': dealStatus,
        }, id: 'x');

    test('each mode, each state', () {
      for (final String wish in <String>['wantedBuy', 'wantedRent']) {
        expect(listing(wish, 'available').dealChoices, <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.reserved], reason: wish);
        expect(listing(wish, 'reserved').dealChoices, <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.reserved], reason: wish);
        expect(listing(wish, 'sold').dealChoices, isEmpty, reason: '$wish met');
        expect(<bool>[listing(wish, 'available').wishMet, listing(wish, 'reserved').wishMet, listing(wish, 'sold').wishMet],
            <bool>[false, false, true], reason: wish);
        expect(listing(wish, 'sold').statusLabel, 'تمت تلبية الطلب');
      }
      expect(listing('sale', 'sold').dealChoices, <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.reserved, ListingDealStatus.sold]);
      expect(listing('sale', 'available').dealChoices, <ListingDealStatus>[ListingDealStatus.available, ListingDealStatus.reserved]);
      expect(listing('sale', 'sold').wishMet, isFalse);
    });

    test('the two refusals, word for word in both tables (plan §6)', () {
      const String met = 'تمت تلبية هذا الطلب ولا يُفتح من جديد. إن احتجت المزيد فانشر طلبًا جديدًا.';
      const String chat = 'يُغلق الطلب من المحادثة مع من لبّاه.';
      expect(<String?>[kApiMessages['wish_met'], kApiConflictMessages['wish_met']], <String>[met, met]);
      expect(<String?>[kApiMessages['chat_only'], kApiConflictMessages['chat_only']], <String>[chat, chat]);
    });
  });
}
