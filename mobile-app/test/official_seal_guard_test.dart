// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE SEAL, ONE WIDGET (pathwalk item 50). The rosette `Icons.verified` is what every account badge is drawn on, and `OfficialBadge` is
// the only widget that draws it as one (`OfficialMark.nafath`, `.fal`, `.rega`). A plain tick drawn anywhere else beside a name is a
// second, weaker badge that says «verified» for nothing: the contractor card once drew one for anyone who typed a number into a signup
// field. So `Icons.verified` is named in lib/ only where it is NOT an account badge, each place by file and how many times, and a
// new use anywhere else fails here until its place is decided and written down below.
//
// NO PLATFORM SEAL (legal issue 17; the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge only»). From 27 Nov to
// 10 Dec the platform's own «موثّق» (`OfficialMark.mokawlon`, the Mokawlon logo in a seal like Nafath's) stood beside a verified
// account's name at eleven places. It is drawn nowhere now: its value is gone from the enum, and the code of lib/ names neither it,
// nor its logo, nor the words it was read aloud with.
//
// The scan reads the code lines (a comment may name the icon) and `Icons.verified` as a whole word: `verified_user`, `verified_outlined`
// and `verified_rounded` are other icons (a filter's, a warranty's) and are not a seal.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Where `Icons.verified` stands, and why it is not an account badge. Counts are exact: a second use in an allowed file is a new use.
const Map<String, int> _allowed = <String, int>{
  // The seal itself: the rosette every mark is drawn on.
  'lib/ui/widgets/badges/official_badge.dart': 1,
  // The status card's own icon for «موثق» on the OWNER's page (not drawn to other people).
  'lib/ui/widgets/request/verified_badge.dart': 1,
  // REGA's advert mark «إعلان موثّق» (the ad licence checked, an ADVERT's mark, never a person's).
  'lib/ui/pages/property_page.dart': 1,
  'lib/ui/widgets/properties/property_card.dart': 1,
  'lib/ui/widgets/properties/my_property_card.dart': 1,
  // The Saudi Business Center's store seal on a store, not on a person.
  'lib/ui/widgets/sbc_seal_strip.dart': 1,
  // Green «done» ticks in forms and sheets: a step that was completed, not a badge.
  'lib/ui/widgets/nafath/nafath_verify_sheet.dart': 1,
  'lib/ui/widgets/rega/fal_check_card.dart': 1,
  'lib/ui/pages/property_form_page.dart': 2,
};

final RegExp _icon = RegExp(r'Icons\.verified\b');

/// The number of code lines of [file] that name the icon.
int _uses(File file) {
  int n = 0;
  for (final String line in file.readAsLinesSync()) {
    final int comment = line.indexOf('//');
    final String code = comment < 0 ? line : line.substring(0, comment);
    n += _icon.allMatches(code).length;
  }
  return n;
}

/// Every place in [source]'s code lines where a seal of [mark] is drawn INSIDE a `WidgetSpan`: the 400 characters before the mention, comments left out,
/// hold a `WidgetSpan(`. (A seal that is the last span of an ellipsized rich text is cut off with the words: its widget stays in the tree, and it is never placed.)
List<int> _sealsInSpans(String source, String mark) {
  final String code = source.split('\n').map((String l) {
    final int c = l.indexOf('//');
    return c < 0 ? l : l.substring(0, c);
  }).join('\n');
  return <int>[
    for (final Match m in RegExp(RegExp.escape(mark)).allMatches(code))
      if (code.substring(m.start < 400 ? 0 : m.start - 400, m.start).contains('WidgetSpan(')) m.start,
  ];
}

