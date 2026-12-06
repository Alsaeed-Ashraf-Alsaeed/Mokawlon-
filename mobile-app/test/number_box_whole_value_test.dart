// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A NUMBER BOX SHOWS ITS WHOLE LEGAL VALUE AT THE PHONE'S LARGE TEXT (goods E13, DECISIONS R97; PLAN-E13 §0). A box scrolls and never overflows, so a number
// wider than its box was cut without a sign: at text ×2.0 the goods price «100000000000» drew «100000000», and at ×1.5 the market box, typed and left, drew
// «0,000,000,000». Seven goods boxes were cut at ×2.0 and the market's two already at ×1.3. Now each box sizes its digits from its WIDEST LEGAL text, so the
// whole of every legal value is drawn: the market price («100,000,000,000»), the goods price («100,000,000,000.00»), the goods quantity and minimum order
// («99,999,999,999.000»), the project budget («100,000,000»).
//
// Driven through the REAL screens, at two phones (411 dp at 2.625, the Pixel; 360x800 at 2.0; the goods form at the 400-dp design both of them scale to their
// width) and the user's text at ×1.0, ×1.3, ×1.5, ×2.0 and back to ×1.0, as a user who changes the text size with the form open. What is asserted is what the LIVE field draws: its `RenderEditable`'s scroll extent is 0 (nothing is
// scrolled out of sight), the text's width fits the width the field really gives it, at ×1.0 the digits keep their design size (every phone at ×1.0 draws
// what it always drew), and they never go below the design size. The control of each cell where the box shrinks: at its design size the same text is wider
// than the box (the cut the fix removes). The legal texts are LITERALS; the box's own reader proves each legal by naming nothing under it.
// Drawn in the repo's face (`assets/fonts/font.ttf` as Roboto), not the phone's: the phone's faces are PLAN-E13's probe tables (`goods/catalogue/plan-e13/`).
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078 through goods_form_harness.dart, +966500000001).
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderEditable;
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/listings/market_filters.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/marketplace/market_filters_sheet.dart';
import 'package:real_state/ui/widgets/number_box_fit.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

/// A phone: its name, its size in dp, its pixel ratio, and what `.r` is on it against the app's 400x800 design.
typedef _Phone = ({String name, Size size, double dpr, double r});

const List<_Phone> _phones = <_Phone>[
  (name: '411 dp (Pixel)', size: Size(1080 / 2.625, 2400 / 2.625), dpr: 2.625, r: (1080 / 2.625) / 400),
  (name: '360x800', size: Size(360, 800), dpr: 2.0, r: 0.9),
];

/// The user's text sizes, in the order a user changes them with the screen open: up, and back to ×1.0.
const List<double> _scales = <double>[1.0, 1.3, 1.5, 2.0, 1.0];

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

/// The field's text with every digit written as the face's widest digit: the widest text of its shape, which the box must hold whole for every value of
/// that shape to be. Measured here, digit by digit, in the field's own style. (In this face «1» is 6.1 px at 17 and «0» 11.1: a box that held only the
/// typed «100,000,000,000» would cut «199,999,999,999»'s width class; Roboto's digits are one width, where the two texts are equally wide.)
String _widestShape(WidgetTester tester, Finder field) {
  final RenderEditable re = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText))).renderEditable;
  final String text = (re.text! as TextSpan).toPlainText();
  String widest = '0';
  double most = -1;
  for (final String d in '0123456789'.split('')) {
    final double w = _widthAt(tester, field, d, 17);
    if (w > most) {
      most = w;
      widest = d;
    }
  }
  return text.replaceAll(RegExp('[0-9]'), widest);
}

