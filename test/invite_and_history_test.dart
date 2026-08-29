import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';

MyOffer _offer({
  num price = 0,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
}) {
  return MyOffer(
    application: ServiceApplication(
      contractorPhone: '+966500000001',
      contractorName: 'مقاول',
      contractorImageUrl: '',
      message: 'عرض',
      date: '2026-08-20 10:00:00.000',
      status: status,
      price: price,
    ),
    customerPhone: '+966500000000',
    serviceDate: '2026-08-20 10:00:00.000',
  );
}

void main() {
  group('BidHistory', () {
    test('says nothing until there are two priced offers to compare', () {
      expect(BidHistory.of(<MyOffer>[]).isUseful, isFalse);
      expect(BidHistory.of(<MyOffer>[_offer(price: 100)]).isUseful, isFalse);
      // Unpriced offers carry no number and cannot form a range.
      expect(
        BidHistory.of(<MyOffer>[_offer(), _offer()]).isUseful,
        isFalse,
      );
    });

    test('reports the contractor\'s own range', () {
      final BidHistory h = BidHistory.of(<MyOffer>[
        _offer(price: 300000),
        _offer(price: 120000),
        _offer(price: 500000),
      ]);
      expect(h.pricedCount, 3);
      expect(h.lowest, 120000);
      expect(h.highest, 500000);
      expect(h.median, 300000);
    });

    test('the median is a price actually quoted, never an average', () {
      // One villa among ten bathroom refits would drag a mean somewhere no real
      // quote has ever been.
      final BidHistory h = BidHistory.of(<MyOffer>[
        _offer(price: 10000),
        _offer(price: 12000),
        _offer(price: 14000),
        _offer(price: 5000000),
      ]);
      expect(h.median, 12000);
      expect(<num>[10000, 12000, 14000, 5000000], contains(h.median));
    });

    test('won offers are reported separately from everything quoted', () {
      final BidHistory h = BidHistory.of(<MyOffer>[
        _offer(price: 100000, status: ServiceApplicationStatus.approved),
        _offer(price: 400000, status: ServiceApplicationStatus.approved),
        _offer(price: 900000),
        _offer(price: 50000, status: ServiceApplicationStatus.rejected),
      ]);

      expect(h.pricedCount, 4);
      // The full range keeps everything asked for...
      expect(h.lowest, 50000);
      expect(h.highest, 900000);
      // ...while the benchmark keeps only what was accepted.
      expect(h.wonCount, 2);
      expect(h.wonLowest, 100000);
      expect(h.wonHighest, 400000);
      expect(h.hasWon, isTrue);
    });

    test('a contractor who has won nothing shows no won range', () {
      final BidHistory h =
          BidHistory.of(<MyOffer>[_offer(price: 1), _offer(price: 2)]);
      expect(h.hasWon, isFalse);
      expect(h.wonLowest, 0);
    });

    test('an empty history is all zeros, never a NaN', () {
      expect(BidHistory.empty.median, 0);
      expect(BidHistory.of(<MyOffer>[]).median, 0);
    });
  });

  group('chat project label', () {
    test('a thread written before the label existed reads as empty', () {
      final ChatThreadModel thread = ChatThreadModel.fromJson(
        <String, dynamic>{
          'participants': <String>['+966500000000', '+966500000001'],
        },
        'a_b',
      );
      // The row omits the line entirely rather than rendering a blank.
      expect(thread.projectSummary, '');
    });

    test('the label round-trips', () {
      final ChatThreadModel thread = ChatThreadModel.fromJson(
        <String, dynamic>{
          'participants': <String>['+966500000000', '+966500000001'],
          'projectSummary': 'بناء فيلا دورين',
        },
        'a_b',
      );
      expect(thread.projectSummary, 'بناء فيلا دورين');
    });

    test('a thread id is still stable regardless of label', () {
      expect(
        ChatThreadModel.idFor('+966500000000', '+966500000001'),
        ChatThreadModel.idFor('+966500000001', '+966500000000'),
      );
    });
  });

  group('invitedToBid copy', () {
    test('names the customer and the project, and deep-links', () {
      final NotificationEvent event = NotificationEvents.invitedToBid(
        customerName: 'سعد',
        customerPhone: '+966500000000',
        serviceDate: '2026-08-20 10:00:00.000',
        projectSummary: 'تشطيب شقة في حي النرجس',
        location: 'الرياض',
      );

      expect(event.title, 'دعوة لتقديم عرض');
      expect(event.body, contains('سعد'));
      expect(event.body, contains('الرياض'));
      expect(event.body, contains('تشطيب'));
      expect(event.targetId, isNotNull);
      expect(event.actorPhone, '+966500000000');
    });

    test('is worded differently from a trade match', () {
      // Being picked out by name is a much stronger signal than matching a
      // filter, and a contractor should be able to tell them apart on a lock
      // screen.
      final NotificationEvent invite = NotificationEvents.invitedToBid(
        customerName: 'سعد',
        customerPhone: '+966500000000',
        serviceDate: 'd',
        projectSummary: 'مشروع',
        location: 'الرياض',
      );
      final NotificationEvent match = NotificationEvents.matchingRequest(
        trade: 'كهربائي',
        location: 'الرياض',
        customerPhone: '+966500000000',
        serviceDate: 'd',
      );
      expect(invite.title == match.title, isFalse);
    });

    test('an unnamed customer degrades gracefully', () {
      final NotificationEvent event = NotificationEvents.invitedToBid(
        customerName: '   ',
        customerPhone: '+966500000000',
        serviceDate: 'd',
        projectSummary: 'مشروع',
        location: '',
      );
      expect(event.body, contains('أحد المستخدمين'));
      // No city stated: no dangling "في".
      expect(event.body, isNot(contains('في :')));
    });
  });
}
