// منصة مقاولون — the app writes its numbers in Western digits; an Arabic-Indic digit in a string is the exception, named below (F-sweep F07).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Typed fields convert to Western digits, prices, counts and relative times print them, the form hints say «مثال: 2». The filters
// said «آخر ٣٠ يومًا» and «٤٫٥ نجوم فأعلى», the report sheet «خلال ٢٤ ساعة», so one screen mixed the two. Every file below is an
// exception for the reason written beside it; any other file with an Arabic-Indic digit in a string fails here, by name.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// The exceptions, each for its reason. The side that must be exhaustive is this list, not the files that offend.
const Map<String, String> _allowed = <String, String>{
  'lib/data/privacy_policy.dart': 'the owner\'s text',
  'lib/data.dart': 'the terms are the owner\'s text',
  'lib/ui/pages/complaints_page.dart': 'the REGA complaints register\'s procedure: the legal lane\'s',
  'lib/data/models/complaint.dart': 'the REGA complaints register\'s procedure: the legal lane\'s',
  'lib/ui/widgets/quotes/quote_widgets.dart': '«عمولة مقاولون ١٪»: Western digits beside «٪» reorder in a right-to-left line (F12)',
  'lib/data/projects/project_schema.dart': 'F-sweep batch S writes its choices in Western digits; it leaves this list when it lands',
  'lib/data/arabic_text.dart': 'the digit folding itself',
  'lib/data/api/listings_writes.dart': 'the digit folding of a typed price',
  'lib/ui/widgets/sponsored/ad_price.dart': 'the patterns that read a typed price in any digits',
};

final RegExp _eastern = RegExp('[٠-٩]');

List<String> _offenders(Map<String, List<String>> files) => <String>[
      for (final MapEntry<String, List<String>> f in files.entries)
        if (!_allowed.containsKey(f.key))
          for (final (int i, String line) in f.value.indexed)
            if (!line.trimLeft().startsWith('//') && _eastern.hasMatch(line)) '${f.key}:${i + 1}',
    ];

void main() {
  test('NO STRING IN lib/ OUTSIDE THE NAMED EXCEPTIONS WRITES AN ARABIC-INDIC DIGIT', () {
    final Map<String, List<String>> files = <String, List<String>>{
      for (final File f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart')) f.path: f.readAsLinesSync(),
    };
    expect(files.length, greaterThan(300), reason: 'CONTROL: the scan reads the app, run from mobile-app/');
    expect(_offenders(files), isEmpty, reason: 'write the number in Western digits, or name the file above with its reason');
  });

  test('THE WRONG PICK: the old labels are what the scan refuses; a comment, a Western label and a named file pass', () {
    final Map<String, List<String>> old = <String, List<String>>{
      'lib/data/posted_since.dart': <String>["  PostedSince(30, 'آخر ٣٠ يومًا'),"],
      'lib/logic/users_cubit/rated_filter.dart': <String>["    (4.5, '٤٫٥ نجوم فأعلى'),"],
    };
    expect(_offenders(old), <String>['lib/data/posted_since.dart:1', 'lib/logic/users_cubit/rated_filter.dart:1']);
    expect(_offenders(<String, List<String>>{
      'lib/x.dart': <String>["  PostedSince(30, 'آخر 30 يومًا'),", '/// «آخر ٣٠ يومًا» was the old label'],
      'lib/data/privacy_policy.dart': <String>["  'خلال ٣٠ يومًا',"],
    }), isEmpty);
    expect(_eastern.hasMatch('٣'), isTrue, reason: 'CONTROL');
  });

  test('EVERY NAMED EXCEPTION STILL EXISTS AND STILL NEEDS ITS PLACE: a stale line here hides nothing, so it goes', () {
    for (final String path in _allowed.keys) {
      final File f = File(path);
      expect(f.existsSync(), isTrue, reason: '$path is gone: drop it from the list');
      expect(f.readAsLinesSync().any((String l) => !l.trimLeft().startsWith('//') && _eastern.hasMatch(l)), isTrue,
          reason: '$path writes no Arabic-Indic digit outside a comment any more: drop it from the list');
    }
  });
}
