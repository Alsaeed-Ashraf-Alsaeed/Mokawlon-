// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أضف عقارك» NEVER COVERS THE MAP SHEET'S FIRST CARD (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»; seen on emulator-5600). The
// Scaffold's floating button floats at the screen's foot, and at rest the properties map's sheet ends there: the first result card stood
// under it. The properties page now draws none in map view; the map draws its own ([PropertiesMapPage.onAdd]) at the START (the right),
// ABOVE THE SHEET AND ABOVE MAPBOX'S TWO MARKS (the marks' band: 6 over the sheet, the iOS «i»'s 44, a gap of 8), wherever the sheet rests, and it
// leaves while the sheet is above half of the map, parked where it stood at the half. That it clears the marks themselves, on Android and on
// iOS in both directions, is add_button_map_marks_test.dart's; this file holds the sheet's cards, the drag, the half and the semantics.
//
// What is held is GEOMETRY, measured from the real button and the real sheet, on three faces: the design's own 400x800, the phone's
// 1080x2400 at 2.625 (with a gesture bar and a status bar), and a 720x1600 at 2.0. The sheet is dragged by a finger to where each test
// says, and its height is READ from where its list stands, never assumed. WRONG-PICK FIXTURE: the old arrangement (the Scaffold's own
// floating button over the map page), built here by hand: its button DOES cover the first card at rest, so the check is shown to be able
// to see the fault. The map itself is a platform view a test never creates (as properties_map_filters_test): the page around it is checked.
// The test font draws every glyph a full square, and the sheet's header overflows a phone's width in it; that stripe is ignored here and the
// fit of the header comes from the render.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_map_page.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'floating_button_harness.dart' show labelsOf;
import 'no_adverts.dart';

Property _pin(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

class _Reads implements PropertiesReads {
  _Reads(this.pins);
  final List<Property> pins;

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
  }) async =>
      PropertiesPage(properties: <Property>[_pin('row')], cursor: null, exhausted: true);

  @override
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  }) async =>
      PinsResult(pins: pins, truncated: false);

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A phone's face: the physical size and density, and the status bar and gesture bar in LOGICAL pixels.
class _Face {
  const _Face(this.name, this.width, this.height, this.density, {this.statusBar = 0, this.gestureBar = 0});
  final String name;
  final double width, height, density, statusBar, gestureBar;
}

const List<_Face> _faces = <_Face>[
  _Face('the design 400x800 at 1.0', 400, 800, 1),
  _Face('the phone 1080x2400 at 2.625', 1080 / 2.625, 2400 / 2.625, 2.625, statusBar: 28, gestureBar: 24),
  _Face('a 2x phone 720x1600', 360, 800, 2, statusBar: 24, gestureBar: 24),
];

void _show(WidgetTester tester, _Face face) {
  tester.view.physicalSize = Size(face.width * face.density, face.height * face.density);
  tester.view.devicePixelRatio = face.density;
  tester.view.padding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  tester.view.viewPadding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  addTearDown(tester.view.reset);
  // The test font draws every glyph a full square: a phone's width cannot hold the sheet's header in it. Only that stripe is let through.
  final void Function(FlutterErrorDetails)? was = FlutterError.onError;
  FlutterError.onError = (FlutterErrorDetails d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    was?.call(d);
  };
  addTearDown(() => FlutterError.onError = was);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Widget _providers(PropertiesCubit properties, UsersCubit users, Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
          noAdvertsProvider(),
        ],
        child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: child)),
      ),
    );

/// The «عقارات» tab on [face], switched to the map, [pins] on it.
Future<void> _openMap(WidgetTester tester, _Face face, {int pins = 6}) async {
  _show(tester, face);
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Reads(<Property>[for (int i = 0; i < pins; i++) _pin('pin$i')]))..bind('');
  final UsersCubit users = UsersCubit();
  addTearDown(properties.close);
  addTearDown(users.close);
  await tester.pumpWidget(_providers(properties, users, const board.PropertiesPage()));
  await _settle(tester);
  await tester.tap(find.text('خريطة'));
  await _settle(tester);
  expect(_key('properties-map-view'), findsOneWidget, reason: 'CONTROL: the map is showing');
}

