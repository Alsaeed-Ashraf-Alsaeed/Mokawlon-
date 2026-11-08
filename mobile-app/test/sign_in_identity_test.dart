// منصة مقاولون — who is signed in after a sign-in made in this run, and who may ask.
//
// A sign-in stored the phone and went home; only `main()` reads the stored phone back, and a
// sign-in does not re-run it, so the in-memory `userPhone` stayed null until the next cold start.
// Every reader of it saw nobody: the save buttons kept a save on this device only, the API build's
// forms refused to publish, and a session the API ended was ignored. `rememberSignedIn` is the
// one place a sign-in sets both; `otp_page.dart` calls it.

import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart' show apiMessage;
import 'package:real_state/data/api/session_events.dart';
import 'package:real_state/logic/push/push_service.dart' show PushService;
import 'package:real_state/main.dart' show listenForEndedSessions, rememberSignedIn, signedInHere, userPhone;
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966552160051';

/// What a device reads after «sign out of all devices» from another phone.
final String _revoked = apiMessage(const ApiException(401, 'session_revoked'));

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    userPhone = null;
  });
  tearDown(() => userPhone = null);

  test('a sign-in sets the phone in memory as well as in preferences, where a cold start reads it', () async {
    expect(signedInHere(), isFalse, reason: 'the control: nobody before the sign-in');
    await rememberSignedIn(_phone);
    expect(userPhone, _phone);
    expect(signedInHere(), isTrue);
    expect((await SharedPreferences.getInstance()).getString('phone'), _phone,
        reason: '`setUserPhone` reads this key at the next launch');
  });

  test('a session the API ends after a sign-in made in this run is torn down once, not ignored', () async {
    final List<String> ran = <String>[];
    final Completer<void> signingOut = Completer<void>();
    // The listener `main()` subscribes, with who is signed in and the shared teardown as it has
    // them; only the steps that would sign out, restart and toast are recorded instead of run.
    final StreamSubscription<String> listening = listenForEndedSessions(
      signOutLocally: () async {
        ran.add('signOutLocally');
        await signingOut.future;
      },
      backToGuest: () async {
        ran.add('backToGuest');
        userPhone = null;
      },
      tell: (String message) => ran.add('tell: $message'),
    );
    addTearDown(listening.cancel);

    // What a sign-in left before: the stored phone only, so the end was read as a guest's.
    await (await SharedPreferences.getInstance()).setString('phone', _phone);
    SessionEvents.reportEnded('session_revoked');
    await _settle();
    expect(ran, isEmpty, reason: 'the control: a device holding nobody has nothing to tear down');

    // Two ends arriving while the first teardown is still signing out: the second joins it, and
    // the first one's code is the sentence.
    await rememberSignedIn(_phone);
    SessionEvents.reportEnded('session_revoked');
    SessionEvents.reportEnded('token_invalid');
    await _settle();
    signingOut.complete();
    await _settle();
    expect(ran, <String>['signOutLocally', 'backToGuest', 'tell: $_revoked']);
  });

  testWidgets('the sentence after an ended session is shown, on the navigator the restart keeps', (WidgetTester tester) async {
    // The `tell` `main()` wires, not a recorder: on the navigator's own context the toast found no
    // overlay, so nobody ever read the sentence, and its timer threw four seconds later.
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) =>
          MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: const Scaffold()),
    ));
    final StreamSubscription<String> listening = listenForEndedSessions(
      signOutLocally: () async {},
      backToGuest: () async => userPhone = null,
    );
    addTearDown(listening.cancel);
    userPhone = _phone;

    SessionEvents.reportEnded('session_revoked');
    await tester.pump(); // the event and the teardown's steps
    await tester.pump(); // the frame the sentence waits for
    expect(find.text(_revoked), findsOneWidget);

    await tester.pump(const Duration(seconds: 5)); // its own dismissal, which threw when it never showed
    await tester.pump(const Duration(seconds: 1));
    expect(find.text(_revoked), findsNothing);
  });

  test('only main.dart writes the stored phone — a sign-in goes through rememberSignedIn, which sets userPhone too', () {
    // The old sign-in wrote the preference itself and nothing else; a new sign-in path written
    // that way would bring the stale `userPhone` back with it. What this cannot see: the key held
    // in a constant or a variable, and a write through anything but `setString`.
    final RegExp writesPhone = RegExp(r'''setString\(\s*['"]phone['"]''');
    // The controls: the scan finds the writes that are allowed, where they are, and a call
    // `dart format` split after its `(`.
    expect(_codeMatches('lib/main.dart', File('lib/main.dart').readAsStringSync(), writesPhone), isNotEmpty,
        reason: 'run from mobile-app/; an empty scan would prove nothing');
    expect(_codeMatches('split', "await p.setString(\n        'phone', signedInPhone);", writesPhone), <String>['split:1']);
    final List<String> writers = <String>[];
    for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart') || entity.path == 'lib/main.dart') continue;
      writers.addAll(_codeMatches(entity.path, entity.readAsStringSync(), writesPhone));
    }
    expect(writers, isEmpty);
  });

  test('nothing asks a Firebase session who is signed in — identity is the API\'s; Firebase only texts the SMS code', () {
    // `SignedIn.phone` is the answer; a screen asking Firebase Auth answers '' for every account,
    // which is how the forms came to refuse everybody. Since the SMS code is Firebase's (owner,
    // 7 Nov: "firebase for sms"), ONE file reaches Firebase Auth: the seam that sends and checks
    // the code, hands the ID token to the API and signs Firebase out. Nobody else may reach it,
    // and nothing anywhere reads a Firebase user as who is signed in.
    const String seam = 'lib/logic/auth_cubit/sms_sign_in.dart';
    final RegExp asksFirebase = RegExp(r'\bSession\s*\.\s*(phone|isSignedIn)\b|\bFirebaseAuth\s*\.\s*instance\b');
    final RegExp readsFirebaseUser = RegExp(
        r'\b(authStateChanges|userChanges|idTokenChanges)\b|\bcurrentUser\s*[?!]?\s*\.\s*(phoneNumber|uid|email|displayName)\b');
    // The controls: the scan reads the tree — it finds the screens that ask `SignedIn.phone` —
    // and finds a chain `dart format` split before its `.`.
    final RegExp asksSignedIn = RegExp(r'\bSignedIn\s*\.\s*phone\b');
    expect(_codeMatches('split', 'final User? user = FirebaseAuth\n    .instance.currentUser;', asksFirebase),
        <String>['split:1']);
    expect(_codeMatches('split', 'auth.currentUser\n    ?.phoneNumber', readsFirebaseUser), <String>['split:1']);
    final List<String> asking = <String>[], reading = <String>[], control = <String>[];
    for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart')) continue;
      final String text = entity.readAsStringSync();
      asking.addAll(_codeMatches(entity.path, text, asksFirebase));
      reading.addAll(_codeMatches(entity.path, text, readsFirebaseUser));
      control.addAll(_codeMatches(entity.path, text, asksSignedIn));
    }
    expect(control, isNotEmpty, reason: 'run from mobile-app/; an empty scan would prove nothing');
    expect(asking.map((String at) => at.split(':').first).toSet(), <String>{seam},
        reason: 'the seam reaches Firebase Auth, and nothing else does');
    expect(asking, hasLength(1));
    expect(reading, isEmpty);
    // The seam signs Firebase out, and the cubit asks it to after every answer of the door.
    expect(File(seam).readAsStringSync(), contains('.signOut()'));
    expect(File('lib/logic/auth_cubit/auth_cubit.dart').readAsStringSync(),
        matches(RegExp(r'finally\s*\{\s*await sms\.signOut\(\);')));
  });
}

/// Every pending event delivered and every step it started run as far as it can.
Future<void> _settle() => Future<void>.delayed(Duration.zero);

/// Where [pattern] matches [text]'s code, as `path:line`. Over the whole text, not line by line,
/// so a call split across lines is still one match; a line that is only a comment is blanked
/// first, which keeps the line numbers.
List<String> _codeMatches(String path, String text, RegExp pattern) {
  final String code =
      text.split('\n').map((String line) => line.trimLeft().startsWith('//') ? '' : line).join('\n');
  return <String>[
    for (final RegExpMatch match in pattern.allMatches(code))
      '$path:${'\n'.allMatches(code.substring(0, match.start)).length + 1}',
  ];
}
