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
    'reviewRepliedShort': NotificationEvents.reviewReplied(
      contractorName: 'أحمد',
      contractorPhone: contractor,
      reply: 'شكرًا لك',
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
    'projectRating': NotificationEvents.projectRating(
      raterName: 'العميل',
      raterPhone: customer,
      rate: 4.5,
      customerPhone: customer,
      serviceDate: serviceDate,
    ),
    'reviewReplied': NotificationEvents.reviewReplied(
      contractorName: 'أحمد',
      contractorPhone: contractor,
      reply: 'شكرًا لك',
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

  // The Cloud Functions write inbox documents too, and they compose this id in
  // JavaScript with no access to `NotificationTarget`. `onAskedServiceCreated`
  // joined the halves with a '|' for months: `split` returns null for that, so
  // the highest-volume notification in the app — up to 25 contractors per
  // published project — resolved to nothing and answered a tap with
  // "لم يعد هذا العنصر متاحًا". Nothing on either side asserted the format, so
  // nothing caught it.
  //
  // This is that assertion. Its counterpart lives in
  // `backend/rules-tests/fanout.test.js`, which runs the real function against the
  // emulator and checks the id it produces takes this shape.
  group('the wire format the server has to match', () {
    test('is the two halves joined by a single forward slash', () {
      expect(
        NotificationTarget.compose(customer, serviceDate),
        '$customer/$serviceDate',
      );
    });

    test('rejects the pipe-separated form the fan-out used to write', () {
      expect(NotificationTarget.split('$customer|$serviceDate'), isNull);
    });

    test('survives a date containing every character a doc id may hold', () {
      // Firestore document ids cannot contain '/', which is the whole reason
      // the last one is an unambiguous separator. A colon, a dot and a space
      // all appear in the ids this app actually writes.
      const String awkward = '2026-08-29 13:31:41.123456';
      final NotificationTargetPath? path =
          NotificationTarget.split(NotificationTarget.compose(customer, awkward));
      expect(path, isNotNull);
      expect(path!.ownerPhone, customer);
      expect(path.date, awkward);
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
      // resolving to "لم يعد هذا العنصر متاحًا" is worse than no tap target.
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

    test('a long reply is truncated rather than shipped whole', () {
      final NotificationEvent event = NotificationEvents.reviewReplied(
        contractorName: 'أحمد',
        contractorPhone: contractor,
        reply: 'ا' * 500,
      );

      expect(event.body, contains('...'));
      expect(event.body.length, lessThan(200));
    });

    test('a project rating names the rater, not the person being told', () {
      // `_submitRating` passed `asCustomer ? '' : 'العميل'`, which was backwards
      // on both branches: a contractor rated by their customer was told
      // "أحد المستخدمين" (the empty name falls back to the generic), and a
      // customer rated by their contractor was told "العميل" — their own role,
      // quoted back at them.
      final NotificationEvent rated = NotificationEvents.projectRating(
        raterName: 'العميل',
        raterPhone: customer,
        rate: 5,
        customerPhone: customer,
        serviceDate: serviceDate,
      );

      expect(rated.body, contains('العميل'));
      expect(rated.body, isNot(contains('أحد المستخدمين')));
    });

    test('a project rating opens the project, never a bogus profile', () {
      // It used to build a `worker` link out of whichever phone was being
      // rated — so a *customer* rated by their contractor got a link that
      // opened them as a contractor profile.
      final NotificationEvent event = catalogue['projectRating']!;
      expect(event.targetType, NotificationTarget.request);
      expect(NotificationTarget.split(event.targetId), isNotNull);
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

  group('the matching-projects mute switch', () {
    test('the fan-out carries its own type, not the work-in-flight one', () {
      // The client does not send this one — `onAskedServiceCreated` does — but
      // the catalogue is the contract both halves are written against, and the
      // type is what decides which switch governs the notification.
      final NotificationEvent event = NotificationEvents.matchingRequest(
        trade: 'كهربائي',
        location: 'الرياض',
        customerPhone: '+966500000000',
        serviceDate: 'd',
      );

      expect(event.type, NotificationType.matchingProject);
      expect(event.type, isNot(NotificationType.serviceRequested));
      // Routing is unchanged, which is what lets a client too old to know the
      // type still open the project it points at.
      expect(event.targetType, NotificationTarget.request);
      expect(event.targetId, '+966500000000/d');
    });

    test('an unknown type still lands somewhere sensible', () {
      // What an older build does with the type above.
      expect(notificationTypeFromWire('matchingProject'),
          NotificationType.matchingProject);
      expect(notificationTypeFromWire('somethingFromTheFuture'),
          NotificationType.system);
    });
  });
}
