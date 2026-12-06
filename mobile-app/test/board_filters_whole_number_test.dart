// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY BOARD'S FILTER BOXES DRAW THEIR WHOLE CEILING AT THE PHONE'S LARGE TEXT (pathwalk BOARD-NUM-FIT, the twin of goods E13's market drawer). A text
// box scrolls and never overflows, so a number wider than its box was cut without a sign: the price boxes cut «100,000,000,000» from text ×1.3 on both phones,
// the area boxes «10,000,000» at ×2.0 (goods E13's probes, `goods/catalogue/e13-build/probes-R.out`). Now each box sizes its digits from its WIDEST LEGAL
// text: the price box's is the ceiling grouped by «,» (K1 writes every text it reads with «,»); the area box keeps the mark the person typed, so its widest is
// the ceiling grouped by whichever mark the shared reader takes draws widest («10٬000٬000» in the repo's face).
//
// Driven through the REAL drawer, at two phones (411 dp at 2.625, the Pixel; 360x800 at 2.0) and the user's text at ×1.0, ×1.3, ×1.5, ×2.0 and back to ×1.0,
// as a user who changes the text size with the drawer open. What is asserted is what the LIVE field draws: its `RenderEditable`'s scroll extent is 0, the
// text fits the width the field really gives it, at ×1.0 the digits keep the design size 13.r, and never go below the size ×1.0 draws. Where the digits
// shrink, the CONTROL: at the design size the widest text would be cut. The legal texts are LITERALS (the marks spelled as escapes); the drawer's own reader
// proves each legal by naming nothing under its box. Drawn in the repo's face (`assets/fonts/font.ttf` as Roboto), as goods' number_box_whole_value_test.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderEditable;
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/board_filters.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart';

/// A phone: its name, its size in dp, its pixel ratio, and what `.r` is on it against the app's 400x800 design.
typedef _Phone = ({String name, Size size, double dpr, double r});

const List<_Phone> _phones = <_Phone>[
  (name: '411 dp (Pixel)', size: Size(1080 / 2.625, 2400 / 2.625), dpr: 2.625, r: (1080 / 2.625) / 400),
  (name: '360x800', size: Size(360, 800), dpr: 2.0, r: 0.9),
];

/// The user's text sizes, in the order a user changes them with the drawer open: up, and back to ×1.0.
const List<double> _scales = <double>[1.0, 1.3, 1.5, 2.0, 1.0];

/// The board's price ceiling as the price box writes it.
const String _priceCeiling = '100,000,000,000';

/// The area ceiling under every grouping the shared reader takes as clean, as a keyboard or a copied number writes it: the comma, the Arabic thousands
/// mark, the Arabic comma, a space, a no-break space, a narrow no-break space.
const List<String> _areaSpellings = <String>[
  '10,000,000',
  '10\u066C000\u066C000',
  '10\u060C000\u060C000',
  '10 000 000',
  '10\u00A0000\u00A0000',
  '10\u202F000\u202F000',
];

/// The widest of [_areaSpellings] in the repo's face: the box must hold it whole, and no more than it.
const String _areaWidest = '10\u066C000\u066C000';

Future<void> _fonts() async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
}

Future<void> _scale(WidgetTester tester, double scale) async {
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  await tester.pumpAndSettle();
}

Finder _k(String k) => find.byKey(ValueKey<String>(k));

/// What the live field draws: the size of its digits, how wide its text is (laid out from the field's own span and scale), the width it gives its text
/// (its width less the caret), and how far it can scroll.
typedef _Live = ({double fontSize, double text, double room, double maxScroll, double offset});

_Live _live(WidgetTester tester, Finder field) {
  final EditableTextState state = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText)));
  final RenderEditable re = state.renderEditable;
  final TextPainter tp = TextPainter(text: re.text, textDirection: TextDirection.ltr, textScaler: re.textScaler)..layout();
  final double text = tp.width;
  tp.dispose();
  return (fontSize: state.widget.style.fontSize!, text: text, room: re.size.width - 1 - re.cursorWidth, maxScroll: re.maxScrollExtent, offset: re.offset.pixels);
}

