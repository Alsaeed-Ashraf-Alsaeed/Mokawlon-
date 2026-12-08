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
// A NEW HELPER that hands its keyboard or formatters PARAMETERS to a text input (`_box(c, kb: ..., f: ...)` -> `TextField(keyboardType: kb, inputFormatters: f)`):
// list it in `kForwardingCalls` (`test/digits/number_box_scan.dart`), and its calls are judged like a `TextField(`; unlisted, the guard names it and fails.
// ignore_for_file: constant_identifier_names (the set and the map are named CONVERTERS and PENDING in every message and note about this guard)
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/latin_digits_formatter.dart';
import 'package:real_state/ui/widgets/marketplace/form_number_formatter.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart' show MilestoneAmountFormatter;
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart' show GroupedDigitsFormatter;
import 'package:real_state/ui/widgets/quotes/riyal_amount_box.dart' show RiyalAmountFormatter;

import 'digit_support.dart';
import 'number_box_scan.dart';

/// The classes a number box may name as its converter: each one turns Arabic-Indic and Persian digits into 0-9 (the behaviour test below runs every one of
/// them, so a name here cannot be a class that does not convert). The offers-polish lane (offrw) adds its own formatter classes to this set, and to
/// [_converterTable], when they land. A class that only LIMITS or only FILTERS (`CodePointLimit`, `digitsOnly`) does not belong here.
const Set<String> CONVERTERS = <String>{
  'LatinDigitsFormatter',
  'FormNumberFormatter',
  'GroupedDigitsFormatter',
  // The milestone amount box: since offrw MONEY B2 (5 Dec 2026) it folds both digit sets and «٫» one for one (`asciiNumber`), keeps every mark as typed and never refuses a key.
  // The schedule sheet's days box names it too (offrw MONEY B3, 6 Dec 2026): a whole-number box has no regroup to do, and this is exactly the fold it needs.
  'MilestoneAmountFormatter',
  // offrw MONEY B1a (4 Dec 2026): the offer sheet's four whole-riyal boxes. It folds both digit sets and «٫» one for one, keeps a text it cannot read as typed, and never refuses a key.
  'RiyalAmountFormatter',
};

/// The converters that also read «٫» (U+066B, the Arabic decimal mark) as the point, each with what its call must say to (null: any call of the class does). A
/// box that takes a fraction must name one: `LatinDigitsFormatter` only with `decimal: true`, because a bare `LatinDigitsFormatter()` leaves «٫» in the box. The
/// behaviour test below runs each of them on «٤٫٥», so a name here cannot be a class that does not read it.
const Map<String, String?> FRACTION_CONVERTERS = <String, String?>{
  'LatinDigitsFormatter': r'decimal\s*:\s*true',
  'FormNumberFormatter': null,
  'MilestoneAmountFormatter': null,
  // A whole-riyal box has a number keyboard, not a decimal one, so no call of it is held to this rule; it reads «٫» as the point all the same (to name «٤٥٠٠٫٥» instead of turning it into 45,005), and the behaviour test runs it on «٤٫٥».
  'RiyalAmountFormatter': null,
};

/// The files with a REAL gap today that belong to another lane, each with the lane that owns the fix. The guard does not fail for a box in these files;
/// it FAILS when an entry has no gap left, so the lane that fixes its box deletes its own line here in the same push.
///
/// Measured against origin 1b655e64b on 4 December 2026 (the inventory is `.git/mokawlon-2a/testnums-digits/INVENTORY.md`).
const Map<String, String> PENDING = <String, String>{};

/// One entry per name in [CONVERTERS]: how to build it, and the digits it should give back for [allArabicIndic] / [allPersian] cut to [take] digits (a
/// class with a cap is built with room, or cut to its cap). `expected` is what the class keeps, digits only: `GroupedDigitsFormatter` drops a leading zero.
class _Converter {
  _Converter(this.build, this.expected, {this.take = 10, this.buildFraction});
  final TextInputFormatter Function() build;

  /// How a box that takes a fraction builds it, for a class in [FRACTION_CONVERTERS] (null when it builds the same).
  final TextInputFormatter Function()? buildFraction;
  final String expected;
  final int take;
}

final Map<String, _Converter> _converterTable = <String, _Converter>{
  'LatinDigitsFormatter': _Converter(() => const LatinDigitsFormatter(), '0123456789', buildFraction: () => const LatinDigitsFormatter(decimal: true)),
  // Built the way every box in lib builds it (goods E15, 6 Dec 2026): places 3, `keepsMarks: true`. No box builds the default mode (keepsMarks false), and the group
  // «every FormNumberFormatter a box builds keeps what it cannot read» below holds every construction in lib to that.
  'FormNumberFormatter': _Converter(() => FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true), '0123456789'),
  'GroupedDigitsFormatter': _Converter(() => GroupedDigitsFormatter(15), '123456789'),
  // offrw MONEY B2 (5 Dec 2026): the 9-digit cap is gone (a box never refuses a key); ten digits starting with 0 are kept as typed, the digits come back whole.
  'MilestoneAmountFormatter': _Converter(() => const MilestoneAmountFormatter(), '0123456789', take: 10),
  // Ten digits starting with 0 are kept as typed (a digit string that starts with 0 is never grouped): the digits come back whole.
  'RiyalAmountFormatter': _Converter(() => const RiyalAmountFormatter(), '0123456789'),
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
  final RegExp mentions = RegExp('\\b(?:${inputCallNames().join('|')})\\s*\\(');
  for (final MapEntry<String, String> f in lib.entries) {
    if (!mentions.hasMatch(f.value)) continue;
    calls.addAll(inputCallsIn(f.key, f.value, lib: lib));
  }
  return (calls: calls, lib: lib);
}

/// The file under `lib/` that declares [FormNumberFormatter].
const String _formatterFile = 'ui/widgets/marketplace/form_number_formatter.dart';

/// The static members of [FormNumberFormatter] a line may name: they build no formatter.
const Set<String> _formatterStatics = <String>{'normalise'};

/// Every FormNumberFormatter a box in lib builds, by file, written out (goods E15, 6 Dec 2026: 5; goods PT2a, 8 Dec: 6, the seller's amount box in the
/// deal dialog). A new box that builds one adds itself here, with
/// `keepsMarks: true`; a box taken out takes itself out.
const Map<String, int> _formatterBuildsToday = <String, int>{
  'ui/pages/listing_form_page.dart': 1,
  'ui/pages/property_form_page.dart': 2,
  'ui/widgets/properties/spec_field_input.dart': 1,
  'ui/widgets/properties/board_filters_sheet.dart': 1,
  'ui/widgets/chat/deal_strip.dart': 1,
};

