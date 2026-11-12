// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE EVENTS THAT READ WHAT WAITS ON THE CALLER (S-H; owner, 12 Nov 2026): a deal push while the app is open, and the strip's own
// answer or rating, each read the banner's list once where it happens (the chat unread count does the same for a chat push and a
// conversation marked read). The shell's own events (it opening, the app coming back) are in home_deal_banner_test.dart.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';

import 'deal_tasks_support.dart';

/// The strip's store with the one proposal the cubit answers, and the calls it is asked.
class _StripStore extends FakeDealStore {
  Completer<Deal>? hold;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => ThreadDeal(
        deal: Deal(
          id: 'd-1',
          advertId: 'a-1',
          advertTitle: 'شقة',
          phase: DealPhase.proposed,
          mine: DealSide.taker,
          proposedAt: DateTime.utc(2026, 11, 12, 10),
          canRate: true,
        ),
      );
}

void main() {
  // The push service looks for a navigator key's context: the binding has to exist for that to answer null.
  TestWidgetsFlutterBinding.ensureInitialized();
  late FakeTaskReads reads;

  setUp(() {
    reads = FakeTaskReads();
    DealTasks.shared = DealTasks(reads.read, FakeDealStore());
  });

  tearDown(() => DealTasks.shared = null);

  group('a push while the app is open', () {
    test('a proposal made to this account, the answer to theirs, a rating of theirs and a `system` push (a proposal withdrawn or '
        'voided) each read the list once', () {
      for (final String type in <String>['dealProposed', 'dealConfirmed', 'dealDeclined', 'propertyRated', 'system']) {
        final int before = reads.asked;
        PushService.instance.foregroundForTesting(RemoteMessage(data: <String, dynamic>{'type': type, 'targetType': 'property', 'targetId': 'p1'}));
        expect(reads.asked, before + 1, reason: type);
      }
    });

    test('any other push does not: a chat message, a project rating, a moderator\'s decision, one with no type', () {
      for (final Map<String, dynamic> data in <Map<String, dynamic>>[
        <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': 'c1'},
        <String, dynamic>{'type': 'newRating', 'targetType': 'worker', 'targetId': 'w1'},
        <String, dynamic>{'type': 'moderation', 'targetType': 'property', 'targetId': 'p1'},
        <String, dynamic>{'targetType': 'property', 'targetId': 'p1'},
        <String, dynamic>{'type': 'a type this build has never heard of'},
      ]) {
        PushService.instance.foregroundForTesting(RemoteMessage(data: data));
      }
      expect(reads.asked, 0);
    });
  });

  group('the strip\'s own calls', () {
    late _StripStore store;
    late DealCubit cubit;

    setUp(() async {
      store = _StripStore();
      cubit = DealCubit(store, 'chat-1');
      addTearDown(cubit.close);
      await cubit.load();
    });

    test('an answer the server took reads the list once', () async {
      expect(await cubit.answer(true), isTrue);
      expect(store.calls, <String>['answer d-1 true']);
      expect(reads.asked, 1);
    });

    test('an answer the server refused reads it once too: the world moved', () async {
      store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'deal_settled'});
      expect(await cubit.answer(false), isFalse);
      expect(reads.asked, 1);
    });

    test('and a room that was left while the call was on its way still tells the banner', () async {
      store.gate = Completer<Deal>();
      final Future<bool> answering = cubit.answer(true);
      await cubit.close();
      store.gate!.complete(dealOf('d-1'));
      expect(await answering, isTrue);
      expect(reads.asked, 1, reason: 'the answer was taken whether or not the room was still there to hear it');
    });
  });
}
