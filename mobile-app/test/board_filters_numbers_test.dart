// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PROP-FILTER-NUM (pathwalk R5, 6 Dec 2026; the owner, 4 Dec: «add arabic numbers everywhere»): the property board's drawer, its two PRICE boxes and its
// two AREA boxes. Before this the four boxes ran `GroupedDigitsFormatter` and `boardWholeNumber(asciiDigits(...))`, which drop every mark at the key:
// «10.5» filtered on 105, «4,5» on 45, «10.000» on 10,000, a 12th typed price digit applied a tenth. Now a text a box cannot read is KEPT as typed,
// named under the row with a line labelled by the box, and never applied; «عرض النتائج» waits while a box is held. Goods' IN-5 is the model
// (test/market_filters_test.dart, H1-H7): the price boxes read riyals with K1 (`readAmountBox`, `RiyalAmountFormatter`), the area boxes read whole
// numbers with `readFormNumber(text, NumberBoxKind.whole)` and its `FormNumberFormatter`.
//
// The page is pumped for real (the board, its drawer, the cubit, a recording reader); every row is typed key by key AND pasted whole, in BOTH boxes of
// each pair, and what the sheet applies is the `BoardRanges` the board is then asked for. The sentences are written out below as TEXT and never read
// from the code under test, so a reworded constant fails by name.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart' show GroupedDigitsFormatter;
import 'no_adverts.dart';

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'النرجس', 'area': 120, 'price': 500000, 'images': <String>[],
      'date': '2026-11-10 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3},
    }, id: id);

/// Records the ranges of every G1 call the board makes.
class _Reads implements PropertiesReads {
  final List<BoardRanges> asked = <BoardRanges>[];

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add(ranges);
    return PropertiesPage(properties: <Property>[_row('p-${asked.length}')], cursor: null, exhausted: true);
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Future<_Reads> _pump(WidgetTester tester) async {
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  tester.view.physicalSize = const Size(400, 800);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final _Reads reads = _Reads();
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
  final UsersCubit users = UsersCubit();
  addTearDown(properties.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
        noAdvertsProvider(),
      ],
      child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: board.PropertiesPage())),
    ),
  ));
  await tester.pumpAndSettle();
  return reads;
}

/// A board already filtered by [ranges], then its drawer opened.
Future<_Reads> _pumpApplied(WidgetTester tester, BoardRanges ranges) async {
  final _Reads reads = await _pump(tester);
  final PropertiesCubit cubit = BlocProvider.of<PropertiesCubit>(tester.element(find.byType(board.PropertiesPage)));
  await cubit.loadBoard(ranges: ranges);
  await tester.pumpAndSettle();
  return reads;
}

Future<void> _openDrawer(WidgetTester tester) async {
  await tester.tap(_key('boardFiltersButton'));
  await tester.pumpAndSettle();
  expect(find.text('الفلاتر والترتيب'), findsOneWidget);
}

Finder get _body => find.descendant(of: _key('boardFiltersBody'), matching: find.byType(Scrollable)).first;

/// Scrolls the drawer to its top and then down until [k] is on screen, not merely built (a lazy list builds past its edge, and a tap there lands on
/// the footer). From the top, so a key above the last one revealed is found as well as one below it.
Future<void> _reveal(WidgetTester tester, String k) async {
  await tester.drag(_key('boardFiltersBody'), const Offset(0, 6000));
  await tester.pumpAndSettle();
  await tester.scrollUntilVisible(_key(k), 150, scrollable: _body);
  await tester.ensureVisible(_key(k));
  await tester.pumpAndSettle();
}

Future<void> _tapIn(WidgetTester tester, String k) async {
  await _reveal(tester, k);
  await tester.tap(_key(k));
  await tester.pumpAndSettle();
}

Future<void> _apply(WidgetTester tester) async {
  await tester.tap(_key('boardFiltersApply'));
  await tester.pumpAndSettle();
}

/// The sentences a held box says, as TEXT. The first two are K1's (owner-approved 4 Dec 2026), the third is goods' (K1's range template with the
/// board's ceiling, 5 Dec 2026: the property board's `maxPrice` is the same 100,000,000,000), the next three are the shared form reader's (`numberBoxSentence`
/// and the fraction line `{label}: أدخل رقمًا صحيحًا بلا كسور` the property and goods forms already say), the last is the pair's own.
const String _whole = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _digitsOnly = 'اكتب المبلغ بالأرقام فقط';
const String _range = 'اكتب مبلغًا من 0 إلى 100,000,000,000 ريال';
const String _noFraction = 'أدخل رقمًا صحيحًا بلا كسور';
const String _noMark = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _noPoint = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _areaRange = 'اكتب مساحة من 0 إلى 10,000,000 م²';
const String _priceBackwards = 'الحد الأدنى للسعر أكبر من الحد الأعلى';
const String _areaBackwards = 'الحد الأدنى للمساحة أكبر من الحد الأعلى';

