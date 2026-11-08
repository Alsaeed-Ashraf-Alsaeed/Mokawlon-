// A gate on the seam, not a test of behaviour. The app is API-only (owner,
// 2 Nov): Firebase stays for push, so the only Firebase packages lib/ may import
// are firebase_core and firebase_messaging, and only in the three files that
// set push up — plus firebase_auth in the one SMS seam (owner, 7 Nov: "firebase
// for sms"), whose use is held by sign_in_identity_test: Firebase texts the code
// and is never asked who is signed in. An allowlist, so a new SDK — or an old one brought
// back — fails here by name. The control is push_service's own import: an empty
// scan means the gate is reading the wrong tree.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

final RegExp _firebaseImport = RegExp(r"import 'package:((?:firebase|cloud)_[a-z_]*)/");

/// `file: package` for every Firebase import under lib/.
List<String> _firebaseImports() => Directory('lib')
    .listSync(recursive: true)
    .whereType<File>()
    .where((File f) => f.path.endsWith('.dart'))
    .expand((File f) => _firebaseImport
        .allMatches(f.readAsStringSync())
        .map((RegExpMatch m) => '${f.path.replaceAll(r'\', '/')}: ${m.group(1)}'))
    .toList()
  ..sort();

const Set<String> _push = <String>{
  'lib/firebase_options.dart: firebase_core',
  'lib/main.dart: firebase_core',
  'lib/logic/push/push_service.dart: firebase_messaging',
  'lib/logic/auth_cubit/sms_sign_in.dart: firebase_auth',
};

void main() {
  test('the gate can see an import: push_service holds firebase_messaging', () {
    expect(Directory('lib/logic').existsSync(), isTrue, reason: 'run from mobile-app/');
    expect(_firebaseImports(), contains('lib/logic/push/push_service.dart: firebase_messaging'),
        reason: 'an empty scan means the gate is reading the wrong tree');
  });

  test('lib/ imports no Firebase SDK but push\'s two, and those only where push is set up', () {
    expect(_firebaseImports().where((String i) => !_push.contains(i)), isEmpty,
        reason: 'the app is API-only: Firestore, Storage and Functions are gone, and Auth is the SMS seam alone');
  });
}