/// One place that builds a [FormNumberFormatter], or could: `where` is `file:line`, and `gap` says what is wrong with it (null: it builds the box with
/// `keepsMarks: true`, the mode every box builds).
typedef _Build = ({String where, String? gap});

/// Every place in [src] (the file [file] under `lib/`) that builds a [FormNumberFormatter] or could, read as code: a comment or a string is not code. A
/// construction is a build, and so is anything the guard cannot read the mode of: a tear-off or a named constructor (`FormNumberFormatter.new`), a subclass, a
/// typedef. The constructor's own declaration (a parameter list that opens a parameter with `required`, `this.` or `super.`) is not a build; [declarations] counts it. A type
/// (`final FormNumberFormatter f`), an import's `show` and a static member ([_formatterStatics]) build nothing.
({List<_Build> builds, int declarations}) _formatterBuilds(String file, String src) {
  final Lexed l = lex(src);
  final List<_Build> builds = <_Build>[];
  int declarations = 0;
  for (final RegExpMatch m in RegExp(r'(?<![\w$])FormNumberFormatter(?![\w$])').allMatches(l.text)) {
    if (l.inString[m.start]) continue;
    final String where = '$file:${l.lineAt(m.start)}';
    final String before = l.text.substring(m.start < 200 ? 0 : m.start - 200, m.start);
    if (RegExp(r'\b(?:extends|implements|with)\s+(?:[\w$.<>?]+\s*,\s*)*$').hasMatch(before)) {
      builds.add((where: where, gap: '$where: a class built on FormNumberFormatter; the guard cannot read what mode it builds. Build FormNumberFormatter(..., keepsMarks: true) instead.'));
      continue;
    }
    if (RegExp(r'\btypedef\s+[\w$]+\s*=\s*$').hasMatch(before)) {
      builds.add((where: where, gap: '$where: a typedef names FormNumberFormatter; its constructions are not read. Build FormNumberFormatter(..., keepsMarks: true) by its own name.'));
      continue;
    }
    int i = m.end;
    while (i < l.text.length && l.text[i].trim().isEmpty) {
      i++;
    }
    if (i < l.text.length && l.text[i] == '.') {
      final String member = RegExp(r'\s*([\w$]+)').matchAsPrefix(l.text, i + 1)?.group(1) ?? '';
      if (_formatterStatics.contains(member)) continue;
      builds.add((
        where: where,
        gap: '$where: FormNumberFormatter.$member is a tear-off or a named constructor; the guard cannot read what mode it builds. Build FormNumberFormatter(..., keepsMarks: true).'
      ));
      continue;
    }
    if (i >= l.text.length || l.text[i] != '(') continue;
    final int close = closeOf(l, i);
    final List<String> parts = close < 0 ? <String>[] : topLevelParts(l, i, close);
    // A parameter list: `required`, `this.` or `super.` opens a parameter, at the start of the list, after a comma, or inside its `{` or `[` (strings are blanked first).
    final String code = close < 0 ? '' : String.fromCharCodes(<int>[for (int k = i + 1; k < close; k++) l.inString[k] ? 0x20 : l.text.codeUnitAt(k)]);
    if (RegExp(r'(?:^|[,{\[])\s*(?:required\b|(?:this|super)\s*\.)').hasMatch(code)) {
      declarations++;
      continue;
    }
    final bool keeps = parts.any((String p) => RegExp(r'^\s*keepsMarks\s*:\s*true\s*$').hasMatch(p));
    final String call = close < 0 ? l.text.substring(m.start) : l.text.substring(m.start, close + 1);
    builds.add((
      where: where,
      gap: keeps ? null : '$where: ${call.replaceAll(RegExp(r'\s+'), ' ')} builds the box without `keepsMarks: true`, the mode every number box builds (goods E15). Add `keepsMarks: true`.',
    ));
  }
  return (builds: builds, declarations: declarations);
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
      expect(calls[0].gap(CONVERTERS, fraction: FRACTION_CONVERTERS), isNull);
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
      expect(ok.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), isNull);
      final InputCall bad = scan('''
        TextField(
          keyboardType: keyboardType ?? (digitsOnly ? TextInputType.phone : TextInputType.text),
          inputFormatters: digitsOnly ? <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly] : null,
        )
      ''').single;
      expect(bad.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'));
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
      expect(calls.map((InputCall c) => c.gap(CONVERTERS, fraction: FRACTION_CONVERTERS) == null), <bool>[true, false, false]);
    });

    test('a converter AFTER digitsOnly, or after a 0-9 allow, is a gap: those filters delete the Arabic digit first', () {
      for (final String filter in <String>['FilteringTextInputFormatter.digitsOnly', "FilteringTextInputFormatter.allow(RegExp(r'[0-9]'))"]) {
        final InputCall c = scan('TextField(keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[$filter, const LatinDigitsFormatter()])').single;
        expect(c.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('AFTER an ASCII-only filter'), reason: filter);
        final InputCall right = scan('TextField(keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), $filter])').single;
        expect(right.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), isNull, reason: filter);
      }
    });

    String? gapOf(String formatters, {String keyboard = 'TextInputType.number'}) =>
        scan('TextField(keyboardType: $keyboard, inputFormatters: $formatters)').single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS);

    test('every branch of a ternary and every list has its OWN converter first: one in another branch does not cover it (review plant R4)', () {
      const String latin = 'const LatinDigitsFormatter()';
      const String ascii = 'FilteringTextInputFormatter.digitsOnly';
      // The plant: the `ltr` branch reaches the converter, the digit branch is `digitsOnly` alone, and the converter is named first in the text.
      expect(gapOf('ltr ? <TextInputFormatter>[$latin] : digitsOnly ? <TextInputFormatter>[$ascii] : null'), contains('no unconditional converter before it'));
      expect(gapOf('digitsOnly ? <TextInputFormatter>[$ascii] : ltr ? <TextInputFormatter>[$latin] : null'), contains('no unconditional converter before it'));
      expect(gapOf('digitsOnly ? <TextInputFormatter>[$latin, $ascii] : ltr ? <TextInputFormatter>[$latin] : null'), isNull);
      expect(gapOf('a ? <TextInputFormatter>[$latin, $ascii] : <TextInputFormatter>[$ascii, $latin]'), contains('AFTER an ASCII-only filter'));
      // A collection `if` is a branch too.
      expect(gapOf('<TextInputFormatter>[if (x) $latin, $ascii]'), contains('no unconditional converter before it'));
      expect(gapOf('<TextInputFormatter>[if (x) const LatinDigitsFormatter(decimal: true) else $latin, $ascii]'), isNull);
      expect(gapOf('<TextInputFormatter>[if (x) $latin else $ascii]'), contains('no unconditional converter before it'));
      expect(gapOf('<TextInputFormatter>[if (x) $ascii, $latin]'), contains('AFTER an ASCII-only filter'));
    });

    test('every ASCII-only filter counts, not only `digitsOnly` and a `[0-9]` allow: `\\d`, a `deny` of the non-digits, the unnamed constructor (review plant R5)', () {
      const String latin = 'const LatinDigitsFormatter()';
      for (final (String filter, bool fraction) in <(String, bool)>[
        ("FilteringTextInputFormatter.allow(RegExp(r'\\d'))", false),
        ("FilteringTextInputFormatter.allow(RegExp(r'[0-9]'))", false),
        ("FilteringTextInputFormatter.allow(RegExp('\\\\d+'))", false),
        ('FilteringTextInputFormatter.allow(RegExp(r"^\\d*\\.?\\d*\$"))', true),
        ("FilteringTextInputFormatter.deny(RegExp(r'[^0-9]'))", false),
        ("FilteringTextInputFormatter.deny(RegExp(r'\\D'))", false),
        ("FilteringTextInputFormatter.deny(RegExp(r'[^\\d.]'))", true),
        ("FilteringTextInputFormatter(RegExp(r'\\d'), allow: true)", false),
        ("FilteringTextInputFormatter(RegExp(r'[^0-9]'), allow: false)", false),
      ]) {
        final String right = fraction ? 'const LatinDigitsFormatter(decimal: true)' : latin;
        expect(scan('TextField(inputFormatters: <TextInputFormatter>[$filter])').single.isNumberBox, isTrue, reason: '$filter is an ASCII-only filter: a box with it is a number box');
        expect(gapOf('<TextInputFormatter>[$filter]', keyboard: 'TextInputType.text'), contains('names no converter'), reason: filter);
        expect(gapOf('<TextInputFormatter>[$filter, $right]'), contains('AFTER an ASCII-only filter'), reason: filter);
        expect(gapOf('<TextInputFormatter>[$right, $filter]'), isNull, reason: filter);
      }
      // What is not an ASCII-only filter: it keeps whatever it does not name, so an Arabic digit reaches the converter behind it.
      for (final String filter in <String>[
        "FilteringTextInputFormatter.deny(RegExp(r'\\s'))",
        "FilteringTextInputFormatter.deny(RegExp(r'[,٬ ]'))",
        "FilteringTextInputFormatter.allow(RegExp(r'[a-zA-Z]'))",
      ]) {
        expect(scan('TextField(inputFormatters: <TextInputFormatter>[$filter])').single.isNumberBox, isFalse, reason: filter);
      }
    });

    test('a box that takes a fraction needs a converter that reads «٫»: `LatinDigitsFormatter(decimal: true)`, never a bare one (review plant R7)', () {
      const String bare = 'const LatinDigitsFormatter()';
      const String point = 'const LatinDigitsFormatter(decimal: true)';
      const String keep = "FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))";
      const String frac = 'const TextInputType.numberWithOptions(decimal: true)';
      expect(gapOf('<TextInputFormatter>[$bare, $keep]', keyboard: frac), contains('takes a fraction'));
      expect(gapOf('<TextInputFormatter>[$bare, $keep]'), contains('takes a fraction'), reason: 'a filter that lets «.» through makes it a fraction box on its own');
      expect(gapOf('<TextInputFormatter>[$bare]', keyboard: 'TextInputType.numberWithOptions(decimal: places > 0)'), contains('takes a fraction'));
      expect(gapOf('<TextInputFormatter>[$bare]', keyboard: 'TextInputType.numberWithOptions(decimal: !whole)'), contains('takes a fraction'));
      expect(gapOf('<TextInputFormatter>[$point, $keep]', keyboard: frac), isNull);
      expect(gapOf('<TextInputFormatter>[FormNumberFormatter(places: 2)]', keyboard: frac), isNull, reason: 'FormNumberFormatter reads «٫» itself');
      expect(gapOf('<TextInputFormatter>[const MilestoneAmountFormatter()]', keyboard: frac), isNull);
      expect(gapOf('<TextInputFormatter>[$bare]', keyboard: 'TextInputType.numberWithOptions(decimal: false)'), isNull, reason: 'whole numbers only');
      expect(gapOf('<TextInputFormatter>[$bare, FilteringTextInputFormatter.digitsOnly]'), isNull);
      expect(gapOf('<TextInputFormatter>[GroupedDigitsFormatter(12)]', keyboard: frac), contains('takes a fraction'), reason: 'it groups whole numbers: no point');
    });

    test('a widget that wraps a text input without being in kInputCalls hides its callers: it must be listed (review plant R3)', () {
      InputCall inner(String src) => scan(src).singleWhere((InputCall c) => c.constructor == 'TextField');
      final InputCall hole = inner('''
        class ReviewPlantBox extends StatelessWidget {
          const ReviewPlantBox({super.key, required this.controller, this.keyboardType, this.inputFormatters});
          final TextEditingController controller;
          final TextInputType? keyboardType;
          final List<TextInputFormatter>? inputFormatters;
          @override
          Widget build(BuildContext context) => TextField(controller: controller, keyboardType: keyboardType, inputFormatters: inputFormatters);
        }
      ''');
      expect(hole.isNumberBox, isFalse, reason: 'the inner box alone shows no number keyboard: that is the hole');
      expect(hole.wrapperGap(CONVERTERS), allOf(contains('`ReviewPlantBox`'), contains('`inputFormatters`'), contains('`keyboardType`'), contains('not in kInputCalls')));
      // A State reads its widget's fields as `widget.x`.
      final InputCall viaState = inner('''
        class PlantField extends StatefulWidget {
          const PlantField({super.key, this.formatters});
          final List<TextInputFormatter>? formatters;
          @override
          State<PlantField> createState() => _PlantFieldState();
        }
        class _PlantFieldState extends State<PlantField> {
          @override
          Widget build(BuildContext context) => TextField(inputFormatters: widget.formatters ?? const <TextInputFormatter>[]);
        }
      ''');
      expect(viaState.wrapperGap(CONVERTERS), allOf(contains('`PlantField`'), contains('`formatters`')));
      // Not a hole: the class is listed, or it puts a converter first itself, or its box takes nothing from its constructor.
      expect(inner('''
        class AuthField extends StatelessWidget {
          const AuthField({super.key, this.keyboardType});
          final TextInputType? keyboardType;
          Widget build(BuildContext context) => TextField(keyboardType: keyboardType);
        }
      ''').wrapperGap(CONVERTERS), isNull, reason: 'AuthField is in kInputCalls: its callers are judged');
      expect(inner('''
        class OwnConverter extends StatelessWidget {
          const OwnConverter({super.key, this.keyboardType});
          final TextInputType? keyboardType;
          Widget build(BuildContext context) => TextField(keyboardType: keyboardType, inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly]);
        }
      ''').wrapperGap(CONVERTERS), isNull);
      expect(inner('''
        class Page extends StatelessWidget {
          const Page({super.key, this.title});
          final String title;
          Widget build(BuildContext context) => TextField(keyboardType: TextInputType.number, decoration: InputDecoration(hintText: title));
        }
      ''').wrapperGap(CONVERTERS), isNull, reason: 'a constructor field in the decoration is not the keyboard or the formatters');
      expect(inner('''
        class Limited extends StatelessWidget {
          const Limited({super.key, this.maxChars, this.fraction});
          final int? maxChars;
          final bool? fraction;
          Widget build(BuildContext context) => TextField(
              keyboardType: TextInputType.numberWithOptions(decimal: fraction ?? false),
              inputFormatters: <TextInputFormatter>[LengthLimitingTextInputFormatter(maxChars)]);
        }
      ''').wrapperGap(CONVERTERS), isNull, reason: 'a field used as an ARGUMENT of a call (a length, a decimal flag) is not the keyboard or the formatters handed through');
      expect(inner('''
        class Spread extends StatelessWidget {
          const Spread({super.key, this.extra});
          final List<TextInputFormatter>? extra;
          Widget build(BuildContext context) => TextField(inputFormatters: <TextInputFormatter>[...?extra]);
        }
      ''').wrapperGap(CONVERTERS), contains('`extra`'), reason: 'a spread of the field is the field');
      expect(inner('''
        class Plain extends StatelessWidget {
          Widget build(BuildContext context) { final TextInputType keys = TextInputType.number; return TextField(keyboardType: keys); }
        }
      ''').wrapperGap(CONVERTERS), isNull, reason: 'a local variable is read through its declaration, not a constructor field');
    });

    test('a function or method that forwards its keyboard or formatters PARAMETERS hides its callers: it must be listed (review plant R8)', () {
      InputCall inner(String src, {List<String> listed = const <String>[]}) =>
          inputCallsIn('x.dart', src, forwarders: listed).singleWhere((InputCall c) => c.constructor == 'TextField');
      // The reviewer's plant: a METHOD, named parameters, called with a number keyboard and `digitsOnly` alone.
      const String method = '''
        class _PlantState {
          Widget _reviewBox(TextEditingController c, {TextInputType? kb, List<TextInputFormatter>? f}) => TextField(controller: c, keyboardType: kb, inputFormatters: f);
          Widget reviewPlantH(TextEditingController c) => _reviewBox(c, kb: TextInputType.number, f: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly]);
        }
      ''';
      final InputCall hole = inner(method);
      expect(hole.isNumberBox, isFalse, reason: 'the inner box alone shows no number keyboard: that is the hole');
      expect(
          hole.forwarderGap(CONVERTERS),
          allOf(contains('`_reviewBox`'), contains('`kb`'), contains('`f`'), contains('not in kForwardingCalls'), contains("'x.dart::_reviewBox'"), contains('to a TextField')),
          reason: 'it names the function and says how to list it');
      expect(hole.wrapperGap(CONVERTERS), isNull, reason: 'it is not a class: that is the other rule');
      // A top-level function with POSITIONAL parameters, and a function whose body is a block.
      expect(
          inner('''
            Widget plantBox(TextEditingController c, TextInputType kb, List<TextInputFormatter> f) {
              return TextField(controller: c, keyboardType: kb, inputFormatters: f);
            }
            Widget plantCall(TextEditingController c) => plantBox(c, TextInputType.number, <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly]);
          ''').forwarderGap(CONVERTERS),
          allOf(contains('`plantBox`'), contains('`kb`'), contains('`f`')));
      // Only the keyboard, only the formatters, an `async` method, a local function inside a method (the innermost one that hands a parameter over is named).
      expect(inner('Widget a(TextInputType kb) => TextField(keyboardType: kb ?? TextInputType.text);').forwarderGap(CONVERTERS), contains('`kb`'));
      expect(inner('Widget a(List<TextInputFormatter>? f) => TextField(inputFormatters: <TextInputFormatter>[...?f]);').forwarderGap(CONVERTERS), contains('`f`'));
      expect(inner('Widget a(List<TextInputFormatter> f) => TextField(inputFormatters: <TextInputFormatter>[...f]);').forwarderGap(CONVERTERS), contains('`f`'), reason: 'a plain spread');
      expect(inner('Future<Widget> a(List<TextInputFormatter> f) async { return TextField(inputFormatters: f); }').forwarderGap(CONVERTERS), contains('`a`'));
      expect(
          inner('''
            Widget outer(BuildContext context, TextInputType kb) {
              Widget local(List<TextInputFormatter> f) => TextField(keyboardType: TextInputType.number, inputFormatters: f);
              return local(const <TextInputFormatter>[]);
            }
          ''').forwarderGap(CONVERTERS),
          allOf(contains('`local`'), contains('`f`'), isNot(contains('`kb`'))));
      // NOT a hole: the function is listed; it puts a converter first itself; the parameter only picks a branch, sits inside a call, or goes to the decoration;
      // a field and a local variable are not parameters.
      expect(inner(method, listed: <String>['x.dart::_reviewBox']).forwarderGap(CONVERTERS), isNull, reason: 'listed: its callers are judged');
      expect(
          inner('Widget a(TextInputType kb) => TextField(keyboardType: kb, inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly]);')
              .forwarderGap(CONVERTERS),
          isNull,
          reason: 'a converter of its own');
      expect(
          inner('''
            Widget a(bool digits) => TextField(
                keyboardType: digits ? TextInputType.number : TextInputType.text,
                inputFormatters: digits ? <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly] : null);
          ''').forwarderGap(CONVERTERS),
          isNull,
          reason: 'a flag that only picks the branch is not the keyboard or the formatters handed through');
      expect(
          inner('''
            Widget a(int maxChars, bool fraction, String title) => TextField(
                keyboardType: TextInputType.numberWithOptions(decimal: fraction),
                inputFormatters: <TextInputFormatter>[LengthLimitingTextInputFormatter(maxChars)],
                decoration: InputDecoration(hintText: title));
          ''').forwarderGap(CONVERTERS),
          isNull,
          reason: 'a parameter used as an ARGUMENT of a call (a length, a decimal flag) or in the decoration is not handed through');
      expect(inner('class A { final TextInputType kb = TextInputType.number; Widget a() => TextField(keyboardType: kb); }').forwarderGap(CONVERTERS), isNull);
      expect(inner('Widget a() { final TextInputType kb = TextInputType.number; return TextField(keyboardType: kb); }').forwarderGap(CONVERTERS), isNull);
      // The same flag on a CLASS: it picks the branch, it is not a field handed through.
      expect(
          inner('''
            class Flag extends StatelessWidget {
              const Flag({super.key, this.digits = false});
              final bool digits;
              Widget build(BuildContext context) => TextField(keyboardType: digits ? TextInputType.number : TextInputType.text);
            }
          ''').wrapperGap(CONVERTERS),
          isNull);
    });

    test('a listed function\'s CALLS are judged like an input call: the arguments for the parameters it forwards, by name, by position, or by default (review plant R8)', () {
      const String decl = '''
        Widget _box(TextEditingController c, {TextInputType? kb, List<TextInputFormatter>? f, String? hint}) => TextField(controller: c, keyboardType: kb, inputFormatters: f);
      ''';
      const List<String> listed = <String>['x.dart::_box'];
      List<InputCall> boxes(String body, {String declaration = decl}) =>
          inputCallsIn('x.dart', '$declaration\nWidget use(TextEditingController c) => $body;', forwarders: listed).where((InputCall c) => c.constructor == '_box').toList();
      String? gapOf(String body) => boxes(body).single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS);
      const String latin = 'const LatinDigitsFormatter()';
      const String ascii = 'FilteringTextInputFormatter.digitsOnly';
      // The declaration is not a call; the inner box is not judged as a number box (it names parameters); the call sites are.
      final List<InputCall> all = inputCallsIn('x.dart', '$decl\nWidget use(TextEditingController c) => _box(c, kb: TextInputType.number, f: <TextInputFormatter>[$ascii]);', forwarders: listed);
      expect(all.map((InputCall c) => c.constructor), <String>['TextField', '_box']);
      expect(all.first.isNumberBox, isFalse);
      expect(all.last.isNumberBox, isTrue);
      // The plant: a number keyboard and `digitsOnly` alone.
      expect(gapOf('_box(c, kb: TextInputType.number, f: <TextInputFormatter>[$ascii])'), contains('names no converter'));
      expect(gapOf('_box(c, kb: TextInputType.number, f: <TextInputFormatter>[$latin, $ascii])'), isNull);
      expect(gapOf('_box(c, kb: TextInputType.number, f: <TextInputFormatter>[$ascii, $latin])'), contains('AFTER an ASCII-only filter'));
      expect(gapOf('_box(c, f: <TextInputFormatter>[$ascii])'), contains('names no converter'), reason: 'an ASCII-only filter makes it a number box without a keyboard');
      expect(gapOf('_box(c, kb: TextInputType.number)'), contains('names no converter'), reason: 'a number keyboard and no formatters at all');
      // The rules are the input call's: every branch, every filter, the fraction.
      expect(gapOf('_box(c, kb: TextInputType.number, f: digits ? <TextInputFormatter>[$ascii] : <TextInputFormatter>[$latin])'), contains('no unconditional converter before it'));
      expect(gapOf("_box(c, f: <TextInputFormatter>[FilteringTextInputFormatter.allow(RegExp(r'\\d'))])"), contains('names no converter'));
      expect(gapOf('_box(c, kb: TextInputType.numberWithOptions(decimal: true), f: <TextInputFormatter>[$latin])'), contains('takes a fraction'));
      expect(gapOf('_box(c, kb: TextInputType.numberWithOptions(decimal: true), f: <TextInputFormatter>[const LatinDigitsFormatter(decimal: true)])'), isNull);
      // A call that is not a number box is not judged: a text box with a length limit.
      expect(boxes('_box(c, hint: "x", f: <TextInputFormatter>[LengthLimitingTextInputFormatter(40)])').single.isNumberBox, isFalse);
      // The formatters held in a variable are followed.
      expect(
          inputCallsIn('x.dart', '$decl\nfinal List<TextInputFormatter> _fmts = <TextInputFormatter>[$ascii];\nWidget use(TextEditingController c) => _box(c, kb: TextInputType.number, f: _fmts);',
                  forwarders: listed)
              .singleWhere((InputCall c) => c.constructor == '_box')
              .gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('names no converter'));
      // POSITIONAL parameters, and a DEFAULT the call leaves out.
      const String positional = 'Widget _box(TextEditingController c, TextInputType kb, [List<TextInputFormatter> f = const <TextInputFormatter>[]]) => TextField(keyboardType: kb, inputFormatters: f);';
      String? positionalGap(String body) => boxes(body, declaration: positional).single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS);
      expect(positionalGap('_box(c, TextInputType.number, <TextInputFormatter>[$ascii])'), contains('names no converter'));
      expect(positionalGap('_box(c, TextInputType.number, <TextInputFormatter>[$latin, $ascii])'), isNull);
      expect(positionalGap('_box(c, TextInputType.number)'), contains('names no converter'), reason: 'the default formatters are none');
      const String defaulted = 'Widget _box(TextEditingController c, {List<TextInputFormatter> f = const <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly]}) => TextField(inputFormatters: f);';
      expect(boxes('_box(c)', declaration: defaulted).single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'), reason: 'the default is read when the call leaves it out');
      expect(boxes('_box(c, f: <TextInputFormatter>[$latin, $ascii])', declaration: defaulted).single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), isNull);
      // A function that forwards to a LISTED function is a hole until it is listed too, and then ITS calls are judged.
      const String chain = '''
        $decl
        Widget _outer(TextEditingController c, List<TextInputFormatter> fmts) => _box(c, kb: TextInputType.number, f: fmts);
        Widget use(TextEditingController c) => _outer(c, <TextInputFormatter>[$ascii]);
      ''';
      final InputCall viaOuter = inputCallsIn('x.dart', chain, forwarders: listed).singleWhere((InputCall c) => c.constructor == '_box');
      expect(viaOuter.forwarderGap(CONVERTERS), allOf(contains('`_outer`'), contains('`fmts`')));
      final List<InputCall> both = inputCallsIn('x.dart', chain, forwarders: <String>[...listed, 'x.dart::_outer']);
      expect(both.where((InputCall c) => c.forwarderGap(CONVERTERS) != null), isEmpty);
      expect(both.singleWhere((InputCall c) => c.constructor == '_outer').gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'));
      // A private name is read in its own file only; a public one in every file.
      const String caller = 'Widget use(TextEditingController c) => _box(c, kb: TextInputType.number, f: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly]);';
      expect(inputCallsIn('b.dart', caller, lib: <String, String>{'a.dart': decl}, forwarders: <String>['a.dart::_box']), isEmpty);
      final List<InputCall> publicCalls = inputCallsIn('b.dart', caller.replaceAll('_box', 'box'),
          lib: <String, String>{'a.dart': decl.replaceAll('_box', 'box')}, forwarders: <String>['a.dart::box']);
      expect(publicCalls.map((InputCall c) => c.constructor), <String>['box']);
      expect(publicCalls.single.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'));
    });

    test('a name in a BRANCH of the keyboard or the formatters is read through its declaration, not only a value that is one bare name (review plant R9)', () {
      const String latin = 'const LatinDigitsFormatter()';
      const String ascii = 'FilteringTextInputFormatter.digitsOnly';
      String flagClass(String consts, {String box = 'TextField(keyboardType: digits ? _numKeys : TextInputType.text, inputFormatters: digits ? _digitsList : null)'}) => '''
        $consts
        class FlagBox extends StatelessWidget {
          const FlagBox({super.key, this.digits = false});
          final bool digits;
          Widget build(BuildContext context) => $box;
        }
        Widget use() => FlagBox(digits: true);
      ''';
      InputCall boxOf(String src) => scan(src).singleWhere((InputCall c) => c.constructor == 'TextField');
      // The plant: a flag that only PICKS the branch, the number keyboard and the filter held in named constants, called with `digits: true`.
      final InputCall plant = boxOf(flagClass('''
        const TextInputType _numKeys = TextInputType.number;
        final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$ascii];
      '''));
      expect(plant.isNumberBox, isTrue, reason: 'the keyboard is `_numKeys` in one branch: read through its declaration');
      expect(plant.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'));
      expect(plant.wrapperGap(CONVERTERS), isNull, reason: 'the flag only picks the branch: it is not a field handed through, the box itself is judged');
      // The converter is in the constant: first (green), after the filter (a gap), behind another constant (read through both).
      expect(
          boxOf(flagClass('const TextInputType _numKeys = TextInputType.number; final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$latin, $ascii];'))
              .gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          isNull);
      expect(
          boxOf(flagClass('const TextInputType _numKeys = TextInputType.number; final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$ascii, $latin];'))
              .gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('AFTER an ASCII-only filter'));
      expect(
          boxOf(flagClass('''
            const TextInputType _keys = TextInputType.number;
            const TextInputType _numKeys = _keys;
            final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$ascii];
          ''')).isNumberBox,
          isTrue,
          reason: 'a constant held in a constant is followed');
      expect(
          boxOf(flagClass('const TextInputType _numKeys = TextInputType.number; final List<TextInputFormatter> _digitsList = <TextInputFormatter>[...?extra, $ascii];'))
              .gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('names no converter'),
          reason: 'a spread of a name does not hide the filter behind it');
      // A name in a branch of a `??`, and the other branch of the ternary.
      expect(
          boxOf(flagClass('const TextInputType _numKeys = TextInputType.number;',
                  box: 'TextField(keyboardType: digits ? TextInputType.text : _numKeys, inputFormatters: <TextInputFormatter>[$ascii])'))
              .gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('names no converter'));
      // The fraction: a keyboard constant that takes a point needs a converter that reads «٫».
      expect(
          boxOf(flagClass('''
            const TextInputType _numKeys = TextInputType.numberWithOptions(decimal: true);
            final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$latin];
          ''')).gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('takes a fraction'));
      // NOT a number box: the constants hold a text keyboard and a length limit.
      expect(
          boxOf(flagClass('''
            const TextInputType _numKeys = TextInputType.multiline;
            final List<TextInputFormatter> _digitsList = <TextInputFormatter>[LengthLimitingTextInputFormatter(40)];
          ''')).isNumberBox,
          isFalse);
      // The same flag on a FUNCTION, and a `kName` constant declared in another file.
      expect(
          boxOf('''
            const TextInputType _numKeys = TextInputType.number;
            final List<TextInputFormatter> _digitsList = <TextInputFormatter>[$ascii];
            Widget _flagBox(TextEditingController c, {bool digits = false}) =>
                TextField(controller: c, keyboardType: digits ? _numKeys : TextInputType.text, inputFormatters: digits ? _digitsList : null);
          ''').gap(CONVERTERS, fraction: FRACTION_CONVERTERS),
          contains('names no converter'));
      final InputCall other = inputCallsIn('x.dart', 'Widget a(bool d) => TextField(keyboardType: d ? kNumKeys : TextInputType.text, inputFormatters: d ? kDigits : null);',
              lib: <String, String>{'consts.dart': 'const TextInputType kNumKeys = TextInputType.number;\nfinal List<TextInputFormatter> kDigits = <TextInputFormatter>[$ascii];'})
          .single;
      expect(other.isNumberBox, isTrue);
      expect(other.gap(CONVERTERS, fraction: FRACTION_CONVERTERS), contains('names no converter'));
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
        'ui/widgets/nafath/nafath_verify_sheet.dart',
        'ui/widgets/moderator_elevation.dart',
        'ui/widgets/profile/profile_sheets.dart',
        'ui/widgets/auth/auth_widgets.dart',
        'ui/widgets/rega/fal_check_card.dart',
        // offrw MONEY B3: the schedule sheet's days box, off the PENDING list now that it names a converter; the scan must keep seeing its box.
        'ui/widgets/quotes/schedule_sheets.dart',
        ...PENDING.keys,
      ]) {
        expect(files, contains(must), reason: '$must has a number box the scan did not see');
      }
    });

    test('the scan sees the boxes that take a fraction too, and the wrapper classes it is told about (a rule that sees none is green for the wrong reason)', () {
      final List<InputCall> calls = _scan().calls;
      final Set<String> fractionFiles = calls.where((InputCall c) => c.isFraction).map((InputCall c) => c.file).toSet();
      for (final String must in <String>[
        'ui/widgets/profile/profile_sheets.dart',
        'ui/widgets/milestones/milestone_sheets.dart',
        'ui/pages/listing_form_page.dart',
        'ui/widgets/properties/spec_field_input.dart',
        'ui/widgets/moderation/property_queue_filters.dart',
      ]) {
        expect(fractionFiles, contains(must), reason: '$must has a box that takes a fraction the scan did not see');
      }
      expect(calls.where((InputCall c) => c.isFraction && c.gap(CONVERTERS, fraction: FRACTION_CONVERTERS) == null), isNotEmpty);
      for (final String listed in kInputCalls.where((String k) => k != 'TextField' && k != 'TextFormField' && k != 'CupertinoTextField')) {
        expect(_lib().values.any((String src) => src.contains('class $listed ')), isTrue, reason: 'kInputCalls names $listed and no class of that name is in lib/: a stale entry');
      }
    });

    test('every number box names a converter before any ASCII-only filter, except in a PENDING file', () {
      final List<String> gaps = <String>[
        for (final InputCall c in _scan().calls)
          if (c.isNumberBox && !PENDING.containsKey(c.file)) c.gap(CONVERTERS, fraction: FRACTION_CONVERTERS) ?? '',
      ]..removeWhere((String g) => g.isEmpty);
      expect(gaps, isEmpty, reason: '\n${gaps.join('\n')}\n');
    });

    test('no widget outside kInputCalls wraps a text input and hides its callers from the scan, in any file (PENDING files included)', () {
      final List<String> holes = <String>[
        for (final InputCall c in _scan().calls)
          if (c.wrapperGap(CONVERTERS) != null) c.wrapperGap(CONVERTERS)!,
      ];
      expect(holes, isEmpty, reason: '\n${holes.join('\n')}\n');
    });

    test('no function or method outside kForwardingCalls hands its keyboard or formatters to a text input, in any file (PENDING files included)', () {
      final List<String> holes = <String>[
        for (final InputCall c in _scan().calls)
          if (c.forwarderGap(CONVERTERS) != null) c.forwarderGap(CONVERTERS)!,
      ];
      expect(holes, isEmpty, reason: '\n${holes.join('\n')}\n');
    });

    test('kForwardingCalls lists only functions that exist and still hand a parameter to a text input, and the scan reads their calls', () {
      final ({List<InputCall> calls, Map<String, String> lib}) scan = _scan();
      final List<String> stale = <String>[];
      for (final String key in kForwardingCalls.keys) {
        final List<String>? params = forwardedBy(key, scan.lib);
        if (params == null) {
          stale.add('$key: no function of that name is declared in that file under lib/ any more. Delete its line in kForwardingCalls (test/digits/number_box_scan.dart).');
        } else if (params.isEmpty) {
          stale.add('$key: it hands no parameter to a text input as its keyboard or formatters any more. Delete its line in kForwardingCalls (test/digits/number_box_scan.dart).');
        }
        final String name = key.substring(key.indexOf('::') + 2);
        expect(scan.calls.where((InputCall c) => c.constructor == name && c.file == key.substring(0, key.indexOf('::'))), isNotEmpty,
            reason: '$key is listed and the scan found no call of it: a scanner that reads no calls is green for the wrong reason');
      }
      expect(stale, isEmpty, reason: '\n${stale.join('\n')}\n');
      expect(kForwardingCalls.values.every((String lane) => lane.isNotEmpty), isTrue, reason: 'each line names the lane that owns the function');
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
            .where((InputCall c) => c.file == e.key && c.isNumberBox && c.gap(CONVERTERS, fraction: FRACTION_CONVERTERS) != null)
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

    test('every name in FRACTION_CONVERTERS is a listed converter that reads «٫» as the point, and the bare LatinDigitsFormatter does not', () {
      expect(CONVERTERS, containsAll(FRACTION_CONVERTERS.keys));
      for (final String name in FRACTION_CONVERTERS.keys) {
        final _Converter c = _converterTable[name]!;
        for (final (String script, String Function(String) write) in <(String, String Function(String))>[('Arabic-Indic', arabicIndic), ('Persian', persian)]) {
          final String got = _typed((c.buildFraction ?? c.build)(), '${write('4')}$arabicDecimalMark${write('5')}').text;
          expect(got, '4.5', reason: '$name reads «٤٫٥» ($script digits) as 4.5 when a box that takes a fraction builds it');
        }
        expect(_typed((c.buildFraction ?? c.build)(), '12.5').text, '12.5', reason: '$name keeps the ASCII point');
      }
      expect(_typed(const LatinDigitsFormatter(), '٤٫٥').text, '4٫5', reason: 'the bare class turns the digits and leaves the mark: why a fraction box must say `decimal: true`');
      // The pattern the guard asks of a LatinDigitsFormatter call is exactly the argument that turns the mark on.
      final RegExp need = RegExp(FRACTION_CONVERTERS['LatinDigitsFormatter']!);
      expect(need.hasMatch('decimal: true'), isTrue);
      expect(need.hasMatch(''), isFalse);
      expect(need.hasMatch('decimal: false'), isFalse);
    });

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

  // goods E15 (6 Dec 2026): every number box builds FormNumberFormatter with `keepsMarks: true` (goods E12), so the box keeps a mark it cannot read and the reader
  // names it. The default mode (keepsMarks false) drops the thousands marks and refuses the rest at the key, silently: a box built that way would read typed «4,5»
  // as 45. Taking the default mode out of the formatter is LATER (the owner's R95); until then these rows hold every construction in lib to the mode the boxes build.
  group('every FormNumberFormatter a box builds keeps what it cannot read (goods E15)', () {
    test('the reader holds each build to `keepsMarks: true` and reads only code (planted lines, each with what it must give)', () {
      final List<({String name, String src, int builds, int gaps, int declarations})> cells = <({String name, String src, int builds, int gaps, int declarations})>[
        (name: 'one line, with it', src: 'f = FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true);', builds: 1, gaps: 0, declarations: 0),
        (name: 'across lines, a trailing comma', src: 'f = FormNumberFormatter(\n  places: 3,\n  keepsMarks: true,\n);', builds: 1, gaps: 0, declarations: 0),
        (name: 'with it, a comment after it', src: 'f = FormNumberFormatter(places: 3, keepsMarks: true /* kept */);', builds: 1, gaps: 0, declarations: 0),
        (name: 'without it', src: 'f = FormNumberFormatter(places: 3, maxLength: 15);', builds: 1, gaps: 1, declarations: 0),
        (name: 'no arguments', src: 'f = FormNumberFormatter();', builds: 1, gaps: 1, declarations: 0),
        (name: 'false', src: 'f = FormNumberFormatter(places: 3, keepsMarks: false);', builds: 1, gaps: 1, declarations: 0),
        (name: 'a name, not the literal true', src: 'f = FormNumberFormatter(places: 3, keepsMarks: keeps);', builds: 1, gaps: 1, declarations: 0),
        (name: 'only inside a string argument', src: "f = FormNumberFormatter(places: 3, hint: 'keepsMarks: true');", builds: 1, gaps: 1, declarations: 0),
        (name: 'only inside a nested call', src: 'f = FormNumberFormatter(places: _p(keepsMarks: true));', builds: 1, gaps: 1, declarations: 0),
        (name: 'only inside a comment in the call', src: 'f = FormNumberFormatter(places: 3 /* keepsMarks: true */);', builds: 1, gaps: 1, declarations: 0),
        (name: 'two on one line, the second without', src: '[FormNumberFormatter(places: 3, keepsMarks: true), FormNumberFormatter(places: 0)]', builds: 2, gaps: 1, declarations: 0),
        (name: 'a line comment', src: '// FormNumberFormatter(places: 3)', builds: 0, gaps: 0, declarations: 0),
        (name: 'a block comment across lines', src: '/*\n FormNumberFormatter(places: 3)\n*/', builds: 0, gaps: 0, declarations: 0),
        (name: 'a string', src: "s = 'FormNumberFormatter(places: 3)';", builds: 0, gaps: 0, declarations: 0),
        (name: 'code inside a string interpolation', src: r"s = '${FormNumberFormatter(places: 3)}';", builds: 1, gaps: 1, declarations: 0),
        (name: 'through an import prefix', src: 'f = forms.FormNumberFormatter(places: 3);', builds: 1, gaps: 1, declarations: 0),
        (name: 'new', src: 'f = new FormNumberFormatter(places: 3);', builds: 1, gaps: 1, declarations: 0),
        (name: 'a tear-off', src: 'final f = FormNumberFormatter.new;', builds: 1, gaps: 1, declarations: 0),
        (name: 'a named constructor', src: 'f = FormNumberFormatter.whole();', builds: 1, gaps: 1, declarations: 0),
        (name: 'a subclass', src: 'class Mine extends FormNumberFormatter {}', builds: 1, gaps: 1, declarations: 0),
        (name: 'the last of a with list', src: 'class Mine extends Base with Other, FormNumberFormatter {}', builds: 1, gaps: 1, declarations: 0),
        (name: 'a typedef', src: 'typedef Box = FormNumberFormatter;', builds: 1, gaps: 1, declarations: 0),
        (name: 'a static member', src: 't = FormNumberFormatter.normalise(s);', builds: 0, gaps: 0, declarations: 0),
        (
          name: 'an import show and a type, beside a build with it',
          src: "import 'x.dart' show FormNumberFormatter;\nfinal FormNumberFormatter f = FormNumberFormatter(places: 0, keepsMarks: true);",
          builds: 1,
          gaps: 0,
          declarations: 0,
        ),
        (name: 'a longer name', src: 'MyFormNumberFormatter(places: 3); FormNumberFormatterX(places: 3); _FormNumberFormatter(places: 3);', builds: 0, gaps: 0, declarations: 0),
        (
          name: 'the constructor declaration',
          src: 'FormNumberFormatter({required this.places, this.maxLength = 13, this.keepsMarks = false});',
          builds: 0,
          gaps: 0,
          declarations: 1,
        ),
        (name: 'a declaration that starts with this.', src: 'FormNumberFormatter(this.places);', builds: 0, gaps: 0, declarations: 1),
        (name: 'a declaration with this. inside its braces', src: 'FormNumberFormatter(int a, {int b = 0, this.places = 3});', builds: 0, gaps: 0, declarations: 1),
        (name: 'a declaration with super.', src: 'FormNumberFormatter(super.key);', builds: 0, gaps: 0, declarations: 1),
        (name: 'this. inside a nested call is a build', src: 'f = FormNumberFormatter(places: _p(this.places));', builds: 1, gaps: 1, declarations: 0),
        (name: "this. inside a string is a build", src: "f = FormNumberFormatter(places: 3, hint: 'a, this.x');", builds: 1, gaps: 1, declarations: 0),
      ];
      final List<String> wrong = <String>[];
      for (final ({String name, String src, int builds, int gaps, int declarations}) cell in cells) {
        final ({List<_Build> builds, int declarations}) got = _formatterBuilds('x.dart', cell.src);
        final int gaps = got.builds.where((_Build b) => b.gap != null).length;
        if (got.builds.length != cell.builds || gaps != cell.gaps || got.declarations != cell.declarations) {
          wrong.add('${cell.name}: builds ${got.builds.length} (want ${cell.builds}), gaps $gaps (want ${cell.gaps}), '
              'declarations ${got.declarations} (want ${cell.declarations})');
        }
      }
      expect(wrong, isEmpty, reason: '\n${wrong.join('\n')}\n');
      expect(cells, hasLength(31));
      // A gap names its file and line, and the fix.
      final _Build third = _formatterBuilds('x.dart', 'a;\nb;\nf = FormNumberFormatter(places: 3);').builds.single;
      expect(third.where, 'x.dart:3');
      expect(third.gap, allOf(startsWith('x.dart:3: FormNumberFormatter(places: 3) builds the box without'), contains('Add `keepsMarks: true`')));
    });

    test('every FormNumberFormatter in lib is built with `keepsMarks: true`, in the files written out here (6 today), and its own file declares it once and builds none', () {
      final Map<String, String> lib = _lib();
      final Map<String, int> perFile = <String, int>{};
      final Map<String, int> declarations = <String, int>{};
      final List<String> gaps = <String>[];
      for (final MapEntry<String, String> f in lib.entries) {
        if (!f.value.contains('FormNumberFormatter')) continue;
        final ({List<_Build> builds, int declarations}) got = _formatterBuilds(f.key, f.value);
        if (got.builds.isNotEmpty) perFile[f.key] = got.builds.length;
        if (got.declarations > 0) declarations[f.key] = got.declarations;
        gaps.addAll(<String>[
          for (final _Build b in got.builds)
            if (b.gap != null) b.gap!
        ]);
      }
      expect(gaps, isEmpty, reason: '\n${gaps.join('\n')}\n');
      expect(perFile, _formatterBuildsToday,
          reason: 'each file whose boxes build a FormNumberFormatter, and how many: a new box adds itself to _formatterBuildsToday (with keepsMarks: true), a box '
              'taken out takes itself out. A scan that finds none is green for the wrong reason.');
      expect(perFile.values.fold<int>(0, (int a, int b) => a + b), 6);
      expect(declarations, <String, int>{_formatterFile: 1}, reason: 'the constructor is declared once, in its own file, and read as a declaration, not a build');
    });

    test('the CONVERTERS row builds it the way the boxes do: it keeps a mark it cannot read, which the default mode refuses', () {
      final _Converter row = _converterTable['FormNumberFormatter']!;
      final String typed = '${arabicIndic('4')}،${arabicIndic('5')}';
      for (final TextInputFormatter Function() build in <TextInputFormatter Function()>[row.build, row.buildFraction ?? row.build]) {
        expect(_typed(build(), typed).text, '4،5', reason: 'the box keeps «،» as typed (the digits turned to 0-9), and the reader names it');
      }
      expect(_typed(FormNumberFormatter(places: 3, maxLength: 15), typed).text, '', reason: 'the default mode refuses it at the key: the control that shows the line above reads the mode');
    });
  });
}