/// How wide [text] would be in the field at [fontSize], everything else as it is drawn now.
double _widthAt(WidgetTester tester, Finder field, String text, double fontSize) {
  final RenderEditable re = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText))).renderEditable;
  final TextSpan span = re.text! as TextSpan;
  final TextPainter tp = TextPainter(
    text: TextSpan(text: text, style: span.style!.copyWith(fontSize: fontSize)),
    textDirection: TextDirection.ltr,
    textScaler: re.textScaler,
  )..layout();
  final double w = tp.width;
  tp.dispose();
  return w;
}

/// [text] with every digit written as the face's widest digit, measured here in the field's own style: the widest text of its shape.
String _widestShape(WidgetTester tester, Finder field, String text) {
  String widest = '0';
  double most = -1;
  for (final String d in '0123456789'.split('')) {
    final double w = _widthAt(tester, field, d, 13);
    if (w > most) {
      most = w;
      widest = d;
    }
  }
  return text.replaceAll(RegExp('[0-9]'), widest);
}

/// The text the field holds is drawn whole: nothing scrolled out of sight, the text inside the width the field gives it, and so is the widest text of its
/// shape; the design size at ×1.0, never above it, never below the size the user's scale draws ([base] / scale). Where the digits are smaller than [base]
/// and [tight] (the box's widest legal text): the CONTROL, at [base] that text is wider than the field, and the digits shrank no more than it needs (under
/// 1 px left). Returns the digits' size.
double _expectWhole(WidgetTester tester, Finder field, {required double base, required double scale, required String where, required bool tight}) {
  final _Live live = _live(tester, field);
  final String at = '$where at text ×$scale';
  expect(live.maxScroll, 0, reason: '$at: the field can scroll ${live.maxScroll} px: part of its text is out of sight');
  expect(live.offset, 0, reason: '$at: the field is scrolled');
  expect(live.text, lessThanOrEqualTo(live.room), reason: '$at: the text (${live.text}) is wider than its room (${live.room})');
  if (scale == 1.0) expect(live.fontSize, base, reason: '$at: a phone at ×1.0 draws the design size, exactly as before');
  expect(live.fontSize, lessThanOrEqualTo(base), reason: '$at: never above the design size');
  expect(live.fontSize, greaterThanOrEqualTo(base / scale - 1e-9), reason: '$at: never below the design size the user\'s scale draws');
  final String held = tester.widget<TextField>(field).controller!.text;
  final String widest = _widestShape(tester, field, held);
  expect(_widthAt(tester, field, widest, live.fontSize), lessThanOrEqualTo(live.room), reason: '$at: the widest text of this shape «$widest» does not fit');
  if (tight && live.fontSize < base) {
    expect(_widthAt(tester, field, widest, base), greaterThan(live.room), reason: '$at: CONTROL: at the design size the widest text would be cut, or the box shrank for nothing');
    final double left = live.room - _widthAt(tester, field, widest, live.fontSize);
    expect(left, lessThan(1.0), reason: '$at: the digits shrank more than the box needs ($left px left): the room is misjudged');
  }
  return live.fontSize;
}

