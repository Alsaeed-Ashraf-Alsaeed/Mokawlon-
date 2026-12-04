// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERY NUMBER BOX READS ARABIC DIGITS (the owner, 4 December 2026, first-hand to the testnums lane: «3-add arabic numbers everywhere»).
// INPUT only: every box where a number is typed takes Arabic-Indic (U+0660-0669) and Persian (U+06F0-06F9) digits and turns them into 0-9; a box that
// takes a fraction also reads «٫» (U+066B) as «.». What the app draws is unchanged.
//
// WHY A GUARD: `FilteringTextInputFormatter.digitsOnly` is `RegExp(r'[0-9]')`, ASCII only. An Arabic-numeral keyboard (the default on a great many phones
// here) typed into a `digitsOnly` box has every keystroke deleted; a box with no formatter keeps the Arabic glyphs and the server gets «٥٠١٢٣٤٥٦٧».
// This file reads every `lib/**/*.dart`, finds each text-input call (`number_box_scan.dart` says how) and fails a number box that names no converter, or
// puts it AFTER an ASCII-only filter.
//
// A NEW BOX: put `const LatinDigitsFormatter()` FIRST in its `inputFormatters` (`LatinDigitsFormatter(decimal: true)` for a fraction).
// ignore_for_file: constant_identifier_names (the set and the map are named CONVERTERS and PENDING in every message and note about this guard)
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart' show LatinDigitsFormatter;
import 'package:real_state/ui/widgets/marketplace/form_number_formatter.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart' show MilestoneAmountFormatter;
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart' show GroupedDigitsFormatter;

import 'digit_support.dart';
import 'number_box_scan.dart';

/// The classes a number box may name as its converter: each one turns Arabic-Indic and Persian digits into 0-9 (the behaviour test below runs every one of
/// them, so a name here cannot be a class that does not convert). The offers-polish lane (offrw) adds its own formatter classes to this set, and to
/// [_converterTable], when they land. A class that only LIMITS or only FILTERS (`CodePointLimit`, `digitsOnly`) does not belong here.
const Set<String> CONVERTERS = <String>{
  'LatinDigitsFormatter',
  'FormNumberFormatter',
  'GroupedDigitsFormatter',
  // Already on origin and already converting (`toLatinDigits` first): the milestone amount box.
  'MilestoneAmountFormatter',
};

/// The files with a REAL gap today that belong to another lane, each with the lane that owns the fix. The guard does not fail for a box in these files;
/// it FAILS when an entry has no gap left, so the lane that fixes its box deletes its own line here in the same push.
///
/// Measured against origin 1b655e64b on 4 December 2026 (the inventory is `.git/mokawlon-2a/testnums-digits/INVENTORY.md`).
const Map<String, String> PENDING = <String, String>{
  // goods lane («AR-BUDGET»): the two budget boxes, `digitsOnly` with nothing before it.
  'ui/pages/request_form_page.dart': 'goods lane (AR-BUDGET): the budget from / to boxes',
  // offers polish lane (offrw): the schedule length box has a number keyboard and no formatter at all.
  'ui/widgets/quotes/schedule_sheets.dart': 'offers polish lane (offrw): the schedule length (days) box',
  // test lane (pathwalk): area and price are `digitsOnly` with nothing before it; the ad licence and FAL licence boxes are plain text boxes that carry digits.
  'ui/pages/property_form_page.dart': 'test lane (pathwalk): area, price, ad licence, FAL licence and extra licence boxes',
  // test lane (pathwalk): the moderators' from / to range boxes have a number keyboard and no formatter (the value is read through `toLatinDigits`, the box keeps the glyphs).
  'ui/widgets/moderation/property_queue_filters.dart': 'test lane (pathwalk): the from / to range boxes',
};

/// One entry per name in [CONVERTERS]: how to build it, and the digits it should give back for [allArabicIndic] / [allPersian] cut to [take] digits (a
/// class with a cap is built with room, or cut to its cap). `expected` is what the class keeps, digits only: `GroupedDigitsFormatter` drops a leading zero.
class _Converter {
  _Converter(this.build, this.expected, {this.take = 10});
  final TextInputFormatter Function() build;
  final String expected;
  final int take;
}

final Map<String, _Converter> _converterTable = <String, _Converter>{
  'LatinDigitsFormatter': _Converter(() => const LatinDigitsFormatter(), '0123456789'),
  'FormNumberFormatter': _Converter(() => FormNumberFormatter(places: 0, maxLength: 15), '0123456789'),
  'GroupedDigitsFormatter': _Converter(() => GroupedDigitsFormatter(15), '123456789'),
  'MilestoneAmountFormatter': _Converter(() => const MilestoneAmountFormatter(), '012345678', take: 9),
};

TextEditingValue _typed(TextInputFormatter f, String text) =>
    f.formatEditUpdate(TextEditingValue.empty, TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));

/// Every lib file's text by path under `lib/`.
Map<String, String> _lib() {
  final Map<String, String> out = <String, String>{};
  for (final FileSystemEntity e in Directory('lib').listSync(recursive: true)) {
    if (e is File && e.path.endsWith('.dart')) out[e.path.substring('lib/'.length)] = e.readAsStringSync();
  }
  return out;
}