/// One row of what a box is given: the text, what the box shows when it is typed key by key, what it shows when it is pasted whole, the sentence it is named
/// with (null when it is readable), and the number «عرض النتائج» then applies (null when none: held, or zero).
typedef _Row = (String text, String typed, String pasted, String? sentence, int? applies);

const List<_Row> _priceRows = <_Row>[
  ('4,5', '4,5', '4,5', _whole, null),
  ('4٫5', '4.5', '4.5', _whole, null),
  ('10.5', '10.5', '10.5', _whole, null),
  ('١٠٫٥', '10.5', '10.5', _whole, null),
  ('10,000', '10,000', '10,000', null, 10000),
  ('١٠٬٠٠٠', '10,000', '10,000', null, 10000),
  ('10.000', '10.000', '10.000', _whole, null),
  ('1.2.3', '1.2.3', '1.2.3', _whole, null),
  ('٤٥٠٠', '4,500', '4,500', null, 4500),
  ('250000', '250,000', '250,000', null, 250000),
  ('4500 ريال', '4,500 ريال', '4500 ريال', null, 4500),
  ('.', '.', '.', _whole, null),
  ('4500.', '4,500.', '4500.', null, 4500),
  ('000123', '000123', '000123', null, 123),
  ('0050', '0050', '0050', null, 50),
  ('100,000,000.50', '100,000,000.50', '100,000,000.50', _whole, null),
  ('1234567890', '1,234,567,890', '1,234,567,890', null, 1234567890),
  ('99999999999', '99,999,999,999', '99,999,999,999', null, 99999999999),
  ('100000000000', '100,000,000,000', '100,000,000,000', null, 100000000000),
  ('100000000001', '100,000,000,001', '100,000,000,001', _range, null),
  ('abc', 'abc', 'abc', _digitsOnly, null),
  ('ريال', 'ريال', 'ريال', _digitsOnly, null),
  ('0', '0', '0', null, null),
  ('38000', '38,000', '38,000', null, 38000),
];

/// The area rows. The area boxes are not riyals: no grouping is written, no unit word is read, and a fraction (any digit after the point, «10.000» too) is
/// named with the form's own «أدخل رقمًا صحيحًا بلا كسور». A number past the 10,000,000 ceiling is named with the lead's «اكتب مساحة من 0 إلى 10,000,000 م²» (the last two rows).
const List<_Row> _areaRows = <_Row>[
  ('4,5', '4,5', '4,5', _noMark, null),
  ('4٫5', '4.5', '4.5', _noFraction, null),
  ('10.5', '10.5', '10.5', _noFraction, null),
  ('١٠٫٥', '10.5', '10.5', _noFraction, null),
  ('10.000', '10.000', '10.000', _noFraction, null),
  ('100,000,000.50', '100,000,000.50', '100,000,000.50', _noFraction, null),
  ('1.2.3', '1.2.3', '1.2.3', _noPoint, null),
  ('.', '.', '.', _noPoint, null),
  ('٤٥٠', '450', '450', null, 450),
  ('1,200', '1,200', '1,200', null, 1200),
  ('١٬٢٠٠', '1٬200', '1٬200', null, 1200),
  ('1200.', '1200.', '1200.', null, 1200),
  ('250000', '250000', '250000', null, 250000),
  ('000123', '000123', '000123', null, 123),
  ('10000000', '10000000', '10000000', null, 10000000),
  ('10000001', '10000001', '10000001', _areaRange, null),
  ('999999999999', '999999999999', '999999999999', _areaRange, null),
  ('0', '0', '0', null, null),
];

String _boxText(WidgetTester tester, String k) => tester.widget<TextField>(_key(k)).controller!.text;

/// The text of a labelled line under a row, null when none is drawn at [k].
String? _lineAt(WidgetTester tester, String k) => _key(k).evaluate().isEmpty ? null : tester.widget<Text>(_key(k)).data;

bool _red(WidgetTester tester, String k) {
  final InputBorder? b = tester.widget<TextField>(_key(k)).decoration!.enabledBorder;
  return b is OutlineInputBorder && b.borderSide.color == Colors.red.shade400;
}

bool _canApply(WidgetTester tester) => tester.widget<ElevatedButton>(_key('boardFiltersApply')).onPressed != null;
bool _canClear(WidgetTester tester) => tester.widget<TextButton>(_key('boardFiltersClear')).onPressed != null;

/// The number in the header's count, null when the count is not drawn.
String? _headerCount(WidgetTester tester) => _key('boardFiltersCount').evaluate().isEmpty
    ? null
    : tester.widget<Text>(find.descendant(of: _key('boardFiltersCount'), matching: find.byType(Text), matchRoot: true)).data;

