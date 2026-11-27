// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MAP'S «أضف عقارك» STANDS CLEAR OF BOTH MAPBOX MARKS, ON EVERY PLATFORM (the review of C1b, 27 Nov 2026, H-1; the lead's pick (a): lift it
// above both marks with no platform branch). The first build put the button at the START, 16 above the sheet, on the premise that the wordmark
// and the «i» stand at the left. That is Android's layout only. We set margins and never a position, so iOS' defaults stand (MapboxMaps 11.30.0,
// mapbox_maps_flutter 2.30.0): the wordmark `.bottomLeading` (85 x 21), the «i» `.bottomTrailing` (a 44 x 44 box that takes the touch over all of
// it), with the plugin's `OrnamentMargins` handing the SDK (left, bottom) to the first and (RIGHT, bottom) to the second, so the «i» stands 8 from
// the trailing edge whatever `attributionLeft` says. Leading and trailing follow UIKit's direction, not Flutter's: on an iPhone in English the
// «i» is at the RIGHT, where the button stands; on an iPhone in Arabic the wordmark is at the RIGHT, and the «i» at the left.
//
// A platform view is no widget a test can see, so what is held is GEOMETRY: the marks' rectangles are built from the SDKs' real values (the
// sizes from the AARs and the Swift sources, the sides from the plugin's mapping, iOS' bottom margin taken from the safe area's bottom) and from
// the margin the page really GAVE the map (`debugOrnamentLift`); the button is the real one. The button's rect must intersect neither mark, on
// the Android layout, the iOS layout in English (LTR) and the iOS layout in Arabic (RTL), at 1080x2400 @2.625 and at 720x1600 @2, with the map
// reaching the screen's foot (a pushed board: the home indicator's inset sits under the marks) and above a bottom bar (the «عقارات» tab), with
// the sheet at rest, dragged low, dragged to just under half, and with no sheet (the pins loading).
// WRONG-PICK FIXTURE: the reviewer's iOS geometry, the first build's button (16 above the sheet): it DOES cover the «i» (English) or the
// wordmark (Arabic), and that is what the check is shown to see; on Android it did not.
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
import 'package:real_state/ui/widgets/properties/map_ornaments.dart';
import 'no_adverts.dart';