final Finder _sheet = find.byType(DraggableScrollableSheet);
final Finder _sheetList = find.descendant(of: _sheet, matching: find.byType(ListView));
final Finder _button = find.byType(FloatingActionButton);
final Finder _mapButton = _key('mapAddButton');

/// The sheet's top edge, read from where its list stands.
double _sheetTop(WidgetTester tester) => tester.getRect(_sheetList).top;

/// The sheet's height as a share of the map (the page's whole body).
double _fraction(WidgetTester tester, _Face face) => (face.height - _sheetTop(tester)) / face.height;

/// The sheet's rows, built or not on the screen: a card outside the viewport but inside the cache extent is offstage to `find`.
List<Finder> _cards(WidgetTester tester) {
  final Finder all = find.descendant(of: _sheet, matching: find.byType(PropertyListTile), skipOffstage: false);
  return <Finder>[for (int i = 0; i < all.evaluate().length; i++) all.at(i)];
}

/// The sheet dragged by a finger until it stands at [target] of the map, and the animations done; what the sheet stands at is READ.
Future<double> _dragTo(WidgetTester tester, _Face face, double target) async {
  final double now = _fraction(tester, face);
  await tester.drag(_sheetList.first, Offset(0, -(target - now) * face.height));
  await _settle(tester);
  return _fraction(tester, face);
}

/// The map button's own opacity (1 when the page has no such button, as the old layout: the checks then judge the Scaffold's by its place).
double _opacity(WidgetTester tester) {
  final Finder fade = find.ancestor(of: _mapButton, matching: find.byType(AnimatedOpacity));
  return fade.evaluate().isEmpty ? 1 : tester.widget<AnimatedOpacity>(fade.first).opacity;
}

