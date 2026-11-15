// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// AN EMULATOR BUILD SKIPS FIREBASE'S APP CHECK, AND NO OTHER BUILD DOES (the owner, 15 Nov 2026, first-hand: «yes» to
// an agent-side iOS SMS test). Against the local Auth emulator, FirebaseAuth on an iOS simulator checks the app with its
// reCAPTCHA page at https://<the emulator's host>/__/auth/handler, which the emulator (plain http) never serves, so the
// send never comes back; FirebaseSmsSignIn therefore sets appVerificationDisabledForTesting in its emulator branch. The
// same switch in a real build would make Firebase refuse every real number, so this holds where it may be set: inside
// the branch that only a debug or profile build given FIREBASE_AUTH_EMULATOR enters, and nowhere else in lib/.
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/auth_cubit/sms_sign_in.dart';

const String _seam = 'lib/logic/auth_cubit/sms_sign_in.dart';
const String _branch = 'if (!kReleaseMode && _emulator.isNotEmpty) {';

/// [source] with each line's `//` comment cut off, so words in a comment are never taken for code.
String _withoutComments(String source) => source.split('\n').map((String line) {
      final int at = line.indexOf('//');
      return at < 0 ? line : line.substring(0, at);
    }).join('\n');

/// The block [head] opens (it ends with its `{`), up to its own closing brace; '' when [head] is not there.
String _blockOpenedBy(String source, String head) {
  final int start = source.indexOf(head);
  if (start < 0) return '';
  int depth = 0;
  for (int i = start + head.length - 1; i < source.length; i++) {
    if (source[i] == '{') depth++;
    if (source[i] == '}' && --depth == 0) return source.substring(start, i + 1);
  }
  return '';
}

/// How many times [word] is in the code (not the comments) of each file under lib/ that has it.
Map<String, int> _inLib(String word) {
  final Map<String, int> found = <String, int>{};
  for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
    if (f is! File || !f.path.endsWith('.dart')) continue;
    final int n = word.allMatches(_withoutComments(f.readAsStringSync())).length;
    if (n > 0) found[f.path] = n;
  }
  return found;
}

void main() {
  final String code = _withoutComments(File(_seam).readAsStringSync());

  test('the emulator branch turns the app check off, and only a build given FIREBASE_AUTH_EMULATOR reaches it', () {
    expect(code, contains("static const String _emulator = String.fromEnvironment('FIREBASE_AUTH_EMULATOR');"));
    final String branch = _blockOpenedBy(code, _branch);
    expect(branch, isNotEmpty, reason: 'the emulator branch is not there as «$_branch»');
    expect(branch, contains('await auth.useAuthEmulator(host, port);'));
    expect(branch, contains('await auth.setSettings(appVerificationDisabledForTesting: true);'));
  });

  test('nothing else in lib/ turns it off, or arms the emulator', () {
    expect(_inLib('appVerificationDisabledForTesting'), <String, int>{_seam: 1});
    expect(_inLib('useAuthEmulator'), <String, int>{_seam: 1});
  });

  test('a build given no emulator never touches the settings: a send, a refresh and a sign-out', () async {
    // The premise: this run was given no FIREBASE_AUTH_EMULATOR, as no build but an emulator walk's is.
    expect(const String.fromEnvironment('FIREBASE_AUTH_EMULATOR'), isEmpty);
    final _RecordingAuth auth = _RecordingAuth();
    final FirebaseSmsSignIn sms = FirebaseSmsSignIn(auth: auth);
    expect(await sms.send('+966500000003'), SmsSendOutcome.codeSent);
    await expectLater(sms.refreshedToken(), throwsA(isA<SmsSignInError>()));
    await sms.signOut();
    // Control: the seam did reach this FirebaseAuth, so an absence below is a call not made, not a fake never used.
    expect(auth.calls, containsAll(<Symbol>[#verifyPhoneNumber, #currentUser, #signOut]));
    expect(auth.calls, isNot(contains(#setSettings)));
    expect(auth.calls, isNot(contains(#useAuthEmulator)));
  });
}

/// FirebaseAuth that records every member the seam asks for, through noSuchMethod, so it compiles against every
/// firebase_auth whose setSettings takes different arguments. A send answers codeSent; a getter answers null.
class _RecordingAuth extends Fake implements FirebaseAuth {
  final List<Symbol> calls = <Symbol>[];

  @override
  dynamic noSuchMethod(Invocation invocation) {
    calls.add(invocation.memberName);
    if (invocation.memberName == #verifyPhoneNumber) {
      (invocation.namedArguments[#codeSent] as PhoneCodeSent)('verification-id', null);
    }
    if (invocation.isGetter) return null;
    return Future<void>.value();
  }
}
