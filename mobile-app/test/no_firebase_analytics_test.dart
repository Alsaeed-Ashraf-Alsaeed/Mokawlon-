// منصة مقاولون — Firebase Analytics is gone from the new version (owner, 24 Oct 2026).
//
// No line of lib/ ever imported it: the plugin started itself natively at launch and sent usage
// events to Google, which is why the census of Firebase imports could not see it. So the guard is
// on the dependency, where it came in; on the lock, where another package would bring it back; and
// on lib/'s imports, where code would ask for it again.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('the app depends on no Firebase Analytics, and nothing in lib/ imports it', () {
    final List<String> pubspec = File('pubspec.yaml').readAsLinesSync();
    // The control: the same scan finds a Firebase dependency the app keeps.
    expect(pubspec.where((String l) => l.trimLeft().startsWith('firebase_core:')), isNotEmpty,
        reason: 'run from mobile-app/; an empty scan would prove nothing');
    expect(pubspec.where((String l) => l.trimLeft().startsWith('firebase_analytics')), isEmpty);

    // And not through another package: the lock lists every package the build resolves, transitive ones too.
    final List<String> lock = File('pubspec.lock').readAsLinesSync();
    expect(lock.where((String l) => l.trimLeft().startsWith('firebase_core:')), isNotEmpty,
        reason: 'the same scan finds a package the lock keeps');
    expect(lock.where((String l) => l.trimLeft().startsWith('firebase_analytics')), isEmpty);

    final List<String> imports = <String>[];
    int core = 0;
    for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart')) continue;
      final List<String> lines = entity.readAsLinesSync();
      for (int i = 0; i < lines.length; i++) {
        if (lines[i].contains('package:firebase_analytics/')) imports.add('${entity.path}:${i + 1}');
        if (lines[i].contains('package:firebase_core/')) core++;
      }
    }
    // The control: the same walk finds the Firebase package lib/ keeps importing.
    expect(core, isPositive, reason: 'a walk that read no file would prove nothing');
    expect(imports, isEmpty);
  });
}
