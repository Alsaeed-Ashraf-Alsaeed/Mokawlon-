// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DOORBELL RULE (pathwalk r5, C1c; REVIEW B-47-1 and C54-Q3, one rule). A notice that opens a moderator queue is a
// moderator's doorbell (a report, a complaint, a submission waiting for review). The owner's rule of 11 Nov 2026 is that moderation
// work always shows, and a doorbell is typed `system` (0407's doctrine), the type «تحديثات أعمالك وعروضك» silences. So the rule is
// by WHERE THE NOTICE OPENS, not by its type: the app never mutes a notice whose `opens` (the row's `targetType`, a push's
// `targetType`) is one of the seven queues, whatever any switch says. A `system` notice that opens nothing of the sort (a welcome,
// an identity result) is still the switch's to silence.
//
// The rule is applied in three places and each is tested here, through the code the app runs: the in-app banner of a push heard
// while the app is open (PushService), the inbox list (NotificationsCubit), and the bell's count, which the SERVER counts by TYPE
// (K2's `muted=`): for an account on the moderators' list `system` is not told as muted, or the bell would stay at nothing over a
// doorbell the list shows. The background push draws in the OS tray, which no switch reaches (the page says so), so it has no
// mute to apply the rule to.
//
// The list of queues is written out here, on its own, and held to three other places that know them: NotificationTarget.queues (the
// rule's list), the router's `moderatorQueueFor`, and core's `NOTIFICATION_PLACES` in notifications.ts, so a queue the server adds
// and the app does not know fails here, not on a moderator's phone. The check that does it is itself shown to see a queue that is
// missing from either side.
import 'dart:async';
import 'dart:io';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/notifications_page.dart' show moderatorQueueFor;
import 'package:real_state/ui/widgets/notifications/push_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

/// The seven moderator queues, written out. NOT read from the code under test.
const List<String> _queues = <String>[
  'propertyQueue', 'listingQueue', 'adQueue', 'reportQueue', 'projectQueue', 'verificationQueue', 'complaintQueue',
];

/// Every other place the server names (core's NOTIFICATION_PLACES): the reader's own pages and the two item targets.
const List<String> _otherPlaces = <String>[
  'account', 'complaint', 'myProperties', 'myListings', 'myAds', 'myRequests', 'myPortfolio', 'myChats', 'myClosedChats', 'myOffers',
  'ratings', 'ratingGiven',
];

/// The `*Queue` names in the `NOTIFICATION_PLACES` list of a notifications.ts, comments left out.
Set<String> queuePlacesIn(String ts) {
  final int at = ts.indexOf('NOTIFICATION_PLACES = [');
  expect(at, greaterThan(-1), reason: 'core no longer names its places this way: this check reads nothing');
  final int end = ts.indexOf('] as const', at);
  final String list = ts.substring(at, end).split('\n').map((String l) => l.replaceFirst(RegExp(r'//.*$'), '')).join('\n');
  return RegExp(r"'(\w+Queue)'").allMatches(list).map((Match m) => m.group(1)!).toSet();
}

/// What [known] lacks of [wanted].
Set<String> missingFrom(Set<String> known, Set<String> wanted) => wanted.difference(known);

Future<void> _muteEverythingThatCanBe() async {
  for (final NotificationChannel c in NotificationChannel.values) {
    await NotificationPrefs.instance.setMuted(c, true);
  }
}

NotificationModel _notice(String id, NotificationType type, String? opens) => NotificationModel(
      id: id, type: type, title: 'عنوان $id', body: 'نص $id', read: false, createdAt: DateTime.utc(2026, 11, 27, 9), targetType: opens);

/// The seam as the cubit sees it: one page, the badge a count asked on listen and on each recount, the muted types each ask went with.
class _Inbox implements NotificationsInbox {
  List<NotificationModel> page = <NotificationModel>[];
  final List<Set<NotificationType>> mutedAtAsk = <Set<NotificationType>>[];
  StreamController<UnreadSnapshot>? _badge;

