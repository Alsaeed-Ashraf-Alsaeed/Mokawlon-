// A session the API ended (58b): nothing for a guest; otherwise this device's sign-out without
// A5, back to the welcome screen, and the code's own sentence — in that order. And one teardown
// at a time: an end arriving while the page's own sign-out runs joins it, so its steps and its
// sentence never run.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/push/token_kill.dart';
import 'package:real_state/logic/session/session_teardown.dart';

void main() {
  Future<List<String>> ended(String code, {bool signedIn = true}) async {
    final List<String> steps = <String>[];
    await onSessionEnded(
      code,
      signedIn: () => signedIn,
      tearDown: (Future<void> Function() body) => body(),
      signOutLocally: () async => steps.add('sign out locally'),
      backToGuest: () async => steps.add('back to guest'),
      tell: (String message) => steps.add('tell: $message'),
    );
    return steps;
  }

  test('a guest, or a device already torn down, is left alone', () async {
    expect(await ended('session_revoked', signedIn: false), isEmpty);
  });

  for (final String code in <String>['session_revoked', 'token_invalid', 'unauthenticated']) {
    test('$code: sign out locally, back to guest, then its own sentence', () async {
      expect(await ended(code), <String>['sign out locally', 'back to guest', 'tell: ${kApiMessages[code]}']);
    });
  }

  test('an end arriving during the page\'s own sign-out joins it: its steps and its sentence never run', () async {
    final SingleFlight flight = SingleFlight();
    final Completer<void> pageGate = Completer<void>();
    final List<String> steps = <String>[];
    final Future<void> page = flight.run(() async {
      steps.add('page: signing out');
      await pageGate.future;
      steps.add('page: back to guest');
    });
    final Future<void> listener = onSessionEnded(
      'session_revoked',
      signedIn: () => true,
      tearDown: flight.run,
      signOutLocally: () async => steps.add('listener: sign out'),
      backToGuest: () async => steps.add('listener: back to guest'),
      tell: (String m) => steps.add('listener: tell'),
    );
    pageGate.complete();
    await Future.wait(<Future<void>>[page, listener]);
    expect(steps, <String>['page: signing out', 'page: back to guest'],
        reason: 'one restart, and no "you were signed out" for a person who tapped sign out');
  });

  test('the app\'s teardown is one flight: two at once run the first\'s steps only', () async {
    final Completer<void> gate = Completer<void>();
    int runs = 0;
    final Future<void> first = tearDownSession(() async { runs++; await gate.future; });
    final Future<void> second = tearDownSession(() async { runs++; });
    gate.complete();
    await Future.wait(<Future<void>>[first, second]);
    expect(runs, 1);
  });
}