Property _pin(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

class _Reads implements PropertiesReads {
  _Reads({this.hold = false});

  /// The pins' read waits for [release]: the map is loading, with no sheet.
  final bool hold;
  final Completer<void> _gate = Completer<void>();
  void release() => _gate.complete();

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
  }) async {
    if (hold) await _gate.future;
    return PinsResult(pins: <Property>[for (int i = 0; i < 6; i++) _pin('pin$i')], truncated: false);
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Face {
  const _Face(this.name, this.width, this.height, this.density, {required this.statusBar, required this.gestureBar});
  final String name;
  final double width, height, density, statusBar, gestureBar;
}

const List<_Face> _faces = <_Face>[
  _Face('phone 1080x2400 at 2.625', 1080 / 2.625, 2400 / 2.625, 2.625, statusBar: 28, gestureBar: 24),
  _Face('2x phone 720x1600', 360, 800, 2, statusBar: 24, gestureBar: 24),
];

/// The layouts the marks come in. [safeBottom] is what UIKit's safe area gives the iOS marks under them.
typedef _Layout = ({String name, bool ios, bool rtl});
const List<_Layout> _layouts = <_Layout>[
  (name: 'Android (both marks at the left)', ios: false, rtl: false),
  (name: 'iOS in English (wordmark left, «i» right)', ios: true, rtl: false),
  (name: 'iOS in Arabic (wordmark RIGHT, «i» left)', ios: true, rtl: true),
];

/// Where the marks stand, from the SDKs: LITERAL sizes (85 x 21 wordmark: iOS `LogoView.defaultRegularSize` and Android's `mapbox_logo_icon`; the iOS
/// «i» 44 x 44: `InfoButtonOrnament.swift`; Android's «i» a 21 x 21 vector, taken as a 24 box) and LITERAL sides and margins, never the app's own
/// constants for them, so a change to the app's numbers cannot move the marks with it. What the page passed the map is read from the page.
/// [mapBottom] is the map's own bottom edge, [lift] the bottom margin the page gave the map for them (logical pixels), [safeBottom] the safe
/// area's bottom inset under an iOS map (0 above a bottom bar).
Map<String, Rect> _marks(_Layout l, {required double width, required double mapBottom, required double lift, required double safeBottom}) {
  if (!l.ios) {
    // Android: both at the bottom START (the left: no android:supportsRtl), margins from the map's own bottom edge; the wordmark at the
    // `logoLeft` we passed (8) and the «i» at the `attributionLeft` we passed (92).
    final double bottom = mapBottom - lift;
    return <String, Rect>{
      'wordmark': Rect.fromLTWH(8, bottom - 21, 85, 21),
      '«i»': Rect.fromLTWH(92, bottom - 24, 24, 24),
    };
  }
  // iOS: the margin is from the safe area's bottom; the wordmark `.bottomLeading` takes (left = the 8 we passed, bottom), the «i»
  // `.bottomTrailing` takes (RIGHT = the SDK's default 8, bottom), 44 x 44. Leading is the right in Arabic.
  final double bottom = mapBottom - safeBottom - lift;
  final Rect wordmark = l.rtl ? Rect.fromLTWH(width - 8 - 85, bottom - 21, 85, 21) : Rect.fromLTWH(8, bottom - 21, 85, 21);
  final Rect info = l.rtl ? Rect.fromLTWH(8, bottom - 44, 44, 44) : Rect.fromLTWH(width - 8 - 44, bottom - 44, 44, 44);
  return <String, Rect>{'wordmark': wordmark, '«i»': info};
}

typedef _Open = ({PropertiesCubit cubit, List<double> lifts, double mapBottom, double safeBottom, _Reads reads});

/// The «عقارات» tab on [face]: above a bottom bar (the home shell's) when [bar], else the map reaching the screen's foot (a pushed board).
Future<_Open> _openMap(
  WidgetTester tester,
  _Face face, {
  required bool bar,
  bool hold = false,
}) async {
  tester.view.physicalSize = Size(face.width * face.density, face.height * face.density);
  tester.view.devicePixelRatio = face.density;
  tester.view.padding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  tester.view.viewPadding = FakeViewPadding(top: face.statusBar * face.density, bottom: face.gestureBar * face.density);
  addTearDown(tester.view.reset);
  final void Function(FlutterErrorDetails)? was = FlutterError.onError;
  FlutterError.onError = (FlutterErrorDetails d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    was?.call(d);
  };
  addTearDown(() => FlutterError.onError = was);
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final List<double> lifts = <double>[];
  PropertiesMapPage.debugOrnamentLift = lifts.add;
  addTearDown(() => PropertiesMapPage.debugOrnamentLift = null);
  final _Reads reads = _Reads(hold: hold);
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
  final UsersCubit users = UsersCubit();
  addTearDown(properties.close);
  addTearDown(users.close);
  final double barHeight = 64 + face.gestureBar;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
        noAdvertsProvider(),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: bar
              ? Scaffold(bottomNavigationBar: SizedBox(height: barHeight), body: const board.PropertiesPage())
              : const board.PropertiesPage(),
        ),
      ),
    ),
  ));
  await _settle(tester);
  await tester.tap(find.text('خريطة'));
  await _settle(tester);
  return (
    cubit: properties,
    lifts: lifts,
    mapBottom: bar ? face.height - barHeight : face.height,
    safeBottom: bar ? 0.0 : face.gestureBar,
    reads: reads,
  );
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _sheet = find.byType(DraggableScrollableSheet);
final Finder _sheetList = find.descendant(of: _sheet, matching: find.byType(ListView));
final Finder _button = find.byType(FloatingActionButton);

double _sheetTop(WidgetTester tester) => tester.getRect(_sheetList).top;

/// The sheet dragged by a finger to about [target] of the map (a finger lands a little short; the sheet's top is READ afterwards).
Future<void> _dragTo(WidgetTester tester, double mapBottom, double target) async {
  final double now = (mapBottom - _sheetTop(tester)) / mapBottom;
  await tester.drag(_sheetList.first, Offset(0, -(target - now) * mapBottom));
  await _settle(tester);
}

/// Every mark's rect from the page's own margin for the map, and the old button: the first build's, 16 above the sheet's edge.
({Map<String, Rect> marks, Rect button, Rect oldButton}) _measure(
  WidgetTester tester,
  _Face face,
  _Layout layout,
  _Open open, {
  required bool sheet,
}) {
  final double lift = open.lifts.isEmpty ? MapOrnaments.resting : open.lifts.last;
  final Rect button = tester.getRect(_button);
  final double edge = sheet ? _sheetTop(tester) : open.mapBottom;
  return (
    marks: _marks(layout, width: face.width, mapBottom: open.mapBottom, lift: lift, safeBottom: open.safeBottom),
    button: button,
    oldButton: Rect.fromLTWH(button.left, edge - 16 - button.height, button.width, button.height),
  );
}