/// Every input call in lib, and the lib it came from.
({List<InputCall> calls, Map<String, String> lib}) _scan() {
  final Map<String, String> lib = _lib();
  final List<InputCall> calls = <InputCall>[];
  final RegExp mentions = RegExp('\\b(?:${kInputCalls.join('|')})\\s*\\(');
  for (final MapEntry<String, String> f in lib.entries) {
    if (!mentions.hasMatch(f.value)) continue;
    calls.addAll(inputCallsIn(f.key, f.value, lib: lib));
  }
  return (calls: calls, lib: lib);
}

void main() {
  group('the scanner reads the forms that exist', () {
    List<InputCall> scan(String src) => inputCallsIn('x.dart', src);

    test('a parenthesis inside a string or a comment does not move the match, and a commented-out box is not a box', () {
      final List<InputCall> calls = scan('''
        // TextField(keyboardType: TextInputType.number)
        /* TextField(keyboardType: TextInputType.number) */
        final a = TextField(
          decoration: InputDecoration(hintText: 'اكتب (الرقم) هنا ) ', helperText: "a // b"),
          keyboardType: TextInputType.number,
          inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly],
        );
        final b = TextField(decoration: InputDecoration(hintText: 'x'));
      ''');
      expect(calls, hasLength(2));
      expect(calls[0].isNumberBox, isTrue);
      expect(calls[0].gap(CONVERTERS), isNull);
      expect(calls[1].isNumberBox, isFalse);
    });

    test('`inputFormatters: digitsOnly ? [...] : null` and a nested ternary are read whole', () {
      final InputCall ok = scan('''
        TextField(
          keyboardType: keyboardType ?? (digitsOnly ? TextInputType.phone : TextInputType.text),
          inputFormatters: digitsOnly
              ? <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly]
              : ltr ? <TextInputFormatter>[const LatinDigitsFormatter()] : null,
        )
      ''').single;
      expect(ok.isNumberBox, isTrue);
      expect(ok.gap(CONVERTERS), isNull);
      final InputCall bad = scan('''
        TextField(
          keyboardType: keyboardType ?? (digitsOnly ? TextInputType.phone : TextInputType.text),
          inputFormatters: digitsOnly ? <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly] : null,
        )
      ''').single;
      expect(bad.gap(CONVERTERS), contains('names no converter'));
    });

    test('a formatter list built in a variable or a getter is followed, and so is a keyboard held in a variable', () {
      final List<InputCall> calls = scan('''
        final List<TextInputFormatter> _priceFormatters = <TextInputFormatter>[
          const LatinDigitsFormatter(decimal: true),
          FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
        ];
        List<TextInputFormatter> get _amountFormatters => <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly];
        Widget a() => CustomField(keyType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _priceFormatters);
        Widget b() => TextField(keyboardType: TextInputType.number, inputFormatters: _amountFormatters);
        Widget c() { final TextInputType keys = TextInputType.numberWithOptions(decimal: !whole); return TextField(keyboardType: keys); }
      ''');
      expect(calls.map((InputCall c) => c.isNumberBox), <bool>[true, true, true]);
      expect(calls.map((InputCall c) => c.gap(CONVERTERS) == null), <bool>[true, false, false]);
    });

    test('a converter AFTER digitsOnly, or after a 0-9 allow, is a gap: those filters delete the Arabic digit first', () {
      for (final String filter in <String>['FilteringTextInputFormatter.digitsOnly', "FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))"]) {
        final InputCall c = scan('TextField(keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[$filter, const LatinDigitsFormatter()])').single;
        expect(c.gap(CONVERTERS), contains('AFTER an ASCII-only filter'), reason: filter);
        final InputCall right = scan('TextField(keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), $filter])').single;
        expect(right.gap(CONVERTERS), isNull, reason: filter);
      }
    });

    test('a wrapper call is a box and a wrapper\'s own declaration is not; a hint that shows a number makes a plain text box a number box', () {
      final List<InputCall> calls = scan('''
        class AuthField extends StatelessWidget {
          const AuthField({Key? key, this.keyboardType, this.inputFormatters}) : super(key: key);
          Widget build(BuildContext context) => TextField(keyboardType: keyboardType, inputFormatters: inputFormatters);
        }
        Widget a() => AuthField(keyboardType: TextInputType.number, maxLength: 20);
        Widget b() => CustomField(hint: 'مثال: 1100012345', controller: c);
        Widget c() => CustomField(hint: 'مثال: 180 م', controller: c);
      ''');
      expect(calls.map((InputCall c) => c.constructor), <String>['TextField', 'AuthField', 'CustomField', 'CustomField']);
      expect(calls.map((InputCall c) => c.isNumberBox), <bool>[false, true, true, false], reason: 'the wrapper\'s inner box is judged at its callers');
    });

    test('a string with `\${...}` in it and a raw string do not end a call early', () {
      final InputCall c = scan(r'''
        TextField(
          decoration: InputDecoration(hintText: 'مثال ${f(')')} ثم', labelText: r'a)b'),
          keyboardType: TextInputType.number,
        )
      ''').single;
      expect(c.isNumberBox, isTrue);
      expect(c.keyboard, contains('TextInputType.number'));
    });
  });

  group('what lib does today', () {
    test('the scan is not empty: it finds the boxes this lane knows are there (a scanner that finds nothing is green for the wrong reason)', () {
      final List<InputCall> boxes = _scan().calls.where((InputCall c) => c.isNumberBox).toList();
      expect(boxes.length, greaterThanOrEqualTo(25));
      final Set<String> files = boxes.map((InputCall c) => c.file).toSet();
      for (final String must in <String>[
        'ui/pages/welcome_screen.dart',
        'ui/pages/verification_page.dart',
        'ui/pages/delete_account_code_page.dart',
        'ui/pages/constructor_login_page.dart',
        'ui/pages/complaints_page.dart',
        'ui/pages/project_plan_editor_page.dart',
        'ui/widgets/nafath/nafath_verify_sheet.dart',
        'ui/widgets/moderator_elevation.dart',
        'ui/widgets/profile/profile_sheets.dart',
        'ui/widgets/project_plan/add_work_dialog.dart',
        'ui/widgets/auth/auth_widgets.dart',
        'ui/widgets/rega/fal_check_card.dart',
        ...PENDING.keys,
      ]) {
        expect(files, contains(must), reason: '$must has a number box the scan did not see');
      }
    });

    test('every number box names a converter before any ASCII-only filter, except in a PENDING file', () {
      final List<String> gaps = <String>[
        for (final InputCall c in _scan().calls)
          if (c.isNumberBox && !PENDING.containsKey(c.file)) c.gap(CONVERTERS) ?? '',
      ]..removeWhere((String g) => g.isEmpty);
      expect(gaps, isEmpty, reason: '\n${gaps.join('\n')}\n');
    });

    test('PENDING lists only files that still have a gap, and files that exist', () {
      final ({List<InputCall> calls, Map<String, String> lib}) scan = _scan();
      final List<String> stale = <String>[];
      for (final MapEntry<String, String> e in PENDING.entries) {
        if (!scan.lib.containsKey(e.key)) {
          stale.add('${e.key}: not a file under lib/ any more. Delete its PENDING line in test/digits/every_number_box_reads_arabic_digits_test.dart.');
          continue;
        }
        final int gaps = scan.calls
            .where((InputCall c) => c.file == e.key && c.isNumberBox && c.gap(CONVERTERS) != null)
            .length;
        if (gaps == 0) {
          stale.add('${e.key}: no number box here lacks a converter now. ${e.value} - delete its PENDING line in '
              'test/digits/every_number_box_reads_arabic_digits_test.dart (it stays in the guard from then on).');
        }
      }
      expect(stale, isEmpty, reason: '\n${stale.join('\n')}\n');
    });
  });

  group('every name in CONVERTERS is a class that converts', () {
    test('the table and the set name the same classes, and each is a TextInputFormatter declared in lib', () {
      expect(_converterTable.keys.toSet(), CONVERTERS, reason: 'a name added to CONVERTERS needs its row in _converterTable (and the other way round)');
      final Map<String, String> lib = _lib();
      for (final String name in CONVERTERS) {
        final RegExp decl = RegExp('class\\s+$name\\s+extends\\s+TextInputFormatter\\b');
        expect(lib.values.any(decl.hasMatch), isTrue, reason: '$name is not a `class $name extends TextInputFormatter` anywhere in lib/');
      }
    });

    for (final String name in CONVERTERS) {
      test('$name turns Arabic-Indic and Persian digits into ASCII', () {
        final _Converter c = _converterTable[name]!;
        for (final (String script, String digits) in <(String, String)>[('Arabic-Indic', allArabicIndic), ('Persian', allPersian)]) {
          final String typed = digits.substring(0, c.take);
          final TextEditingValue got = _typed(c.build(), typed);
          expect(got.text.runes.every((int r) => r < 0x80), isTrue, reason: '$name left a non-ASCII character from $script digits: "${got.text}"');
          expect(got.text.replaceAll(RegExp('[^0-9]'), ''), c.expected, reason: '$name, $script digits: "${got.text}"');
        }
      });
    }

    test('a converter that does not convert is caught: a class that only limits leaves the digits Arabic', () {
      final TextEditingValue got = _typed(LengthLimitingTextInputFormatter(20), allArabicIndic);
      expect(got.text.replaceAll(RegExp('[^0-9]'), ''), isNot('0123456789'), reason: 'the plant is a class that does not convert');
      expect(got.text, allArabicIndic);
    });

    test('the Arabic digits survive the filter the boxes put behind a converter, and are deleted without one', () {
      final TextInputFormatter ascii = FilteringTextInputFormatter.digitsOnly;
      expect(_typed(ascii, arabicIndic('501234567')).text, '', reason: 'digitsOnly alone deletes an Arabic digit: the bug this guard exists for');
      TextEditingValue v = _typed(const LatinDigitsFormatter(), arabicIndic('501234567'));
      v = ascii.formatEditUpdate(TextEditingValue.empty, v);
      expect(v.text, '501234567');
    });
  });
}