/// [text] given to the box [k] either key by key (each key is the box's own text plus one character, the caret at the end) or whole, as a paste is. The box
/// is emptied first: `enterText` fires only when the text CHANGES, so a box left on the last row's text would swallow a row that ends the same.
Future<void> _give(WidgetTester tester, String k, String text, {required bool typed}) async {
  await tester.enterText(_key(k), '');
  await tester.pump();
  if (!typed) {
    await tester.enterText(_key(k), text);
    await tester.pump();
    return;
  }
  await tester.showKeyboard(_key(k));
  for (final int rune in text.runes) {
    final String next = _boxText(tester, k) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// One pair of boxes: the two box keys, the two line keys, the two labels the lines start with, how a number becomes the ranges the board is asked for, and
/// the pair's own backwards line.
typedef _Pair = ({
  String kind,
  String minBox,
  String maxBox,
  String minLine,
  String maxLine,
  String minLabel,
  String maxLabel,
  List<_Row> rows,
  String backwards,
  BoardRanges Function(bool min, int n) ranges,
});

final List<_Pair> _pairs = <_Pair>[
  (
    kind: 'price',
    minBox: 'price-min',
    maxBox: 'price-max',
    minLine: 'board-price-sentence-min',
    maxLine: 'board-price-sentence-max',
    minLabel: 'أقل سعر',
    maxLabel: 'أعلى سعر',
    rows: _priceRows,
    backwards: _priceBackwards,
    ranges: (bool min, int n) => min ? BoardRanges(priceMin: n) : BoardRanges(priceMax: n),
  ),
  (
    kind: 'area',
    minBox: 'area-min',
    maxBox: 'area-max',
    minLine: 'board-area-sentence-min',
    maxLine: 'board-area-sentence-max',
    minLabel: 'أقل مساحة',
    maxLabel: 'أعلى مساحة',
    rows: _areaRows,
    backwards: _areaBackwards,
    ranges: (bool min, int n) => min ? BoardRanges(areaMin: n) : BoardRanges(areaMax: n),
  ),
];

void main() {
  for (final _Pair pair in _pairs) {
    group('PFN ${pair.kind}: the two boxes keep what they cannot read and name it, and never apply it', () {
      for (final bool isMin in <bool>[true, false]) {
        final String box = isMin ? pair.minBox : pair.maxBox;
        final String other = isMin ? pair.maxBox : pair.minBox;
        final String lineKey = isMin ? pair.minLine : pair.maxLine;
        final String otherLine = isMin ? pair.maxLine : pair.minLine;
        final String label = isMin ? pair.minLabel : pair.maxLabel;

        for (final bool typed in <bool>[true, false]) {
          final String how = typed ? 'typed key by key' : 'pasted whole';

          testWidgets('H1 $box, $how: every row. The box keeps its text, a held box says its own labelled line and nothing else is red, the button waits and a tap on it changes nothing',
              (WidgetTester tester) async {
            final _Reads reads = await _pump(tester);
            await _openDrawer(tester);
            await _reveal(tester, box);
            expect(_canClear(tester), isFalse, reason: 'CONTROL: an empty drawer has nothing to clear');
            for (final _Row row in pair.rows) {
              final String why = '$box $how «${row.$1}»';
              await _give(tester, box, row.$1, typed: typed);
              expect(_boxText(tester, box), typed ? row.$2 : row.$3, reason: '$why: the box');
              final String? sentence = row.$4;
              if (sentence != null) {
                expect(_lineAt(tester, lineKey), '$label: $sentence', reason: '$why: its own labelled line');
                expect(_lineAt(tester, otherLine), isNull, reason: '$why: no line for the other box');
                expect(find.text(pair.backwards), findsNothing, reason: '$why: a held box is not a backwards range');
                expect(_red(tester, box), isTrue, reason: '$why: the held box is red');
                expect(_red(tester, other), isFalse, reason: '$why: the other box is not');
                expect(_canApply(tester), isFalse, reason: '$why: «عرض النتائج» waits');
                expect(_headerCount(tester), isNull, reason: '$why: a held box is no applied filter');
                expect(_canClear(tester), isTrue, reason: '$why: a held text is something to clear');
                final int asked = reads.asked.length;
                await tester.tap(_key('boardFiltersApply'));
                await tester.pumpAndSettle();
                expect(reads.asked.length, asked, reason: '$why: a tap on the waiting button asks the board for nothing (a COUNT)');
                expect(find.text('الفلاتر والترتيب'), findsOneWidget, reason: '$why: the drawer stays open');
              } else {
                expect(_lineAt(tester, lineKey), isNull, reason: '$why: a readable box says nothing');
                expect(_lineAt(tester, otherLine), isNull, reason: '$why: nor the other');
                expect(_red(tester, box), isFalse, reason: '$why: not red');
                expect(_canApply(tester), isTrue, reason: '$why: «عرض النتائج» is ready');
                expect(_headerCount(tester), row.$5 == null ? isNull : '1', reason: '$why: the count');
              }
            }
            expect(tester.takeException(), isNull);
          });

          testWidgets('H1 $box, $how: every readable row applies the number the box reads, and the board is asked for exactly it, once',
              (WidgetTester tester) async {
            for (final _Row row in pair.rows) {
              if (row.$4 != null) continue;
              final String why = '$box $how «${row.$1}»';
              await tester.pumpWidget(const SizedBox.shrink());
              final _Reads reads = await _pump(tester);
              await _openDrawer(tester);
              await _reveal(tester, box);
              await _give(tester, box, row.$1, typed: typed);
              final int asked = reads.asked.length;
              await _apply(tester);
              expect(find.text('الفلاتر والترتيب'), findsNothing, reason: '$why: the drawer closed on a ready button');
              // A zero is readable and is no filter: the board is asked for the same set it already shows.
              expect(reads.asked.length, asked + (row.$5 == null ? 0 : 1), reason: '$why: one read for the whole set, none for no filter');
              if (row.$5 != null) expect(reads.asked.last, pair.ranges(isMin, row.$5!), reason: '$why: what the board is asked for');
            }
          });
        }
      }

      testWidgets('H3 THE ROW: each held box says ITS OWN line, min first, under the boxes; two held boxes with the SAME sentence are TWO lines; a held box never feeds the backwards line',
          (WidgetTester tester) async {
        await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, pair.minBox);
        Future<void> both(String min, String max) async {
          await tester.enterText(_key(pair.minBox), '');
          await tester.enterText(_key(pair.maxBox), '');
          await tester.pump();
          await tester.enterText(_key(pair.minBox), min);
          await tester.enterText(_key(pair.maxBox), max);
          await tester.pump();
        }

        final bool price = pair.kind == 'price';
        final String fractionSentence = price ? _whole : _noFraction;
        final String markSentence = price ? _whole : _noMark;
        // two different sentences: a mark, and a second point (the price's «abc» is its own sentence; the area box refuses letters at the key)
        final String otherSentence = price ? _digitsOnly : _noPoint;
        await both('4,5', price ? 'abc' : '1.2.3');
        expect(_lineAt(tester, pair.minLine), '${pair.minLabel}: $markSentence');
        expect(_lineAt(tester, pair.maxLine), '${pair.maxLabel}: $otherSentence');
        expect(tester.getTopLeft(_key(pair.minLine)).dy, greaterThan(tester.getBottomLeft(_key(pair.minBox)).dy), reason: 'under the boxes');
        expect(tester.getTopLeft(_key(pair.maxLine)).dy, greaterThan(tester.getTopLeft(_key(pair.minLine)).dy), reason: 'min first');
        expect(_red(tester, pair.minBox), isTrue);
        expect(_red(tester, pair.maxBox), isTrue);
        // the SAME sentence twice: two lines, a label each
        await both('10.5', '10.5');
        expect(_lineAt(tester, pair.minLine), '${pair.minLabel}: $fractionSentence');
        expect(_lineAt(tester, pair.maxLine), '${pair.maxLabel}: $fractionSentence');
        expect(find.textContaining(fractionSentence), findsNWidgets(2), reason: 'never one unlabelled line mapped to a box by order');
        // min held, max readable: the min line only
        await both('4,5', '9000');
        expect(_lineAt(tester, pair.minLine), '${pair.minLabel}: $markSentence');
        expect(_lineAt(tester, pair.maxLine), isNull, reason: 'no line for a readable max');
        expect(_red(tester, pair.minBox), isTrue);
        expect(_red(tester, pair.maxBox), isFalse);
        expect(find.text(pair.backwards), findsNothing);
        expect(_headerCount(tester), '1', reason: 'a held min is no applied filter: the readable max alone is counted');
        // max held, min readable: the max line only, labelled for the max (a line never takes the other box's label or key)
        await both('9000', '4,5');
        expect(_lineAt(tester, pair.maxLine), '${pair.maxLabel}: $markSentence');
        expect(_lineAt(tester, pair.minLine), isNull);
        expect(_red(tester, pair.maxBox), isTrue);
        expect(_red(tester, pair.minBox), isFalse);
        expect(find.text(pair.backwards), findsNothing, reason: 'a held max (4,5 would be 45) is not smaller than a min of 9,000');
        // a held «10.000» (it would be 10,000) over a readable «5,000»: only its own line, never the backwards one
        await both('10.000', '5,000');
        expect(_lineAt(tester, pair.minLine), '${pair.minLabel}: $fractionSentence');
        expect(_lineAt(tester, pair.maxLine), isNull);
        expect(find.text(pair.backwards), findsNothing, reason: 'a held box feeds no comparison');
        expect(_headerCount(tester), '1', reason: 'the held min does not count, the readable max does (the button waits, the count does not)');
        expect(_canApply(tester), isFalse);
        // both readable and backwards: the pair's own line only, the old way
        await both('9,000', '500');
        expect(find.text(pair.backwards), findsOneWidget);
        expect(_lineAt(tester, pair.minLine), isNull);
        expect(_lineAt(tester, pair.maxLine), isNull);
        expect(_red(tester, pair.minBox), isTrue, reason: 'the pair is red when it is backwards');
        expect(_red(tester, pair.maxBox), isTrue);
        expect(_canApply(tester), isFalse);
        // mended: nothing
        await both('9,000', '9,500');
        expect(find.text(pair.backwards), findsNothing);
        expect(_lineAt(tester, pair.minLine), isNull);
        expect(_canApply(tester), isTrue);
        expect(tester.takeException(), isNull);
      });

      testWidgets('H3b SAME FRAME: a key that makes a box held, or the pair backwards, and a tap on «عرض النتائج» before the next frame apply nothing and leave the drawer open',
          (WidgetTester tester) async {
        final bool price = pair.kind == 'price';
        for (final (String min, String max, String key, bool held, String why) in <(String, String, String, bool, String)>[
          ('4,500.', '9,000', '5', true, '«4,500.» is read (a bare trailing point); one more key makes «4,500.5», a fraction, held'),
          ('950', '9,000', '0', false, '«950» is under «9,000»; one more key makes «9500», over it, backwards'),
        ]) {
          await tester.pumpWidget(const SizedBox.shrink());
          final _Reads reads = await _pump(tester);
          await _openDrawer(tester);
          await _reveal(tester, pair.minBox);
          await _give(tester, pair.minBox, min, typed: false);
          await _give(tester, pair.maxBox, max, typed: false);
          expect(_canApply(tester), isTrue, reason: '$why: CONTROL, the button is drawn ready for the text before the key');
          final int asked = reads.asked.length;
          await tester.showKeyboard(_key(pair.minBox));
          await tester.pump();
          final String next = _boxText(tester, pair.minBox) + key;
          tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
          // NO pump: no frame has run since the key, so the button on screen is still the ready one of the text before it
          expect(_canApply(tester), isTrue, reason: '$why: CONTROL, still drawn ready (the hole this row closes)');
          await tester.tap(_key('boardFiltersApply'));
          await tester.pumpAndSettle();
          expect(find.text('الفلاتر والترتيب'), findsOneWidget, reason: '$why: the tap applied nothing, the drawer is still open');
          expect(reads.asked.length, asked, reason: '$why: the board was not asked');
          expect(_canApply(tester), isFalse, reason: '$why: and after the frame the button waits');
          if (held) {
            expect(_lineAt(tester, pair.minLine), '${pair.minLabel}: ${price ? _whole : _noFraction}', reason: '$why: the box says why');
          } else {
            expect(find.text(pair.backwards), findsOneWidget, reason: '$why: the pair says why');
          }
        }
        expect(tester.takeException(), isNull);
      });

      testWidgets('H4 «مسح الكل» is enabled by a text the box holds even when nothing is applied: a held text, a typed «0», and the other box; pressed, the boxes and the lines are gone and the button is ready',
          (WidgetTester tester) async {
        await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, pair.minBox);
        expect(_canClear(tester), isFalse, reason: 'CONTROL: empty');
        final String held = pair.kind == 'price' ? 'abc' : '10.5';
        for (final (String box, String text) in <(String, String)>[
          (pair.minBox, held),
          (pair.maxBox, '4,5'),
          (pair.minBox, '0'),
          (pair.maxBox, '0'),
        ]) {
          await tester.enterText(_key(box), text);
          await tester.pump();
          expect(_canClear(tester), isTrue, reason: '$box «$text»');
          await tester.tap(_key('boardFiltersClear'));
          await tester.pumpAndSettle();
          await _reveal(tester, pair.minBox);
          expect(_boxText(tester, box), '', reason: '$box «$text» cleared');
          expect(_lineAt(tester, pair.minLine), isNull);
          expect(_lineAt(tester, pair.maxLine), isNull);
          expect(_canApply(tester), isTrue);
          expect(_canClear(tester), isFalse, reason: 'nothing left to clear');
        }
      });
    });
  }

  group('PFN price: the bound, the paste, the reopening', () {
    testWidgets('H2 PASTED alone: a unit word pasted by itself, and the unit beside a number («4500 ريال»), in both boxes', (WidgetTester tester) async {
      final _Reads reads = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), 'ريال');
      await tester.enterText(_key('price-max'), 'ريال');
      await tester.pumpAndSettle();
      expect(_lineAt(tester, 'board-price-sentence-min'), 'أقل سعر: $_digitsOnly');
      expect(_lineAt(tester, 'board-price-sentence-max'), 'أعلى سعر: $_digitsOnly', reason: 'the same sentence twice is TWO lines, one for each box');
      await tester.enterText(_key('price-min'), '4500 ريال');
      await tester.enterText(_key('price-max'), '9000 ريال');
      await tester.pumpAndSettle();
      expect(_boxText(tester, 'price-min'), '4500 ريال', reason: 'a pasted unit stays as pasted');
      await _apply(tester);
      expect(reads.asked.last, const BoardRanges(priceMin: 4500, priceMax: 9000));
    });

    /// The clipboard answers [text] for the rest of the test (Flutter's toolbar paste reads it).
    void clipboard(WidgetTester tester, String text) {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
        if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
        return null;
      });
    }

    EditableTextState editable(WidgetTester tester, String k) => tester.state<EditableTextState>(find.descendant(of: _key(k), matching: find.byType(EditableText)));

    for (final (String box, String lineKey, String label) in <(String, String, String)>[
      ('price-min', 'board-price-sentence-min', 'أقل سعر'),
      ('price-max', 'board-price-sentence-max', 'أعلى سعر'),
    ]) {
      testWidgets('H2 PASTE OVER $box: select all, then paste over a price through Flutter\'s own toolbar. «4,5», «4,50» and «٤,٥» over «4,500» and «1,0000» over «1,000» are kept and named, never 45, 450 or 10,000',
          (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        const List<(String, String, String, String)> rows = <(String, String, String, String)>[
          // the digits typed first, what the box then shows, what is pasted over all of it, what the box then holds
          ('4500', '4,500', '4,5', '4,5'),
          ('4500', '4,500', '4,50', '4,50'),
          ('4500', '4,500', '٤,٥', '4,5'),
          ('1000', '1,000', '1,0000', '1,0000'),
        ];
        for (final (String first, String shown, String pasted, String kept) in rows) {
          await tester.pumpWidget(const SizedBox.shrink());
          clipboard(tester, pasted);
          final _Reads reads = await _pump(tester);
          await _openDrawer(tester);
          await _reveal(tester, box);
          await tester.enterText(_key(box), first);
          await tester.pump();
          expect(_boxText(tester, box), shown, reason: 'CONTROL: the price the box holds');
          await tester.tap(_key(box));
          await tester.pump();
          final EditableTextState state = editable(tester, box);
          state.selectAll(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(tester.widget<TextField>(_key(box)).controller!.selection, TextSelection(baseOffset: 0, extentOffset: shown.length),
              reason: 'CONTROL: the whole price is REALLY selected, as the toolbar leaves it');
          await state.pasteText(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(_boxText(tester, box), kept, reason: '«$pasted» pasted over the selected «$shown»');
          expect(_lineAt(tester, lineKey), '$label: $_whole', reason: '«$pasted» over «$shown» is named under the row');
          expect(_canApply(tester), isFalse);
          final int asked = reads.asked.length;
          await tester.tap(_key('boardFiltersApply'));
          await tester.pumpAndSettle();
          expect(reads.asked.length, asked, reason: '«$pasted» over «$shown»: the board is asked for nothing (a COUNT)');
        }
      });
    }

    testWidgets('H5 THE BOUND: «100,000,000,000» is the largest price a box reads (the board\'s), the 13th digit is named with the range, and a text of any length ends named without a throw',
        (WidgetTester tester) async {
      // the pins on the constants themselves: moving any one of them by itself fails by name. The property board's ceiling is goods' (the one sentence is true of both).
      expect(kMarketPriceRangeSentence, 'اكتب مبلغًا من 0 إلى 100,000,000,000 ريال');
      expect(BoardRanges.maxPrice, 100000000000);
      expect(BoardRanges.maxPrice, MarketRanges.maxPrice, reason: 'the sentence goods wrote for 1e11 is the property board\'s too only while the two ceilings agree');
      for (final (String box, String lineKey, String label, bool isMin) in <(String, String, String, bool)>[
        ('price-min', 'board-price-sentence-min', 'أقل سعر', true),
        ('price-max', 'board-price-sentence-max', 'أعلى سعر', false),
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        final _Reads reads = await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, box);
        await _give(tester, box, '100000000000', typed: true);
        expect(_boxText(tester, box), '100,000,000,000', reason: '$box: 12 digits typed are all kept (the old box cut them to 11 and applied a tenth)');
        expect(_lineAt(tester, lineKey), isNull);
        await _give(tester, box, '1000000000000', typed: true);
        expect(_boxText(tester, box), '1,000,000,000,000', reason: '$box: the 13th key is kept too');
        expect(_lineAt(tester, lineKey), '$label: $_range');
        expect(_canApply(tester), isFalse);
        await _give(tester, box, '100000000001', typed: false);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: one over the ceiling, pasted');
        await _give(tester, box, '1234567890123456789012345', typed: true);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: 25 digits typed');
        await _give(tester, box, '9' * 100000, typed: false);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: 100,000 digits pasted');
        expect(_boxText(tester, box).length, greaterThan(100000), reason: '$box: nothing of it was dropped');
        expect(tester.takeException(), isNull);
        await _give(tester, box, '100000000000', typed: false);
        expect(_boxText(tester, box), '100,000,000,000', reason: '$box: a 12-digit PASTE is read (the old box refused it whole)');
        expect(_lineAt(tester, lineKey), isNull);
        final int asked = reads.asked.length;
        await _apply(tester);
        expect(reads.asked.length, asked + 1);
        expect(reads.asked.last, isMin ? const BoardRanges(priceMin: 100000000000) : const BoardRanges(priceMax: 100000000000), reason: '$box: applied at the ceiling');
      }
    });

    testWidgets('H6 the drawer OPENS on what is applied, grouped, with no line: a price pair that was applied reads back and is applied again unchanged',
        (WidgetTester tester) async {
      final _Reads reads = await _pumpApplied(tester, const BoardRanges(priceMin: 5000, priceMax: 100000000000));
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      expect(_boxText(tester, 'price-min'), '5,000');
      expect(_boxText(tester, 'price-max'), '100,000,000,000');
      expect(_lineAt(tester, 'board-price-sentence-min'), isNull);
      expect(_lineAt(tester, 'board-price-sentence-max'), isNull);
      expect(_canApply(tester), isTrue);
      final int asked = reads.asked.length;
      await _apply(tester);
      expect(reads.asked.length, asked, reason: 'the same set again: nothing new to ask');
    });

    testWidgets('H7 CONTROLS: the digits are LTR and the unit stays; an Arabic-digit price still applies; a price and an area read independently',
        (WidgetTester tester) async {
      final _Reads reads = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      for (final String box in <String>['price-min', 'price-max']) {
        final TextField field = tester.widget<TextField>(_key(box));
        expect(field.textDirection, TextDirection.ltr, reason: box);
        expect(field.textAlign, TextAlign.left, reason: box);
        expect(field.decoration!.suffixText, 'ريال', reason: box);
        expect(field.keyboardType, TextInputType.number, reason: box);
      }
      await tester.enterText(_key('price-min'), '٥٠٠٠٠٠');
      await tester.enterText(_key('price-max'), '900000');
      await tester.pumpAndSettle();
      await _reveal(tester, 'area-min');
      await tester.enterText(_key('area-min'), '١٠٠');
      await tester.enterText(_key('area-max'), '400');
      await tester.pumpAndSettle();
      expect(_headerCount(tester), '2', reason: 'one for the price pair, one for the area pair');
      await _apply(tester);
      expect(reads.asked.last, const BoardRanges(priceMin: 500000, priceMax: 900000, areaMin: 100, areaMax: 400));
    });
  });

  group('PFN area: what the area boxes show and apply', () {
    for (final String box in <String>['area-min', 'area-max']) {
      testWidgets('A1 $box: the box is not riyals: it groups nothing, takes no unit word, and a text with no reading at all (a word) is refused whole, as the forms\' number boxes do',
          (WidgetTester tester) async {
        await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, box);
        final TextField field = tester.widget<TextField>(_key(box));
        expect(field.textDirection, TextDirection.ltr);
        expect(field.textAlign, TextAlign.left);
        expect(field.decoration!.suffixText, 'م²');
        await _give(tester, box, '1234567', typed: true);
        expect(_boxText(tester, box), '1234567', reason: 'no grouping is written into an area');
        await _give(tester, box, 'ريال', typed: false);
        expect(_boxText(tester, box), '', reason: 'a text with no reading at all (a word) is refused whole, as every form\'s number box does');
        await _give(tester, box, '45 م', typed: false);
        expect(_boxText(tester, box), '', reason: 'so is a unit word beside a number');
        expect(_headerCount(tester), isNull);
      });
    }

    testWidgets('A2 the two area boxes read independently: a held min with a readable max applies nothing, mended it applies both, and the area line is the area\'s only',
        (WidgetTester tester) async {
      final _Reads reads = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      await tester.enterText(_key('area-min'), '100,5');
      await tester.enterText(_key('area-max'), '400');
      await tester.pump();
      expect(_lineAt(tester, 'board-area-sentence-min'), 'أقل مساحة: $_noMark');
      expect(_lineAt(tester, 'board-price-sentence-min'), isNull, reason: 'a held area is no price line');
      expect(_canApply(tester), isFalse);
      await tester.enterText(_key('area-min'), '100');
      await tester.pump();
      expect(_lineAt(tester, 'board-area-sentence-min'), isNull);
      expect(_canApply(tester), isTrue);
      await _apply(tester);
      expect(reads.asked.last, const BoardRanges(areaMin: 100, areaMax: 400));
    });

    testWidgets('A3 a held text in an area the type does not ask holds nothing: a bed space shows no area and no line, «عرض النتائج» is ready, and the area of another type is not sent',
        (WidgetTester tester) async {
      final _Reads reads = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      await tester.enterText(_key('area-min'), '10.5');
      await tester.pump();
      expect(_canApply(tester), isFalse, reason: 'CONTROL: held while the area is shown');
      await _tapIn(tester, 'offer-rent');
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-bedSpace');
      expect(_key('area-min'), findsNothing, reason: 'a bed space asks no area');
      expect(_key('board-area-sentence-min'), findsNothing, reason: 'no line for a block that is not there');
      expect(_canApply(tester), isTrue, reason: 'a held box in a hidden block holds nothing shut');
      expect(_canClear(tester), isTrue, reason: 'the type is something to clear');
      await _apply(tester);
      expect(reads.asked.last, BoardRanges.none, reason: 'the area of another type is not sent');
    });

    testWidgets('A4 «مسح الكل» clears a held area text and its line; an area text alone enables it', (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      await tester.enterText(_key('area-max'), '0');
      await tester.pump();
      expect(_canClear(tester), isTrue, reason: 'a typed «0» in an area box is something to clear');
      await tester.enterText(_key('area-min'), '4,5');
      await tester.pump();
      expect(_lineAt(tester, 'board-area-sentence-min'), isNotNull);
      await tester.tap(_key('boardFiltersClear'));
      await tester.pumpAndSettle();
      await _reveal(tester, 'area-min');
      expect(_boxText(tester, 'area-min'), '');
      expect(_boxText(tester, 'area-max'), '');
      expect(_lineAt(tester, 'board-area-sentence-min'), isNull);
      expect(_canApply(tester), isTrue);
    });

    testWidgets('A5 the drawer OPENS on an applied area in plain digits (a grouped «1,200» would turn a deleted digit into a held «1,20»), with no line, and applies it unchanged',
        (WidgetTester tester) async {
      final _Reads reads = await _pumpApplied(tester, const BoardRanges(areaMin: 1200, areaMax: 2500000));
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      expect(_boxText(tester, 'area-min'), '1200');
      expect(_boxText(tester, 'area-max'), '2500000');
      expect(_lineAt(tester, 'board-area-sentence-min'), isNull);
      expect(_canApply(tester), isTrue);
      await tester.enterText(_key('area-min'), '120');
      await tester.pump();
      expect(_lineAt(tester, 'board-area-sentence-min'), isNull, reason: 'a digit deleted from the opened text is a number, never a mark');
      final int asked = reads.asked.length;
      await _apply(tester);
      expect(reads.asked.length, asked + 1);
      expect(reads.asked.last, const BoardRanges(areaMin: 120, areaMax: 2500000));
    });

    testWidgets('A6 an area past the ceiling is still dropped by `boardWholeNumber` (its contract is unchanged), and a stored or typed-in-the-URL value past the bound is dropped as before',
        (WidgetTester tester) async {
      expect(boardWholeNumber('10000000', BoardRanges.maxArea), 10000000);
      expect(boardWholeNumber('10000001', BoardRanges.maxArea), isNull);
      expect(boardWholeNumber('0', BoardRanges.maxArea), isNull);
      expect(boardWholeNumber('4.5', BoardRanges.maxArea), isNull);
      expect(BoardRanges.maxArea, 10000000);
      expect(BoardRanges.typed(priceMin: '100000000001', areaMax: '10000001'), BoardRanges.none);
    });
  });

  group('PFN: the old formatter stays for goods', () {
    test('`GroupedDigitsFormatter` is unchanged: it groups, reads Arabic digits, drops leading zeros and every mark (goods\' quantity box still runs on it)', () {
      TextEditingValue type(String text) => GroupedDigitsFormatter(11).formatEditUpdate(
            TextEditingValue.empty,
            TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)),
          );
      expect(type('1250000').text, '1,250,000');
      expect(type('١٢٥٠٠٠٠').text, '1,250,000');
      expect(type('0050').text, '50');
      expect(type('1,5').text, '15', reason: 'a mark is dropped: the quantity box\'s own known gap, not this batch\'s');
      expect(type('123456789012').text, '', reason: 'a 12th digit is refused (the cap is a number of digits)');
    });
  });
}