void main() {
  for (final _Face face in _faces) {
    for (final bool bar in <bool>[false, true]) {
      group('${face.name}, ${bar ? 'the map above a bottom bar (the «عقارات» tab)' : 'the map reaching the screen\'s foot (a pushed board)'}', () {
        for (final _Layout layout in _layouts) {
          testWidgets('${layout.name}: the button stands clear of both marks, with the sheet at rest, dragged low and dragged to just under half',
              (WidgetTester tester) async {
            final open = await _openMap(tester, face, bar: bar);
            expect(_button, findsOneWidget, reason: 'CONTROL: the map\'s button is drawn');
            for (final double target in <double>[0.28, 0.12, 0.44]) {
              if (target != 0.28) await _dragTo(tester, open.mapBottom, target);
              final m = _measure(tester, face, layout, open, sheet: true);
              final double fraction = (open.mapBottom - _sheetTop(tester)) / open.mapBottom;
              expect(fraction, lessThanOrEqualTo(0.5), reason: 'CONTROL: the sheet stands under half, the button is shown');
              expect(m.marks.values.every((Rect r) => r.bottom <= open.mapBottom && r.left >= 0 && r.right <= face.width), isTrue,
                  reason: 'CONTROL: the marks are on the map (${m.marks})');
              for (final MapEntry<String, Rect> mark in m.marks.entries) {
                expect(m.button.overlaps(mark.value), isFalse,
                    reason: '${layout.name}, sheet at $fraction: the button ${m.button} covers the ${mark.key} ${mark.value}');
              }
              final double tallest = m.marks.values.map((Rect r) => r.top).reduce((double a, double b) => a < b ? a : b);
              expect(m.button.bottom, lessThanOrEqualTo(tallest - 8 + 0.01),
                  reason: 'the button stands a gap above the tallest mark\'s top ($tallest), not touching it');
              expect(m.button.bottom, lessThanOrEqualTo(_sheetTop(tester)), reason: 'and above the sheet');
            }
          });

          testWidgets('${layout.name}: with NO sheet (the pins loading) the button stands clear of both marks at the foot', (WidgetTester tester) async {
            final open = await _openMap(tester, face, bar: bar, hold: true);
            expect(_sheet, findsNothing, reason: 'CONTROL: no sheet while the pins load');
            final m = _measure(tester, face, layout, open, sheet: false);
            for (final MapEntry<String, Rect> mark in m.marks.entries) {
              expect(m.button.overlaps(mark.value), isFalse, reason: '${layout.name}: the button ${m.button} covers the ${mark.key} ${mark.value}');
            }
            open.reads.release();
            await _settle(tester);
          });
        }

        testWidgets('WRONG-PICK FIXTURE: the first build\'s button (16 above the sheet) covers the iOS «i» in English and the wordmark in Arabic, '
            'and no Android mark; the new one covers none', (WidgetTester tester) async {
          final open = await _openMap(tester, face, bar: bar);
          final Map<String, List<String>> covered = <String, List<String>>{};
          for (final _Layout layout in _layouts) {
            final m = _measure(tester, face, layout, open, sheet: true);
            covered[layout.name] = <String>[for (final MapEntry<String, Rect> e in m.marks.entries) if (m.oldButton.overlaps(e.value)) e.key];
            expect(<String>[for (final MapEntry<String, Rect> e in m.marks.entries) if (m.button.overlaps(e.value)) e.key], isEmpty,
                reason: '${layout.name}: the new button covers nothing');
          }
          expect(covered[_layouts[0].name], isEmpty, reason: 'on Android the first build covered no mark: it was the premise');
          expect(covered[_layouts[1].name], <String>['«i»'], reason: 'iPhone in English: the old button sat on the «i», 44 x 44, all but untappable');
          expect(covered[_layouts[2].name], <String>['wordmark'], reason: 'iPhone in Arabic: the old button sat on the wordmark');
        });
      });
    }
  }

  test('the app\'s numbers for the marks are the SDKs\' (85 x 21 wordmark, 44 x 44 iOS «i» the tallest, a 24 box for Android\'s 21 icon), and the lift is built from them', () {
    expect(<double>[MapOrnaments.logoWidth, MapOrnaments.logoHeight], <double>[85, 21]);
    expect(MapOrnaments.iosAttributionBox, 44);
    expect(MapOrnaments.androidAttributionBox, 24);
    expect(MapOrnaments.gapAboveMarks, 8);
    expect(MapOrnaments.clearOfMarks(0), 8 + 44 + 8, reason: 'no sheet, no inset: the marks\' 8 from the foot, the «i», the gap');
    expect(MapOrnaments.clearOfMarks(200, safeBottom: 34), 200 + 6 + 34 + 44 + 8, reason: 'over a sheet: 6 of air, the inset, the «i», the gap');
  });
}
