// The app's sign-out (55c): the push token is read before anything forgets it, the local
// unbind skips the remote delete, A5 carries the token, the token is killed at FCM, and the
// stored phone goes with the tokens. Every step runs whatever the one before it did, and
// nothing reaches the page — its own reset (globals, device stores, restart) must run, or a
// keystore error leaves the spinner up and the account in memory.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/sign_out.dart';

void main() {
  test('the order: token read, unbind, A5 with that token, token killed at FCM, phone forgotten', () async {
    final List<String> steps = <String>[];
    final List<String> failures = <String>[];
    String? held = 'fcm-token-1';
    await apiSignOut(
      filedPushToken: () { steps.add('read token'); return held; },
      unbindLocally: () async { steps.add('unbind'); held = null; },
      logout: (String? t) async => steps.add('A5($t)'),
      killDeviceToken: () async => steps.add('kill at fcm'),
      forgetStoredPhone: () async => steps.add('forget phone'),
      onFailure: (String step, Object e) => failures.add(step),
    );
    expect(steps, <String>['read token', 'unbind', 'A5(fcm-token-1)', 'kill at fcm', 'forget phone'],
        reason: 'the token is read before the unbind forgets it, and the unbind (which stops re-filing) precedes the kill');
    expect(failures, isEmpty);
  });

  for (final String failing in <String>['unbind', 'logout', 'kill', 'phone']) {
    test('a $failing that throws: every other step still runs, the failure is reported, nothing is thrown', () async {
      final List<String> ran = <String>[];
      final List<String> failures = <String>[];
      Future<void> step(String name) async {
        ran.add(name);
        if (name == failing) throw StateError('$name refused');
      }

      await apiSignOut(
        filedPushToken: () => 'fcm-token-1',
        unbindLocally: () => step('unbind'),
        logout: (String? t) => step('logout'),
        killDeviceToken: () => step('kill'),
        forgetStoredPhone: () => step('phone'),
        onFailure: (String name, Object e) => failures.add('$name:${e.runtimeType}'),
      );
      expect(ran, <String>['unbind', 'logout', 'kill', 'phone'], reason: 'the phone and the tokens go together');
      expect(failures, <String>['$failing:StateError']);
    });
  }
}