/// The whole text is drawn: nothing scrolled out of sight, the text inside the width the field gives it; the design size at ×1.0, never above it, never
/// below the design size the user's scale draws ([base] / scale). Where the digits are smaller than [base], the CONTROL: at [base] the same text is wider than
/// the field (the cut this removes). Returns whether the box shrank.
bool _expectWhole(WidgetTester tester, Finder field, {required double base, required double scale, required String where}) {
  final _Live live = _live(tester, field);
  final String at = '$where at text ×$scale';
  expect(live.maxScroll, 0, reason: '$at: the field can scroll ${live.maxScroll} px: part of its text is out of sight');
  expect(live.offset, 0, reason: '$at: the field is scrolled');
  expect(live.text, lessThanOrEqualTo(live.room), reason: '$at: the text (${live.text}) is wider than its room (${live.room})');
  if (scale == 1.0) expect(live.fontSize, base, reason: '$at: a phone at ×1.0 draws the design size, exactly as before');
  expect(live.fontSize, lessThanOrEqualTo(base), reason: '$at: never above the design size');
  expect(live.fontSize, greaterThanOrEqualTo(base / scale - 1e-9), reason: '$at: never below the design size the user\'s scale draws');
  final String widest = _widestShape(tester, field);
  expect(_widthAt(tester, field, widest, live.fontSize), lessThanOrEqualTo(live.room), reason: '$at: the widest text of this shape «$widest» does not fit');
  final bool shrank = live.fontSize < base;
  if (shrank) {
    expect(_widthAt(tester, field, widest, base), greaterThan(live.room), reason: '$at: CONTROL: at the design size the widest text of the shape would be cut, or the box shrank for nothing');
    final double left = live.room - _widthAt(tester, field, widest, live.fontSize);
    expect(left, lessThan(1.0), reason: '$at: the digits shrank more than the box needs ($left px left): the room is misjudged');
  }
  return shrank;
}

/// A text scale that grows a large size by less than a small one, as Android 14's does: ×1.6 up to size 10, then 1.1 px a size step after it (×1.39 at 17).
class _Flattening extends TextScaler {
  const _Flattening();

  @override
  double scale(double fontSize) => fontSize <= 10 ? fontSize * 1.6 : 16 + (fontSize - 10) * 1.1;

  @override
  double get textScaleFactor => 1.6;
}

// ---------------------------------------------------------------- the project form

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';

String _projectDraft() => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': '',
      'budgetMax': '',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تجديد حمامين في شقة مسكونة بحي الملقا',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

Finder _budget(String hint) => find.descendant(
      of: find.byWidgetPredicate((Widget w) => w is CustomField && w.hint == hint, description: 'the budget box «$hint»'),
      matching: find.byType(TextField),
    );

// ---------------------------------------------------------------- the market drawer

Finder _k(String k) => find.byKey(ValueKey<String>(k));