  @override
  Set<NotificationType> muted = const <NotificationType>{};

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async =>
      NotificationsPageResult(notifications: List<NotificationModel>.of(page), cursor: null, completed: true);

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    final StreamController<UnreadSnapshot> badge = StreamController<UnreadSnapshot>();
    _badge = badge;
    badge.onListen = recount;
    return badge.stream;
  }

  @override
  void recount() {
    mutedAtAsk.add(Set<NotificationType>.of(muted));
    _badge?.add(const UnreadSnapshot.counted(count: 0, capped: false));
  }

  @override
  Future<void> markAsRead({required String phone, required String id}) async {}

  @override
  Future<int> markAllAsRead(String phone) async => 0;

  @override
  Future<void> delete({required String phone, required String id}) async {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await NotificationPrefs.instance.load();
    ModeratorSession.instance.forget();
  });
  tearDown(() => ModeratorSession.instance.forget());

  group('THE LIST OF QUEUES is the four places that know them, held equal', () {
    test('the rule\'s list is the seven, as written out here', () {
      expect(NotificationTarget.queues, _queues.toSet());
    });

    test('the router opens exactly those: every queue has its screen, no other place has one', () {
      for (final String q in _queues) {
        expect(moderatorQueueFor(q), isNotNull, reason: '$q has no screen: the router and the rule disagree');
      }
      for (final String other in <String>[..._otherPlaces, 'billingQueue', '', 'nonsense']) {
        expect(moderatorQueueFor(other), isNull, reason: '$other is not a queue');
      }
      expect(moderatorQueueFor(null), isNull);
    });

    test('core\'s places (notifications.ts) name exactly those queues, and every other place the rule leaves alone', () {
      final String ts = File('../backend/core/src/notifications.ts').readAsStringSync();
      expect(queuePlacesIn(ts), _queues.toSet(), reason: 'a queue the server added, or dropped, is not the app\'s list');
      for (final String other in _otherPlaces) {
        expect(ts, contains("'$other'"), reason: '$other: this test\'s list of the other places has drifted from core');
      }
    });

    test('WRONG-PICK FIXTURES: the check sees a queue missing from either side (it is not green by reading nothing)', () {
      // The server adds an eighth queue, and the app's list has not got it.
      const String grown = "export const NOTIFICATION_PLACES = [\n  'propertyQueue', 'billingQueue', // a new one\n  'account',\n] as const;";
      expect(queuePlacesIn(grown), <String>{'propertyQueue', 'billingQueue'});
      expect(missingFrom(NotificationTarget.queues, queuePlacesIn(grown)), <String>{'billingQueue'});
      // The app's list lost one the server still names.
      final Set<String> shrunk = NotificationTarget.queues.difference(<String>{'complaintQueue'});
      expect(missingFrom(shrunk, _queues.toSet()), <String>{'complaintQueue'});
      // A queue named only in a comment is not a place.
      expect(queuePlacesIn("export const NOTIFICATION_PLACES = [\n  'adQueue', // not 'ghostQueue'\n] as const;"), <String>{'adQueue'});
    });
  });

  group('THE RULE, in the one decision every place asks (NotificationPrefs.allows)', () {
    test('«تحديثات أعمالك وعروضك» off: a `system` notice opening each of the seven queues still shows', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      for (final String q in _queues) {
        expect(NotificationPrefs.instance.allows(NotificationType.system, opens: q), isTrue, reason: q);
      }
    });

    test('every switch that can move off: no type, opening a queue, is silenced', () async {
      await _muteEverythingThatCanBe();
      for (final NotificationType type in NotificationType.values) {
        for (final String q in _queues) {
          expect(NotificationPrefs.instance.allows(type, opens: q), isTrue, reason: '$type opening $q');
        }
      }
    });

    test('a `system` notice that opens no queue DOES stay the switch\'s to silence — the rule is not «system always shows»', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      for (final String? opens in <String?>[null, '', 'account', 'complaint', 'myOffers', 'ratings', 'myClosedChats', 'request']) {
        expect(NotificationPrefs.instance.allows(NotificationType.system, opens: opens), isFalse, reason: 'opens $opens');
      }
      expect(NotificationPrefs.instance.allows(NotificationType.system), isFalse, reason: 'and with no `opens` asked at all');
      expect(NotificationPrefs.instance.allows(NotificationType.requestUpdate, opens: 'myOffers'), isFalse);
    });

    test('WRONG-PICK FIXTURES: an UNKNOWN place stays mutable — by the list, not by a guess from a name ending «Queue» or from its case', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      for (final String unknown in <String>['billingQueue', 'Queue', 'queue', 'COMPLAINTQUEUE', 'ComplaintQueue', 'complaintQueue ', ' adQueue', 'complaintQueues', 'queues']) {
        expect(NotificationPrefs.instance.allows(NotificationType.system, opens: unknown), isFalse, reason: '«$unknown» is not on the list');
      }
    });

    test('nothing muted: everything shows, queue or not (the control); the two fixed channels still show with every switch off', () async {
      for (final NotificationType type in NotificationType.values) {
        expect(NotificationPrefs.instance.allows(type, opens: null), isTrue, reason: '$type');
      }
      await _muteEverythingThatCanBe();
      expect(NotificationPrefs.instance.allows(NotificationType.moderation), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.newMessage), isTrue);
    });

    test('no caller in lib asks by the TYPE alone any more: every `allows(` carries the place the notice opens', () {
      final List<String> bare = <String>[];
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        final String src = f.readAsStringSync();
        for (final Match m in RegExp(r'\.allows\(([^)]*)\)').allMatches(src)) {
          if (!m.group(1)!.contains('opens:')) bare.add('${f.path}: ${m.group(0)}');
        }
      }
      expect(bare, isEmpty, reason: 'a type-only ask mutes a doorbell');
    });
  });

  group('THE BANNER of a push heard while the app is open (PushService)', () {
    Future<void> pumpApp(WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext _, Widget? __) => MaterialApp(
          navigatorKey: PushService.instance.navigatorKey,
          home: const Scaffold(body: Text('home')),
        ),
      ));
    }

    RemoteMessage push(String body, Map<String, dynamic> data) =>
        RemoteMessage(notification: RemoteNotification(title: 'عنوان', body: body), data: data);

    Future<void> letItGo(WidgetTester tester) async {
      await tester.pump(PushBanner.dwell + const Duration(seconds: 1));
      await tester.pumpAndSettle();
    }

    testWidgets('work updates off: a doorbell\'s banner is drawn, for each of the seven queues', (WidgetTester tester) async {
      await pumpApp(tester);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      for (final String q in _queues) {
        PushService.instance.foregroundForTesting(push('بانتظار المراجعة $q', <String, dynamic>{'type': 'system', 'targetType': q}));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.text('بانتظار المراجعة $q'), findsOneWidget, reason: q);
        await letItGo(tester);
      }
    });

    testWidgets('work updates off: a `system` push that opens no queue (a welcome, no place at all), and a work update, draw nothing', (WidgetTester tester) async {
      await pumpApp(tester);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      for (final Map<String, dynamic> data in <Map<String, dynamic>>[
        <String, dynamic>{'type': 'system', 'targetType': 'account'},
        <String, dynamic>{'type': 'system'},
        <String, dynamic>{'type': 'system', 'targetType': 'billingQueue'},
        <String, dynamic>{'type': 'requestUpdate', 'targetType': 'myOffers'},
      ]) {
        PushService.instance.foregroundForTesting(push('نص هادئ', data));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.text('نص هادئ'), findsNothing, reason: '$data is muted');
        await letItGo(tester);
      }
    });

    testWidgets('CONTROL: nothing muted, the same pushes all draw', (WidgetTester tester) async {
      await pumpApp(tester);
      for (final Map<String, dynamic> data in <Map<String, dynamic>>[
        <String, dynamic>{'type': 'system', 'targetType': 'account'},
        <String, dynamic>{'type': 'system', 'targetType': 'complaintQueue'},
      ]) {
        PushService.instance.foregroundForTesting(push('نص ظاهر', data));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.text('نص ظاهر'), findsOneWidget, reason: '$data');
        await letItGo(tester);
      }
    });
  });

  group('THE INBOX LIST (NotificationsCubit)', () {
    final NotificationModel bell = _notice('n-bell', NotificationType.system, 'complaintQueue');
    final NotificationModel welcome = _notice('n-welcome', NotificationType.system, 'account');
    final NotificationModel work = _notice('n-work', NotificationType.requestUpdate, 'myOffers');
    final NotificationModel unplaced = _notice('n-unplaced', NotificationType.system, null);

    List<String> ids(NotificationsCubit cubit) => cubit.notifications.map((NotificationModel n) => n.id).toList();

    test('work updates off: the doorbell row stays, the welcome, the work update and the notice with no place go', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      final _Inbox inbox = _Inbox()..page = <NotificationModel>[bell, welcome, work, unplaced];
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await cubit.loadFirstPage();
      expect(ids(cubit), <String>['n-bell']);
    });

    test('CONTROL: nothing muted, all four rows are there', () async {
      final _Inbox inbox = _Inbox()..page = <NotificationModel>[bell, welcome, work, unplaced];
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await cubit.loadFirstPage();
      expect(ids(cubit), <String>['n-bell', 'n-welcome', 'n-work', 'n-unplaced']);
    });

    test('a switch turned off with the list on screen: the rows go, the doorbell does not', () async {
      final _Inbox inbox = _Inbox()..page = <NotificationModel>[bell, welcome, work];
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await cubit.loadFirstPage();
      expect(ids(cubit), <String>['n-bell', 'n-welcome', 'n-work']);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      await pumpEventQueue();
      expect(ids(cubit), <String>['n-bell']);
    });
  });

  group('THE BELL\'S COUNT: the server counts by TYPE, so for the moderators\' list `system` is not told as muted', () {
    Set<NotificationType> myWorkTypes() => <NotificationType>{
          for (final NotificationType t in NotificationType.values)
            if (channelFor(t) == NotificationChannel.myWork) t,
        };

    test('an account on the moderators\' list, work updates off: every work type is told muted EXCEPT `system`, the doorbells\' type', () async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      final _Inbox inbox = _Inbox();
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.last, myWorkTypes().difference(<NotificationType>{NotificationType.system}));
      expect(inbox.mutedAtAsk.last, contains(NotificationType.requestUpdate), reason: 'the rest of the switch still silences');
    });

    test('CONTROL: an account not on the list, work updates off: `system` is told muted with the rest, as before', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      final _Inbox inbox = _Inbox();
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.last, myWorkTypes());
    });

    test('the standing arrives AFTER the cubit started (the profile loads late): the bell is asked again with the new set, and again when it is lost', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      final _Inbox inbox = _Inbox();
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.last, contains(NotificationType.system), reason: 'not known as a moderator yet');
      final int before = inbox.mutedAtAsk.length;
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.length, before + 1, reason: 'asked once more');
      expect(inbox.mutedAtAsk.last, isNot(contains(NotificationType.system)));
      ModeratorSession.instance.forget();
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.last, contains(NotificationType.system), reason: 'taken off the list: the doorbells are gone, the switch is whole again');
    });

    test('a closed cubit no longer listens to the moderators\' list', () async {
      await NotificationPrefs.instance.setMuted(NotificationChannel.myWork, true);
      final _Inbox inbox = _Inbox();
      final NotificationsCubit cubit = NotificationsCubit(inbox: inbox)..start(_me);
      await pumpEventQueue();
      await cubit.close();
      final int before = inbox.mutedAtAsk.length;
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpEventQueue();
      expect(inbox.mutedAtAsk.length, before);
    });
  });
}