void main() {
  // All three seals, not the platform's alone: a «نفاذ» or «فال» seal in a WidgetSpan is hidden the same way (review of A4's second
  // push, D3). The floor per mark is the files that draw it today, so a scan that stopped finding them fails its control.
  for (final (String mark, int files) in <(String, int)>[
    ('OfficialMark.nafath', 6),
    ('OfficialMark.fal', 4),
  ]) {
    test('NO SEAL IS A SPAN OF AN ELLIPSIZED TEXT: $mark is drawn beside the name, in a Row or a Wrap, at every place (REVIEW S1)', () {
      final List<String> inSpans = <String>[];
      int scanned = 0;
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        final String source = f.readAsStringSync();
        if (!source.contains(mark)) continue;
        scanned++;
        if (_sealsInSpans(source, mark).isNotEmpty) inSpans.add(f.path);
      }
      expect(scanned, greaterThanOrEqualTo(files), reason: 'CONTROL: the files that draw $mark are all scanned');
      expect(inSpans, isEmpty, reason: 'a seal inside a WidgetSpan of a maxLines text is never painted for a name that fills the lines');
    });
  }

  test('the span scan sees a seal inside a WidgetSpan, and not one beside the text, nor one named in a comment', () {
    expect(_sealsInSpans('Text.rich(TextSpan(children: [WidgetSpan(child: OfficialBadge(OfficialMark.fal))]))', 'OfficialMark.fal'), hasLength(1));
    expect(_sealsInSpans('Row(children: [Text(name), OfficialBadge(OfficialMark.fal)])', 'OfficialMark.fal'), isEmpty);
    expect(_sealsInSpans('// WidgetSpan(\nRow(children: [OfficialBadge(OfficialMark.fal)])', 'OfficialMark.fal'), isEmpty);
    expect(_sealsInSpans('Text.rich(TextSpan(children: [WidgetSpan(child: OfficialBadge(OfficialMark.nafath))]))', 'OfficialMark.nafath'), hasLength(1));
  });


  test('`Icons.verified` is drawn only by the seal and by the places that are not an account badge, each exactly as often as written here', () {
    final Map<String, int> found = <String, int>{};
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final int n = _uses(f);
      if (n > 0) found[f.path.replaceAll('\\', '/')] = n;
    }
    expect(found, _allowed,
        reason: 'a plain tick beside a name is a second badge (and the platform\'s own is drawn nowhere, legal issue 17): add the place to _allowed '
            'with its reason only if it is not an account badge');
  });

  // Legal issue 17: no place may draw the platform's «موثّق» again. Read in the code lines, so a comment that tells its history is not a use.
  test('NO PLATFORM SEAL: lib/ names neither OfficialMark.mokawlon, nor its logo, nor the words it was read aloud with', () {
    final List<String> needles = <String>['OfficialMark.mokawlon', 'official/mokawlon', 'موثّق من منصة مقاولون', 'شعار «موثق»', 'شعار «موثّق»',
        'يظهر لعملائك', 'يظهر للعملاء كعلامة', 'الحسابات الموثّقة فقط'];
    final Map<String, List<String>> found = <String, List<String>>{};
    int scanned = 0;
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      scanned++;
      for (final String line in f.readAsLinesSync()) {
        final int comment = line.indexOf('//');
        final String code = comment < 0 ? line : line.substring(0, comment);
        for (final String n in needles) {
          if (code.contains(n)) (found[f.path] ??= <String>[]).add(n);
        }
      }
    }
    expect(scanned, greaterThan(300), reason: 'CONTROL: lib/ is read');
    expect(found, isEmpty);
    // CONTROL: the same scan finds a needle the day it is written in code.
    expect('  OfficialBadge(OfficialMark.mokawlon),'.contains(needles.first), isTrue);
  });

  test('the scan reads code and whole words: a comment, `verified_user`, `verified_outlined` and `verified_rounded` do not count, `Icons.verified,` and `Icons.verified)` do', () {
    final Directory dir = Directory.systemTemp.createTempSync('seal_guard');
    addTearDown(() => dir.deleteSync(recursive: true));
    final File f = File('${dir.path}/probe.dart')
      ..writeAsStringSync(<String>[
        '// Icons.verified in a comment',
        'final a = Icons.verified_user; final b = Icons.verified_outlined; final c = Icons.verified_rounded;',
        'final d = Icon(Icons.verified, size: 4); final e = Icons.verified; // Icons.verified',
        'final g = checked ? Icons.verified : Icons.info;',
      ].join('\n'));
    expect(_uses(f), 3);
  });
}
