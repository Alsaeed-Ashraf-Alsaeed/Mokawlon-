// منصة مقاولون — the commission pledge is gone (owner, 24 Oct 2026).
//
// «معاهدة مقاولون» had every contractor swear by God to pay a 1% commission: once per device after
// signing in, and again after each market listing. The owner removed it. A copy brought back — by a
// merge, or by restoring the dialog — is red here. It matches the pledge's stems — عاهد (in
// «معاهدة» and in the verse's «عاهدتم»), أتعهد, أقسم — so any ONE of the dialog's six strings brought
// back is red, not only its title and its oath (the site lane's O2: the two-phrase form missed «كما
// أتعهد بدفع العمولة…» and «…قسم المعاهدة»). Not the bare «عهد»: the terms of use say «تتعهد», and a
// guard that is red on the terms is a guard someone turns off. The trade: a first-person «أتعهد…» that
// is NOT the pledge — a consent line, say — would be red here too; it is the guard's to be shown it.
// A pledge rebuilt in other words would still pass.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('no screen asks a contractor to swear the commission pledge', () {
    // The control: the same scan finds a sentence every build shows, so an empty scan, or one that
    // misreads Arabic, cannot pass.
    expect(_linesMatching(RegExp('تسجيل الدخول')), isNotEmpty,
        reason: 'run from mobile-app/; an empty scan would prove nothing');
    // Its stems: the title, the verse, the oath, the deadline, the button and the refusal each carry one.
    expect(_linesMatching(RegExp('عاهد|أتعهد|أقسم')), isEmpty);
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