/// The drawer opened over a board of sales, on [phone], in the repo's face.
Future<void> _openDrawer(WidgetTester tester, _Phone phone) async {
  await _fonts();
  tester.view
    ..physicalSize = phone.size * phone.dpr
    ..devicePixelRatio = phone.dpr;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(
          builder: (BuildContext ctx) => Scaffold(
            body: Center(
              child: ElevatedButton(
                key: const ValueKey<String>('open'),
                onPressed: () => showBoardFiltersSheet(ctx, initial: const BoardFilters(offerGroup: PropertyOfferGroup.sale)),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(_k('open'));
  await tester.pumpAndSettle();
}

/// The box [key] brought on screen: from the drawer's top, scrolled down to it (the drawer is a lazy list, and a text size change moves its rows).
Future<void> _show(WidgetTester tester, String key) async {
  final Finder body = find.descendant(of: _k('boardFiltersBody'), matching: find.byType(Scrollable)).first;
  tester.state<ScrollableState>(body).position.jumpTo(0);
  await tester.pumpAndSettle();
  await tester.scrollUntilVisible(_k(key), 150, scrollable: body);
  await tester.pumpAndSettle();
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  for (final _Phone phone in _phones) {
    group('on ${phone.name}', () {
      testWidgets('THE PRICE BOXES draw «100,000,000,000» whole at every text size (they were cut from ×1.3)', (WidgetTester tester) async {
        await _openDrawer(tester, phone);
        await _show(tester, 'price-min');
        await tester.enterText(_k('price-min'), _priceCeiling);
        await tester.enterText(_k('price-max'), _priceCeiling);
        await tester.pumpAndSettle();
        expect(_k('board-price-sentence-min'), findsNothing, reason: 'the ceiling is a legal price: nothing named under «من»');
        expect(_k('board-price-sentence-max'), findsNothing, reason: 'nothing named under «إلى»');
        FocusManager.instance.primaryFocus?.unfocus();
        final List<double> shrankAt = <double>[];
        for (final double scale in _scales) {
          await _scale(tester, scale);
          for (final String id in <String>['price-min', 'price-max']) {
            // A larger text grows the rows above the box: it is brought back on screen (the drawer is a lazy list).
            await _show(tester, id);
            expect(tester.widget<TextField>(_k(id)).controller!.text, _priceCeiling);
            if (_expectWhole(tester, _k(id), base: 13 * phone.r, scale: scale, where: 'board $id', tight: true) < 13 * phone.r) shrankAt.add(scale);
          }
        }
        expect(shrankAt, containsAll(<double>[1.5, 2.0]), reason: 'the price box shrinks where the ceiling was cut');
        expect(shrankAt, isNot(contains(1.0)), reason: 'never at ×1.0');
      });

      testWidgets('THE AREA BOXES draw «10,000,000» whole at every text size under every grouping mark the reader takes (cut at ×2.0); the size never follows what is typed', (WidgetTester tester) async {
        await _openDrawer(tester, phone);
        await _show(tester, 'area-min');
        final Map<double, Set<double>> sizes = <double, Set<double>>{};
        final List<double> shrankAt = <double>[];
        for (final String spelling in _areaSpellings) {
          await _scale(tester, 1.0);
          await _show(tester, 'area-min');
          await tester.enterText(_k('area-min'), spelling);
          await tester.enterText(_k('area-max'), spelling);
          await tester.pumpAndSettle();
          expect(tester.widget<TextField>(_k('area-min')).controller!.text, spelling, reason: 'the box keeps the mark as typed');
          expect(_k('board-area-sentence-min'), findsNothing, reason: '«$spelling» is a legal area: nothing named under «من»');
          expect(_k('board-area-sentence-max'), findsNothing, reason: '«$spelling»: nothing named under «إلى»');
          FocusManager.instance.primaryFocus?.unfocus();
          for (final double scale in _scales) {
            await _scale(tester, scale);
            for (final String id in <String>['area-min', 'area-max']) {
              await _show(tester, id);
              final double size = _expectWhole(tester, _k(id), base: 13 * phone.r, scale: scale, where: 'board $id «$spelling»', tight: spelling == _areaWidest);
              (sizes[scale] ??= <double>{}).add(size);
              if (spelling == _areaWidest && size < 13 * phone.r) shrankAt.add(scale);
            }
          }
        }
        for (final MapEntry<double, Set<double>> e in sizes.entries) {
          expect(e.value.length, 1, reason: 'at text ×${e.key} the digits\' size followed what was typed: ${e.value}');
        }
        expect(shrankAt, contains(2.0), reason: 'the area box shrinks where the ceiling was cut');
        expect(shrankAt, isNot(contains(1.0)), reason: 'never at ×1.0');
      });
    });
  }

  testWidgets('CONTROL OF THE FACE: of the six spellings, «10٬000٬000» is the widest in the repo\'s face, and wider than «10,000,000» by more than the 1 px a fit leaves', (WidgetTester tester) async {
    await _fonts();
    double width(String text) {
      final TextPainter tp = TextPainter(text: TextSpan(text: text, style: const TextStyle(fontFamily: 'Roboto', fontSize: 13)), textDirection: TextDirection.ltr)..layout();
      final double w = tp.width;
      tp.dispose();
      return w;
    }

    for (final String s in _areaSpellings) {
      expect(width(s), lessThanOrEqualTo(width(_areaWidest)), reason: '«$s» is wider than «$_areaWidest»: the rows above test the wrong spelling tightly');
    }
    expect(width(_areaWidest) - width('10,000,000'), greaterThan(2.0), reason: 'a box fitted to «10,000,000» alone would cut «$_areaWidest» at ×2.0');
  });
}
