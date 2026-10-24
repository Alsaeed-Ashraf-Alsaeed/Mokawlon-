// منصة مقاولون — the commission pledge is gone (owner, 24 Oct 2026).
//
// «معاهدة مقاولون» had every contractor swear by God to pay a 1% commission: once per device after
// signing in, and again after each market listing. The owner removed it. A copy brought back — by a
// merge, or by restoring the dialog — is red here. It matches the words as the screen showed them;
// a pledge rebuilt in other words would pass.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('no screen asks a contractor to swear the commission pledge', () {
    // The control: the same scan finds a sentence every build shows, so an empty scan, or one that
    // misreads Arabic, cannot pass.
    expect(_linesMatching(RegExp('تسجيل الدخول')), isNotEmpty,
        reason: 'run from mobile-app/; an empty scan would prove nothing');
    // Its title, and the oath it asked for.
    expect(_linesMatching(RegExp('معاهدة مقاولون|أتعهد وأقسم')), isEmpty);
  });
}

/// Every line under lib/ that [pattern] matches, as `path:line`.
List<String> _linesMatching(RegExp pattern) {
  final List<String> found = <String>[];
  for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) continue;
    final List<String> lines = entity.readAsLinesSync();
    for (int i = 0; i < lines.length; i++) {
      if (pattern.hasMatch(lines[i])) found.add('${entity.path}:${i + 1}');
    }
  }
  return found;
}
