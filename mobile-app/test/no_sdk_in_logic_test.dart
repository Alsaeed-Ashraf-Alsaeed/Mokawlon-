// A gate on the seam, not a test of behaviour: nothing under lib/logic or
// lib/ui imports the Firestore SDK. Batch 52 took it out of the seven cubits
// that had it — five for a `DocumentSnapshot` cursor (now an opaque
// `PageCursor`), and every one for a `FirebaseException` catch, which comes
// from `firebase_core` (kept after the migration, for push). The control is
// the layer that still MUST import it: lib/data/web_services, until the API
// client replaces it file by file.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

List<String> _importingSdk(String dir) => Directory(dir)
    .listSync(recursive: true)
    .whereType<File>()
    .where((File f) => f.path.endsWith('.dart'))
    .where((File f) =>
        f.readAsStringSync().contains("import 'package:cloud_firestore/"))
    .map((File f) => f.path)
    .toList()
  ..sort();

void main() {
  test('the gate can see an import: web_services still holds the SDK', () {
    expect(Directory('lib/logic').existsSync(), isTrue,
        reason: 'run from mobile-app/');
    expect(_importingSdk('lib/data/web_services'), isNotEmpty,
        reason: 'an empty list here means the gate is reading the wrong tree');
  });

  test('nothing under lib/logic imports cloud_firestore', () {
    expect(_importingSdk('lib/logic'), isEmpty,
        reason: 'a cubit imports the Firestore SDK that batch 52 freed');
  });

  test('nothing under lib/ui imports cloud_firestore', () {
    expect(_importingSdk('lib/ui'), isEmpty);
  });
}