void main() {
  for (final _Face face in _faces) {
    group(face.name, () {
      testWidgets('AT REST the sheet\'s first card is clear of the button, and the button stands on the sheet\'s edge at the START',
          (WidgetTester tester) async {
        await _openMap(tester, face);
        expect(_button, findsOneWidget, reason: 'one «أضف عقارك» on the map, not the Scaffold\'s and the map\'s together');
        expect(find.descendant(of: _button, matching: find.text('أضف عقارك')), findsOneWidget);
        expect(_button.hitTestable(), findsOneWidget);
        final Rect button = tester.getRect(_button);
        final List<Finder> cards = _cards(tester);
        expect(cards, isNotEmpty, reason: 'CONTROL: the sheet lists the pins');
        final Rect first = tester.getRect(cards.first);
        expect(first.height, greaterThan(60), reason: 'CONTROL: the first card is a card');
        expect(button.overlaps(first), isFalse, reason: 'the button $button covers the first card $first');
        expect(button.bottom, lessThanOrEqualTo(_sheetTop(tester)), reason: 'it stands above the sheet\'s top edge, not inside it');
        // Above the band the Mapbox marks stand in (6 of air over the sheet, the iOS «i»'s 44 and the gap of 8): which side each is on is
        // the platform's, so the button clears the tallest wherever it stands (add_button_map_marks_test.dart holds both platforms).
        expect(_sheetTop(tester) - button.bottom, greaterThanOrEqualTo(6 + 44 + 8 - 0.5), reason: 'clear of the marks\' band above the sheet');
        // At the START: the right, in Arabic.
        expect(button.right, closeTo(face.width - 16, 0.5), reason: 'at the start (the right), 16 from the edge');
        expect(_fraction(tester, face), closeTo(0.28, 0.01), reason: 'CONTROL: the sheet is at rest');
      });

      testWidgets('AT EVERY HEIGHT the sheet can rest at, no card or row of it is under the button; above half the button is gone',
          (WidgetTester tester) async {
        await _openMap(tester, face);
        // Up and down through the range: 0.12 is the sheet's least, 0.8 its most; the finger decides where it stops.
        final List<double> targets = <double>[0.45, 0.55, 0.8, 0.45, 0.3, 0.12, 0.2, 0.5 - 0.04, 0.65, 0.28];
        final Set<String> seen = <String>{};
        for (final double target in targets) {
          final double at = await _dragTo(tester, face, target);
          // A finger loses the touch slop on its first move (about 20 px), so the sheet lands a little short of where it was sent.
          expect(at, closeTo(target, 0.05), reason: 'CONTROL: the sheet is where the test put it');
          expect((at - 0.5).abs(), greaterThan(0.02), reason: 'CONTROL: the stop is not on the half, where either answer is right');
          final Rect sheetRect = Rect.fromLTRB(0, _sheetTop(tester), face.width, face.height);
          if (at <= 0.5) {
            seen.add('shown');
            final Rect button = tester.getRect(_button);
            expect(_button.hitTestable(), findsOneWidget, reason: 'at $at: the button takes the tap');
            expect(_opacity(tester), 1, reason: 'at $at: drawn');
            expect(button.overlaps(sheetRect), isFalse, reason: 'at $at: the button $button is over the sheet $sheetRect');
            for (final Finder card in _cards(tester)) {
              expect(button.overlaps(tester.getRect(card)), isFalse, reason: 'at $at: the button covers a card');
            }
            // Clear of the search row and the filters under it, which stand at the map's top.
            expect(button.top, greaterThan(tester.getRect(_key('mapFiltersButton')).bottom), reason: 'at $at: the button reaches the filters');
          } else {
            seen.add('hidden');
            expect(_button.hitTestable(), findsNothing, reason: 'at $at: above half it takes no tap: the sheet\'s own row under it does');
            expect(_opacity(tester), 0, reason: 'at $at: faded');
          }
        }
        expect(seen, <String>{'shown', 'hidden'}, reason: 'CONTROL: the walk crossed the half');
      });

      testWidgets('a screen reader finds the button while it stands, and not once it has left above half of the map', (WidgetTester tester) async {
        final SemanticsHandle handle = tester.ensureSemantics();
        await _openMap(tester, face);
        expect(labelsOf(tester, 'أضف عقارك'), greaterThan(0), reason: 'CONTROL: found at rest');
        final double high = await _dragTo(tester, face, 0.8);
        expect(high, greaterThan(0.5), reason: 'CONTROL: the sheet is above half');
        expect(_opacity(tester), 0, reason: 'CONTROL: the button has left');
        expect(labelsOf(tester, 'أضف عقارك'), 0, reason: 'a screen reader is not offered a button that is not there');
        final double low = await _dragTo(tester, face, 0.3);
        expect(low, lessThanOrEqualTo(0.5), reason: 'CONTROL: the sheet is back under half');
        expect(labelsOf(tester, 'أضف عقارك'), greaterThan(0), reason: 'and finds it again');
        handle.dispose();
      });

      testWidgets('the first moment of the leaving already takes the button out of the accessibility tree, while it is still fading',
          (WidgetTester tester) async {
        final SemanticsHandle handle = tester.ensureSemantics();
        await _openMap(tester, face);
        expect(labelsOf(tester, 'أضف عقارك'), greaterThan(0), reason: 'CONTROL: found at rest');
        final TestGesture finger = await tester.startGesture(tester.getCenter(_sheetList.first));
        bool leaving = false;
        for (int i = 0; i < 20 && !leaving; i++) {
          await finger.moveBy(const Offset(0, -20));
          await tester.pump(const Duration(milliseconds: 16));
          leaving = _fraction(tester, face) > 0.5;
        }
        expect(leaving, isTrue, reason: 'CONTROL: the sheet crossed the half');
        await tester.pump(const Duration(milliseconds: 16));
        expect(_opacity(tester), 0, reason: 'CONTROL: the button is leaving');
        expect(tester.getRect(_button).width, greaterThan(0), reason: 'CONTROL: it is still drawn, fading (the fade is 150 ms)');
        expect(labelsOf(tester, 'أضف عقارك'), 0, reason: 'a screen reader is not offered a button that is leaving');
        await finger.up();
        await _settle(tester);
        handle.dispose();
      });

      testWidgets('while the sheet is dragged the button rides on its edge, frame by frame', (WidgetTester tester) async {
        await _openMap(tester, face);
        final double offset0 = _sheetTop(tester) - tester.getRect(_button).bottom;
        expect(offset0, greaterThanOrEqualTo(6 + 44 + 8 - 0.5), reason: 'CONTROL: at rest it stands above the marks\' band');
        final TestGesture finger = await tester.startGesture(tester.getCenter(_sheetList.first));
        int rode = 0;
        for (int i = 0; i < 8; i++) {
          await finger.moveBy(const Offset(0, -20));
          await tester.pump(const Duration(milliseconds: 16));
          final double top = _sheetTop(tester);
          if (_fraction(tester, face) > 0.5) break;
          final Rect button = tester.getRect(_button);
          expect(top - button.bottom, closeTo(offset0, 0.5), reason: 'frame $i: the button keeps its place above the sheet\'s edge, not a frame behind it');
          rode++;
        }
        expect(rode, greaterThan(2), reason: 'CONTROL: the sheet moved under the finger for several frames');
        await finger.up();
        await _settle(tester);
      });

      testWidgets('ABOVE HALF the hidden button stays where it stood at the half: it never rides up over the search row and the filters (N-4)',
          (WidgetTester tester) async {
        await _openMap(tester, face);
        final double at = await _dragTo(tester, face, 0.45);
        expect(at, lessThanOrEqualTo(0.5), reason: 'CONTROL: just under half: shown');
        final Rect shown = tester.getRect(_button);
        final double high = await _dragTo(tester, face, 0.8);
        expect(high, greaterThan(0.7), reason: 'CONTROL: the sheet is tall');
        expect(_opacity(tester), 0, reason: 'CONTROL: the button has left');
        final Rect parked = tester.getRect(_button);
        expect(parked.top, greaterThan(tester.getRect(_key('mapFiltersButton')).bottom),
            reason: 'hidden, it is not over the search row and «الفلاتر» ($parked)');
        final double atTheHalf = shown.top - (0.5 - at) * face.height;
        expect(parked.top, greaterThanOrEqualTo(atTheHalf - 1), reason: 'and no higher than where it stands at the half ($atTheHalf; it stood at ${shown.top} at $at)');
        expect(parked.top, closeTo(atTheHalf, 2), reason: 'parked at the half, not elsewhere');
      });

      testWidgets('NO SHEET (the pins still loading): the button stands at the foot, above the gesture bar, as the Scaffold\'s did',
          (WidgetTester tester) async {
        _show(tester, face);
        final _Hold reads = _Hold();
        final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
        final UsersCubit users = UsersCubit();
        addTearDown(properties.close);
        addTearDown(users.close);
        await tester.pumpWidget(_providers(properties, users, const board.PropertiesPage()));
        await _settle(tester);
        await tester.tap(find.text('خريطة'));
        await _settle(tester);
        expect(_sheet, findsNothing, reason: 'CONTROL: no sheet while the pins load');
        expect(_button, findsOneWidget);
        final Rect button = tester.getRect(_button);
        expect(face.height - button.bottom, closeTo(face.gestureBar + 8 + 44 + 8, 0.5),
            reason: 'above the gesture bar, the marks\' 8 from the foot, the iOS «i»\'s 44 and the gap of 8');
        expect(_button.hitTestable(), findsOneWidget);
        reads.release();
        await _settle(tester);
        expect(_sheet, findsOneWidget, reason: 'CONTROL: the pins came');
        expect(tester.getRect(_button).bottom, lessThanOrEqualTo(_sheetTop(tester)), reason: 'and the button moved up onto the sheet');
      });

      testWidgets('the list view keeps ONE button of the Scaffold\'s, the map view ONE of the map\'s, and the way back and forth leaves none behind',
          (WidgetTester tester) async {
        await _openMap(tester, face);
        expect(_button, findsOneWidget);
        expect(_mapButton, findsOneWidget);
        await tester.tap(_key('mapListButton'));
        await _settle(tester);
        expect(_key('properties-map-view'), findsNothing);
        expect(_button, findsOneWidget, reason: 'the list\'s own');
        expect(_mapButton, findsNothing, reason: 'not the map\'s');
        expect(_key('boardAddButton'), findsOneWidget);
        await tester.tap(find.text('خريطة'));
        await _settle(tester);
        expect(_button, findsOneWidget);
        expect(_mapButton, findsOneWidget);
        expect(_key('boardAddButton'), findsNothing, reason: 'the Scaffold\'s left with the list');
      });
    });
  }

  testWidgets('the button works: a tap on the map\'s «أضف عقارك» asks the page for the composer (signed out: the sign-in line, nothing opened)',
      (WidgetTester tester) async {
    await _openMap(tester, _faces.first);
    expect(find.text('سجّل الدخول لنشر إعلان عقاري'), findsNothing, reason: 'CONTROL: nothing said before the tap');
    await tester.tap(_button);
    await tester.pump(const Duration(milliseconds: 300));
    // Signed out (no phone on the cubit), `openPropertyComposer` answers with its alert and pushes nothing: the map is still there.
    expect(find.text('سجّل الدخول لنشر إعلان عقاري'), findsOneWidget, reason: 'the tap reached openPropertyComposer');
    expect(_key('properties-map-view'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
  });

  // L16 (the C1b re-check's N-5): on a 640-high phone with the keyboard up the map is about 340 high, and the button riding a sheet
  // under half stood over «الفلاتر» (measured: keyboard 300, sheet 0.391, the button (190, 77)-(344, 133), «الفلاتر» (246, 70)-(351, 98));
  // a tap there opened the composer. It now leaves while its top would pass the top controls' bottom and a gap of 8.
  group('L16: a short map, the keyboard up: the button never stands over the search row and «الفلاتر»', () {
    const _Face short = _Face('a 640-high phone 720x1280', 360, 640, 2, statusBar: 24);
    final Finder mapView = _key('properties-map-view');
    double share(WidgetTester tester) {
      final Rect map = tester.getRect(mapView);
      return (map.bottom - _sheetTop(tester)) / map.height;
    }

    /// The sheet walked up by one finger, 8 px a frame, until [stop] says so; [each] sees every frame. Short drags would land as taps
    /// on a card (the touch slop), so the walk is one gesture.
    Future<void> walkUp(WidgetTester tester, bool Function(double share) stop, [void Function(double share)? each]) async {
      final TestGesture finger = await tester.startGesture(tester.getCenter(_sheetList.first));
      await finger.moveBy(const Offset(0, -24)); // past the touch slop
      await tester.pump(const Duration(milliseconds: 16));
      for (int i = 0; i < 80 && !stop(share(tester)); i++) {
        await finger.moveBy(const Offset(0, -8));
        await tester.pump(const Duration(milliseconds: 16));
        each?.call(share(tester));
      }
      await finger.up();
      await _settle(tester);
    }

    Future<void> downToFoot(WidgetTester tester) async {
      await tester.drag(_sheetList.first, const Offset(0, 300));
      await _settle(tester);
    }

    Future<void> keyboard(WidgetTester tester, double height) async {
      tester.view.viewInsets = FakeViewPadding(bottom: height * short.density);
      await _settle(tester);
    }

    for (final double kb in <double>[260, 300]) {
      testWidgets('keyboard $kb: walked up under half, the button is either clear of «الفلاتر» by 8 or gone, and it comes back',
          (WidgetTester tester) async {
        await _openMap(tester, short);
        await keyboard(tester, kb);
        expect(tester.getRect(mapView).height, closeTo(short.height - kb, 1), reason: 'CONTROL: the keyboard shortened the map');
        final Set<String> seen = <String>{};
        await walkUp(tester, (double at) => at > 0.48, (double at) {
          expect(at, lessThanOrEqualTo(0.5), reason: 'CONTROL: under half, where the old rule always showed it');
          final Rect filters = tester.getRect(_key('mapFiltersButton'));
          final Rect button = tester.getRect(_button);
          if (_button.hitTestable().evaluate().isNotEmpty) {
            seen.add('shown');
            expect(button.top, greaterThanOrEqualTo(filters.bottom + 8 - 0.5), reason: 'at $at: the button $button reaches «الفلاتر» $filters');
          } else {
            seen.add('gone');
            // Laid out where it would stand: the case is real, it would have been over or against the controls.
            expect(button.top, lessThan(filters.bottom + 8), reason: 'at $at: gone with room to stand ($button, $filters)');
          }
        });
        expect(seen, <String>{'shown', 'gone'}, reason: 'CONTROL: the walk met both: shown low, gone where it would reach the controls');
        await downToFoot(tester);
        expect(share(tester), lessThan(0.3), reason: 'CONTROL: the sheet is low again');
        expect(_button.hitTestable(), findsOneWidget, reason: 'it comes back once it has room');
        expect(_opacity(tester), 1);
      });
    }

    testWidgets('keyboard 300, the sheet under half where the button would cover «الفلاتر»: a tap on «الفلاتر» reaches it, not the composer',
        (WidgetTester tester) async {
      await _openMap(tester, short);
      await keyboard(tester, 300);
      // Up until the button, laid out where it would stand (shown or not), covers the middle of «الفلاتر»: the review's case.
      bool covers() => tester.getRect(_button).contains(tester.getCenter(_key('mapFiltersButton')));
      await walkUp(tester, (double at) => covers() || at > 0.48);
      expect(covers(), isTrue, reason: 'CONTROL: the button would stand over the middle of «الفلاتر»');
      expect(share(tester), lessThanOrEqualTo(0.5), reason: 'CONTROL: under half, where the old rule showed it');
      // hitTestWarningShouldBeFatal (set by _openMap): a tap whose point another widget takes fails here.
      await tester.tap(_key('mapFiltersButton'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('سجّل الدخول لنشر إعلان عقاري'), findsNothing, reason: 'the composer was asked for');
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the keyboard closed at that same height: the map is tall again and the button stands, where it stood before',
        (WidgetTester tester) async {
      await _openMap(tester, short);
      await keyboard(tester, 300);
      await walkUp(tester, (double at) => at >= 0.385);
      expect(_button.hitTestable(), findsNothing, reason: 'CONTROL: gone with the keyboard up');
      await keyboard(tester, 0);
      expect(tester.getRect(mapView).height, closeTo(short.height, 1), reason: 'CONTROL: the keyboard closed');
      expect(_button.hitTestable(), findsOneWidget, reason: 'back on a tall map');
      expect(tester.getRect(_button).top, greaterThan(tester.getRect(_key('mapFiltersButton')).bottom + 8));
    });
  });

  group('WRONG-PICK FIXTURE: the old layout, the Scaffold\'s own button over the map page', () {
    testWidgets('its button DOES cover the first card at rest (so the checks above can see the fault), on every face', (WidgetTester tester) async {
      for (final _Face face in _faces) {
        _show(tester, face);
        WidgetController.hitTestWarningShouldBeFatal = true;
        final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Reads(<Property>[for (int i = 0; i < 6; i++) _pin('pin$i')]))..bind('');
        final UsersCubit users = UsersCubit();
        await tester.pumpWidget(_providers(
          properties,
          users,
          Scaffold(
            floatingActionButton: FloatingActionButton.extended(onPressed: () {}, label: const Text('أضف عقارك'), icon: const Icon(Icons.add_home_work_outlined)),
            body: PropertiesMapPage(onShowList: () {}),
          ),
        ));
        await _settle(tester);
        final Rect button = tester.getRect(_button);
        final Rect first = tester.getRect(_cards(tester).first);
        expect(button.overlaps(first), isTrue, reason: '${face.name}: the old button $button over the first card $first');
        await tester.pumpWidget(const SizedBox.shrink());
        await properties.close();
        await users.close();
        WidgetController.hitTestWarningShouldBeFatal = false;
      }
    });
  });
}

/// The pins' read held until [release]: the map is loading, with no sheet.
class _Hold extends _Reads {
  _Hold() : super(<Property>[_pin('pin0'), _pin('pin1')]);
  bool _open = false;
  final List<void Function()> _waiting = <void Function()>[];

  void release() {
    _open = true;
    for (final void Function() w in _waiting) {
      w();
    }
    _waiting.clear();
  }

  @override
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  }) async {
    if (!_open) {
      final Completer<void> c = Completer<void>();
      _waiting.add(c.complete);
      await c.future;
    }
    return PinsResult(pins: pins, truncated: false);
  }
}
