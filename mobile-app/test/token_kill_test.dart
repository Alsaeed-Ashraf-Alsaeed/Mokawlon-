// A push token killed at FCM (55c fix, c8's 55c-1): the owed mark is written BEFORE the
// attempt, so a kill that never returns — no signal, or the process gone mid-call — is still
// owed; a kill that lands clears it; an owed kill is finished later, keeps its mark when it
// fails again, and never throws.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/push/token_kill.dart';

void main() {
  test('the mark is written before FCM is asked, and cleared once it answers', () async {
    bool owed = false;
    bool? owedWhenAsked;
    await killPushToken(
      deleteAtFcm: () async => owedWhenAsked = owed,
      markOwed: (bool v) async => owed = v,
    );
    expect(owedWhenAsked, isTrue, reason: 'a kill that never returns must already be owed');
    expect(owed, isFalse);
  });

  test('FCM unreachable: the kill throws and stays owed', () async {
    bool owed = false;
    await expectLater(
      killPushToken(deleteAtFcm: () async => throw StateError('SERVICE_NOT_AVAILABLE'), markOwed: (bool v) async => owed = v),
      throwsStateError,
    );
    expect(owed, isTrue);
  });

  test('an owed kill is finished and its mark cleared', () async {
    bool owed = true;
    int asked = 0;
    await finishOwedPushTokenKill(
      isOwed: () async => owed,
      deleteAtFcm: () async => asked++,
      markOwed: (bool v) async => owed = v,
      onFailure: (Object e) => fail('no failure expected: $e'),
    );
    expect(asked, 1);
    expect(owed, isFalse);
  });

  test('an owed kill that fails again keeps its mark, reports, and does not throw', () async {
    bool owed = true;
    final List<Object> failures = <Object>[];
    await finishOwedPushTokenKill(
      isOwed: () async => owed,
      deleteAtFcm: () async => throw StateError('SERVICE_NOT_AVAILABLE'),
      markOwed: (bool v) async => owed = v,
      onFailure: failures.add,
    );
    expect(owed, isTrue);
    expect(failures.single, isA<StateError>());
  });

  test('one finish at a time: a second caller shares the run in flight, and a later one starts afresh', () async {
    final SingleFlight flight = SingleFlight();
    int runs = 0;
    final Completer<void> gate = Completer<void>();
    Future<void> body() async {
      runs++;
      await gate.future;
    }

    final Future<void> first = flight.run(body);
    final Future<void> second = flight.run(body);
    expect(runs, 1, reason: 'the launch and bind in the same second must not issue two deletes');
    gate.complete();
    await Future.wait(<Future<void>>[first, second]);
    await flight.run(() async => runs++);
    expect(runs, 2, reason: 'once the run is done, the next caller runs again');
  });

  test('nothing owed: FCM is not asked', () async {
    int asked = 0;
    await finishOwedPushTokenKill(
      isOwed: () async => false,
      deleteAtFcm: () async => asked++,
      markOwed: (bool v) async {},
      onFailure: (Object e) => fail('no failure expected: $e'),
    );
    expect(asked, 0, reason: 'this runs at every launch and every bind: with nothing owed it must not delete the token a signed-in account is filed under');
  });
}
