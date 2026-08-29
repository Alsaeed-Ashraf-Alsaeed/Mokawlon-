import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';

/// Every event in the catalogue reaches the recipient twice over one write —
/// as an inbox row and as a push — so a defect here shows up on a lock screen.
///
/// Two properties matter most and neither was covered: the copy has to name who
/// did what (a push reading "لديك إشعار جديد" is worth nothing), and the deep
/// link has to survive `compose` → `split` so a tap lands on the right document.
void main() {
  const String customer = '+966500000001';
  const String contractor = '+966500000002';
  const String serviceDate = '2026-08-29 13:31:41.123456';

  /// Every event the catalogue can produce, built with realistic arguments.
  final Map<String, NotificationEvent> catalogue = <String, NotificationEvent>{
    'newRating': NotificationEvents.newRating(
      raterName: 'سارة',
      raterPhone: customer,
      rate: 4.5,
      workerPhone: contractor,
    ),
    'newComment': NotificationEvents.newComment(
      commenterName: 'سارة',
      commenterPhone: customer,
      comment: 'عمل ممتاز',
      workerPhone: contractor,
    ),
    'contractorContacted': NotificationEvents.contractorContacted(
      customerName: 'سارة',
      customerPhone: customer,
      workerPhone: contractor,
    ),
    'goodInterest': NotificationEvents.goodInterest(
      interestedName: 'سارة',
      interestedPhone: customer,
      goodName: 'رافعة',
      ownerPhone: contractor,
      goodDate: serviceDate,
    ),
    'applicationFiled': NotificationEvents.applicationFiled(
      contractorName: 'أحمد',
      contractorPhone: contractor,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'applicationApproved': NotificationEvents.applicationApproved(
      customerName: 'سارة',
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'applicationRejected': NotificationEvents.applicationRejected(
      customerName: 'سارة',
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'requestOpenChanged': NotificationEvents.requestOpenChanged(
      customerName: 'سارة',
      isOpen: false,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'requestEdited': NotificationEvents.requestEdited(
      customerName: 'سارة',
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'requestWithdrawn': NotificationEvents.requestWithdrawn(
      customerName: 'سارة',
      customerPhone: customer,
    ),
    'planProposed': NotificationEvents.planProposed(
      isFirstDraft: true,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'planAccepted': NotificationEvents.planAccepted(
      contractorName: 'أحمد',
      contractorPhone: contractor,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'stageSubmitted': NotificationEvents.stageSubmitted(
      stageTitle: 'الأساسات والقواعد',
      contractorPhone: contractor,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'stageApproved': NotificationEvents.stageApproved(
      stageTitle: 'الأساسات والقواعد',
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'stagePaid': NotificationEvents.stagePaid(
      stageTitle: 'الأساسات والقواعد',
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'welcome': NotificationEvents.welcome(name: 'أحمد', isCustomer: true),
  };

  group('every event in the catalogue', () {
    test('carries a non-empty title and body', () {
      catalogue.forEach((String name, NotificationEvent event) {
        expect(event.title.trim(), isNotEmpty, reason: name);
        expect(event.body.trim(), isNotEmpty, reason: name);
      });
    });

    test('keeps the body short enough to survive a lock screen', () {
      catalogue.forEach((String name, NotificationEvent event) {
        // _excerpt caps the variable part at 60 chars; the surrounding copy is
        // fixed. Anything wildly past that is a copy mistake.
        expect(event.body.length, lessThan(200), reason: name);
      });
    });

    test('names an actor for everything except the system welcome', () {
      // actorPhone is what lets a block suppress both the push and the row.
      catalogue.forEach((String name, NotificationEvent event) {
        if (name == 'welcome') {
          expect(event.actorPhone, isNull, reason: name);
        } else {
          expect(event.actorPhone, isNotNull, reason: name);
          expect(event.actorPhone, isNotEmpty, reason: name);
        }
      });
    });

    test('pairs a targetType with a targetId, or has neither', () {
      // A link with a type but no id resolves to nothing; an id with no type
      // cannot be routed. Either both or neither.
      catalogue.forEach((String name, NotificationEvent event) {
        expect(event.targetId == null, event.targetType == null, reason: name);
      });
    });
  });

  group('deep links', () {
    test('request and good links round-trip through compose/split', () {
      for (final String name in <String>[
        'goodInterest',
        'applicationFiled',
        'applicationApproved',
        'stageSubmitted',
      ]) {
        final NotificationEvent event = catalogue[name]!;
        final NotificationTargetPath? path =
            NotificationTarget.split(event.targetId);

        expect(path, isNotNull, reason: name);
        expect(path!.date, serviceDate, reason: name);
      }
    });

    test('a request link points at the customer who owns the request', () {
      // Not the contractor who acted: the document lives under the customer.
      final NotificationTargetPath path =
          NotificationTarget.split(catalogue['applicationFiled']!.targetId)!;

      expect(path.ownerPhone, customer);
    });

    test('a good link points at the good\'s owner', () {
      final NotificationTargetPath path =
          NotificationTarget.split(catalogue['goodInterest']!.targetId)!;

      expect(path.ownerPhone, contractor);
    });

    test('a worker link is a bare phone, not a composed path', () {
      final NotificationEvent event = catalogue['newRating']!;

      expect(event.targetType, NotificationTarget.worker);
      expect(event.targetId, contractor);
    });

    test('a withdrawn request carries no link at all', () {
      // The document it would point at has just been deleted, and a tap
      // resolving to "لم يعد هذا العنصر متاحا" is worse than no tap target.
      final NotificationEvent event = catalogue['requestWithdrawn']!;

      expect(event.targetId, isNull);
      expect(event.targetType, isNull);
    });
  });

  group('NotificationTarget.compose / split', () {
    test('round-trips a phone and a date', () {
      final String id = NotificationTarget.compose(customer, serviceDate);
      final NotificationTargetPath path = NotificationTarget.split(id)!;

      expect(path.ownerPhone, customer);
      expect(path.date, serviceDate);
    });

    test('rejects values that are not a composed path', () {
      expect(NotificationTarget.split(null), isNull);
      expect(NotificationTarget.split(''), isNull);
      // Leading separator: no owner half.
      expect(NotificationTarget.split('/2026-08-29'), isNull);
      // Trailing separator: no date half.
      expect(NotificationTarget.split('$customer/'), isNull);
      // A bare phone is a worker target, not a composed one.
      expect(NotificationTarget.split(customer), isNull);
    });
  });

  group('copy', () {
    test('says who acted rather than "someone"', () {
      expect(catalogue['newRating']!.body, contains('سارة'));
      expect(catalogue['applicationFiled']!.body, contains('أحمد'));
    });

    test('falls back to a generic actor when the name is missing', () {
      final NotificationEvent event = NotificationEvents.newRating(
        raterName: '   ',
        raterPhone: customer,
        rate: 5,
        workerPhone: contractor,
      );

      expect(event.body, contains('أحد المستخدمين'));
    });

    test('open and closed produce different copy', () {
      final NotificationEvent opened = NotificationEvents.requestOpenChanged(
        customerName: 'سارة',
        isOpen: true,
        customerPhone: customer,
        serviceDate: serviceDate,
      );

      expect(opened.body, isNot(catalogue['requestOpenChanged']!.body));
    });

    test('the welcome differs for a customer and a contractor', () {
      final NotificationEvent contractorWelcome =
          NotificationEvents.welcome(name: 'أحمد', isCustomer: false);

      expect(contractorWelcome.body, isNot(catalogue['welcome']!.body));
      expect(contractorWelcome.type, NotificationType.system);
    });

    test('a long comment is truncated rather than shipped whole', () {
      final NotificationEvent event = NotificationEvents.newComment(
        commenterName: 'سارة',
        commenterPhone: customer,
        comment: 'ا' * 500,
        workerPhone: contractor,
      );

      expect(event.body, contains('...'));
      expect(event.body.length, lessThan(200));
    });
  });

  group('NotificationType wire encoding', () {
    test('every type has a stable, non-empty wire name', () {
      // Persisted by name so reordering the enum cannot relabel documents.
      for (final NotificationType type in NotificationType.values) {
        expect(type.wire.trim(), isNotEmpty, reason: '$type');
      }
    });

    test('wire names are unique', () {
      final Set<String> seen = NotificationType.values
          .map((NotificationType t) => t.wire)
          .toSet();

      expect(seen.length, NotificationType.values.length);
    });
  });
}