void main() {
  final GoodsFormSession session = GoodsFormSession();
  final String? wasPhone = userPhone;
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() {
    session.restore();
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  for (final _Phone phone in _phones) {
    group('on ${phone.name}', () {
      testWidgets('THE MARKET DRAWER\'S PRICE BOXES draw «100,000,000,000» whole at every text size (they were cut from ×1.3)', (WidgetTester tester) async {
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
                      onPressed: () => showMarketFiltersSheet(ctx, initial: const MarketFilters(offerGroup: ListingOfferGroup.sale)),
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
        final Finder body = find.descendant(of: _k('marketFiltersBody'), matching: find.byType(Scrollable)).first;
        await tester.scrollUntilVisible(_k('price-min'), 150, scrollable: body);
        await tester.enterText(_k('price-min'), '100,000,000,000');
        await tester.enterText(_k('price-max'), '100,000,000,000');
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('market-price-sentence-min')), findsNothing, reason: 'the ceiling is a legal price: nothing named under «من»');
        expect(find.byKey(const ValueKey<String>('market-price-sentence-max')), findsNothing, reason: 'nothing named under «إلى»');
        FocusManager.instance.primaryFocus?.unfocus();
        final List<double> shrankAt = <double>[];
        for (final double scale in _scales) {
          await _scale(tester, scale);
          for (final String id in <String>['price-min', 'price-max']) {
            expect(tester.widget<TextField>(_k(id)).controller!.text, '100,000,000,000');
            if (_expectWhole(tester, _k(id), base: 13 * phone.r, scale: scale, where: 'market $id')) shrankAt.add(scale);
          }
        }
        expect(shrankAt, containsAll(<double>[1.5, 2.0]), reason: 'the market box shrinks where the ceiling was cut (the plan measured a cut from ×1.3 in the phone\'s face)');
        expect(shrankAt, isNot(contains(1.0)), reason: 'never at ×1.0');
      });

      testWidgets('THE PROJECT FORM\'S BUDGET BOXES draw «100,000,000» whole at every text size (cut at ×2.0)', (WidgetTester tester) async {
        await _fonts();
        userPhone = _phone;
        SharedPreferences.setMockInitialValues(<String, Object>{_draftKey: _projectDraft()});
        tester.view
          ..physicalSize = phone.size * phone.dpr
          ..devicePixelRatio = phone.dpr;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final UsersCubit users = UsersCubit();
        addTearDown(users.close);
        final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(textDirection: TextDirection.rtl, child: RequestFormPage(cubit: users, user: user)),
          ),
        ));
        await tester.pumpAndSettle();
        for (int step = 1; step < 5; step++) {
          await tester.tap(find.text('التالي'));
          await tester.pumpAndSettle();
          expect(find.textContaining('الخطوة ${step + 1} من 6'), findsWidgets, reason: 'step ${step + 1} not reached');
        }
        for (final String hint in <String>['من', 'إلى']) {
          await tester.ensureVisible(_budget(hint));
          await tester.pump();
          await tester.enterText(_budget(hint), '100,000,000');
          await tester.pump();
        }
        FocusManager.instance.primaryFocus?.unfocus();
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('request-error-budget')), findsNothing, reason: 'the ceiling is a legal budget: the frame names nothing');
        final List<double> shrankAt = <double>[];
        for (final double scale in _scales) {
          await _scale(tester, scale);
          for (final String hint in <String>['من', 'إلى']) {
            await tester.ensureVisible(_budget(hint));
            await tester.pumpAndSettle();
            expect(tester.widget<TextField>(_budget(hint)).controller!.text, '100,000,000');
            if (_expectWhole(tester, _budget(hint), base: 17 * phone.r, scale: scale, where: 'budget «$hint»')) shrankAt.add(scale);
          }
        }
        expect(shrankAt, contains(2.0), reason: 'at ×2.0 the budget ceiling would be cut at the design size (the plan measured +36 to +39 px)');
      });
    });
  }

    testWidgets('ON EVERY PHONE THE GOODS FORM\'S PRICE, QUANTITY AND MINIMUM ORDER draw their ceilings whole under the widest pill «ريال / متر مكعب» (cut at ×2.0)', (WidgetTester tester) async {
      await _fonts();
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await openGoodsForm(
        tester,
        draft: stepTwoDraft('readyMixConcrete', ListingOfferType.sale, extra: <String, dynamic>{'unit': 'متر مكعب', 'quantity': ''}),
        // Both phones draw the form as the 400-dp design scaled to their width (`.r` is `.w` on each: 1.029 and 0.9), so the 400-dp design IS their geometry; the
      // harness draws the design at the view's own size, so the view is the design.
      screen: const Size(400, 800 / 0.9),
        openOnStep: 2,
      );
      expect(pillIn(tester, 'goods-price'), 'ريال / متر مكعب', reason: 'the widest pill of the goods price is in play');
      expect(pillIn(tester, 'goods-quantity'), 'متر مكعب');
      const Map<String, String> ceilings = <String, String>{
        'goods-quantity': '99,999,999,999.000',
        'goods-min-order': '99,999,999,999.000',
        'goods-price': '100,000,000,000.00',
      };
      for (final MapEntry<String, String> c in ceilings.entries) {
        await bringIntoView(tester, fieldIn(c.key));
        await typeInto(tester, c.key, c.value);
        expect(textOf(tester, c.key), c.value, reason: 'the box keeps the ceiling as typed');
      }
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      for (final String id in <String>['quantity', 'minOrder', 'price']) {
        expect(find.byKey(ValueKey<String>('goods-marks-$id'), skipOffstage: false), findsNothing, reason: 'the ceiling of «$id» is legal: the box names nothing');
        expect(find.byKey(ValueKey<String>('goods-whole-$id'), skipOffstage: false), findsNothing);
      }
      final Set<String> shrank = <String>{};
      for (final double scale in _scales) {
        await _scale(tester, scale);
        for (final String key in ceilings.keys) {
          // From the top each time: the step's list is lazy and a box above the screen is not built.
          tester.state<ScrollableState>(find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first).position.jumpTo(0);
          await tester.pumpAndSettle();
          await bringIntoView(tester, fieldIn(key));
          // The harness draws the design at the view's own size: `.r` is 1, the design size 17.
          if (_expectWhole(tester, fieldIn(key), base: 17, scale: scale, where: key) && scale == 2.0) shrank.add(key);
        }
      }
      expect(shrank, ceilings.keys.toSet(), reason: 'at ×2.0 every one of the three would be cut at its design size (the plan measured all three cut)');
    });

  group('the shared CustomField (what every other form draws is unchanged)', () {
    Future<void> host(WidgetTester tester, CustomField field, double scale) async {
      await _fonts();
      tester.view
        ..physicalSize = const Size(400 * 2, 800 * 2)
        ..devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: Center(child: field))),
        ),
      ));
      await tester.pumpAndSettle();
    }

    CustomField box(TextEditingController c, {String? wholeText}) => CustomField(
          controller: c,
          hint: 'مثال: 900',
          onTap: () {},
          // The goods box's width on a 400 dp phone; the widest pill at ×2.0 takes 162 px of it in this face.
          width: 360,
          height: 52,
          pill: 'ريال / متر مكعب',
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          wholeText: wholeText,
        );

    testWidgets('WITHOUT `wholeText` the field is what it always was: no sizing in its tree, its digits at 17.r at text ×2.0, and the ceiling is CUT (the control)', (WidgetTester tester) async {
      final TextEditingController c = TextEditingController(text: '100,000,000,000.00');
      await host(tester, box(c), 2.0);
      expect(find.byType(NumberBoxFit), findsNothing);
      expect(find.descendant(of: find.byType(CustomField), matching: find.byType(LayoutBuilder)), findsNothing, reason: 'no layout reading added to the forms that do not ask');
      final _Live live = _live(tester, find.byType(TextField));
      expect(live.fontSize, 17, reason: 'the design size, at any text scale');
      expect(live.maxScroll, greaterThan(0), reason: 'CONTROL: the ceiling does not fit the unsized field at ×2.0');
    });

    testWidgets('WITH `wholeText` the same field at the same text ×2.0 draws the ceiling whole', (WidgetTester tester) async {
      final TextEditingController c = TextEditingController(text: '100,000,000,000.00');
      await host(tester, box(c, wholeText: '100,000,000,000.00'), 2.0);
      expect(find.byType(NumberBoxFit), findsOneWidget);
      expect(_expectWhole(tester, find.byType(TextField), base: 17, scale: 2.0, where: 'the shared field'), isTrue);
    });

    testWidgets('A NON-LINEAR TEXT SCALE (Android 14 grows a large size by less than a small one): the digits still shrink just enough, and draw no smaller than ×1.0 does', (WidgetTester tester) async {
      await _fonts();
      tester.view
        ..physicalSize = const Size(400 * 2, 800 * 2)
        ..devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: const _Flattening()), child: child!),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(body: Center(child: box(TextEditingController(text: '100,000,000,000.00'), wholeText: '100,000,000,000.00'))),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      final Finder field = find.byType(TextField);
      final _Live live = _live(tester, field);
      final RenderEditable re = tester.state<EditableTextState>(find.byType(EditableText)).renderEditable;
      expect(live.maxScroll, 0, reason: 'the whole ceiling is drawn');
      expect(live.fontSize, lessThan(17), reason: 'at this scale the design size would cut it');
      expect(re.textScaler.scale(live.fontSize), greaterThanOrEqualTo(17), reason: 'drawn no smaller than a phone at ×1.0 draws it');
      final String widest = _widestShape(tester, field);
      expect(_widthAt(tester, field, widest, 17), greaterThan(live.room), reason: 'CONTROL: cut at the design size');
      expect(live.room - _widthAt(tester, field, widest, live.fontSize), inInclusiveRange(0, 1.0), reason: 'just enough: within 1 px of the room');
    });

    testWidgets('WHERE NOT EVEN ×1.0\'S SIZE FITS (a box narrower than any goods box), the digits stay at the size ×1.0 draws and the box scrolls, as it always did (R97 Q3: never smaller)', (WidgetTester tester) async {
      // 340 wide: the widest pill at ×2.0 leaves the text 161.65 px, and the widest text of the ceiling's shape is 170.74 at ×1.0's size in this face.
      await host(
        tester,
        CustomField(
          controller: TextEditingController(text: '100,000,000,000.00'),
          hint: 'مثال: 900',
          onTap: () {},
          width: 340,
          height: 52,
          pill: 'ريال / متر مكعب',
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          wholeText: '100,000,000,000.00',
        ),
        2.0,
      );
      final _Live live = _live(tester, find.byType(TextField));
      expect(live.fontSize, 8.5, reason: 'the floor: 17 at ×2.0 is drawn at 17, what ×1.0 draws, and no smaller');
      expect(live.maxScroll, greaterThan(0), reason: 'the floor does not fit here: the box scrolls (the plan\'s accepted limit)');
    });

    test('A BOX SIZED FOR ITS WHOLE TEXT TAKES NO ICON AND NO PREFIX TEXT: its room does not count them', () {
      expect(() => CustomField(controller: TextEditingController(), hint: '', onTap: () {}, wholeText: '1', icon: const Icon(Icons.search)), throwsAssertionError);
      expect(() => CustomField(controller: TextEditingController(), hint: '', onTap: () {}, wholeText: '1', perText: 'ريال'), throwsAssertionError);
    });
  });
}
