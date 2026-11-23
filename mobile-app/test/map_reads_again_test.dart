// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTIES MAP, SHOWN AGAIN (owner, 12 Nov 2026: «update any page you navigate to it», and every push refreshes the page
// it is heard on). An advertisement opened from the map closing, or a push heard while the map is on screen, reads the pins
// again from the server, quietly: the sheet keeps what it lists while the read runs, a failure keeps it and says nothing, and an
// answer overtaken by a later read is dropped. The map itself is a platform view that a test never creates, so what is checked
// is what the page holds and draws around it: the sheet's rows, the spinner, the failure line, and the reads asked.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_filters.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/ui/pages/properties_map_page.dart';
import 'package:real_state/ui/widgets/properties/board_filter_bar.dart';
import 'package:real_state/ui/widgets/properties/map_ornaments.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

Property _pin(String id, String title) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': title, 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

/// The server's pins: each read answers what was there WHEN IT WAS ASKED, and waits on the next of [holds] if one is queued.
class _Pins implements PropertiesReads {
  List<Property> pins = <Property>[];
  final List<String> asked = <String>[];
  final List<Completer<void>> holds = <Completer<void>>[];
  bool fail = false;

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
    asked.add('pins');
    final List<Property> answer = List<Property>.of(pins);
    final bool failing = fail;
    if (holds.isNotEmpty) await holds.removeAt(0).future;
    if (failing) throw StateError('the network went away');
    return PinsResult(pins: answer, truncated: false);
  }

  /// The board read again by the map's «الفلاتر» (it is the board's drawer): nothing the map draws.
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
      PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<GlobalKey<NavigatorState>> _pump(WidgetTester tester, _Pins server) async {
  final PropertiesCubit cubit = PropertiesCubit(propertiesReads: server)..bind('');
  addTearDown(cubit.close);
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<PropertiesCubit>.value(
      value: cubit,
      child: MaterialApp(
        navigatorKey: nav,
        home: const Directionality(textDirection: TextDirection.rtl, child: PropertiesMapPage()),
      ),
    ),
  ));
  await _frames(tester);
  return nav;
}

/// Frames enough for a route to come and go and the reads after it to land (no pumpAndSettle: the spinner never settles).
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _row(String title) => find.text(title, skipOffstage: false);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('THE WORDMARK AND THE «i» STAND ABOVE THE IN-VIEW SHEET, and follow it as it is dragged (Mapbox\'s terms; the pathwalk of 23 Nov 2026)',
      (WidgetTester tester) async {
    final List<double> lifts = <double>[];
    PropertiesMapPage.debugOrnamentLift = lifts.add;
    addTearDown(() => PropertiesMapPage.debugOrnamentLift = null);
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ'), _pin('b', 'فيلا ب'), _pin('c', 'فيلا ج')];
    await _pump(tester, server);
    final Finder sheet = find.byType(DraggableScrollableSheet);
    final Finder rows = find.descendant(of: sheet, matching: find.byType(ListView));
    // The map stands behind the whole page: the sheet's widget fills it, so its bottom is the map's.
    double covered() => tester.getRect(sheet).bottom - tester.getRect(rows).top;
    expect(lifts, isNotEmpty, reason: 'the map was never told where its ornaments go');
    expect(lifts.last, greaterThanOrEqualTo(covered()), reason: 'the sheet covers the wordmark and the «i» (${lifts.last} < ${covered()})');
    expect(lifts.last, lessThan(covered() + MapOrnaments.breathing + 1), reason: 'lifted higher than the sheet needs');
    final double before = lifts.last;
    // Dragged up: the ornaments go up with it, and still clear it.
    await tester.drag(rows, const Offset(0, -160));
    await _frames(tester);
    expect(covered(), greaterThan(before - MapOrnaments.breathing), reason: 'the drag did not move the sheet');
    expect(lifts.last, greaterThanOrEqualTo(covered()), reason: 'the sheet, dragged up, covers the wordmark and the «i»');
    expect(lifts.last, greaterThan(before));
  });

  testWidgets('A SHEET REBUILT AFTER A FILTER CHANGE starts at its initial size: the ornaments follow IT, not the size the sheet before it was dragged to (review of fad822036, B1)',
      (WidgetTester tester) async {
    final List<double> lifts = <double>[];
    PropertiesMapPage.debugOrnamentLift = lifts.add;
    addTearDown(() => PropertiesMapPage.debugOrnamentLift = null);
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ'), _pin('b', 'فيلا ب'), _pin('c', 'فيلا ج')];
    await _pump(tester, server);
    final Finder sheet = find.byType(DraggableScrollableSheet);
    final Finder rows = find.descendant(of: sheet, matching: find.byType(ListView));
    double covered() => tester.getRect(sheet).bottom - tester.getRect(rows).top;
    // Dragged down to its minimum, 12 %: the ornaments come down with it.
    await tester.drag(rows, const Offset(0, 400));
    await _frames(tester);
    final double atMinimum = covered();
    expect(lifts.last, greaterThanOrEqualTo(atMinimum));
    // A filter changes: the pins are read again, the sheet goes and comes back at its INITIAL 28 %.
    final Finder tags = find.byKey(const ValueKey<String>('mapAppliedTags'));
    final BoardFilters now = tester.widget<BoardAppliedTags>(tags).filters;
    final PropertyOfferGroup other = PropertyOfferGroup.values.firstWhere((PropertyOfferGroup g) => g != now.offerGroup);
    // The read is held open: while it runs the sheet is gone (the pins loading), and it comes back at its initial size.
    final Completer<void> hold = Completer<void>();
    server.holds.add(hold);
    tester.widget<BoardAppliedTags>(tags).onApply(now.copyWith(offerGroup: other));
    await _frames(tester);
    expect(find.byType(DraggableScrollableSheet), findsNothing, reason: 'the sheet was not removed while the pins load: the test proves nothing');
    expect(lifts.last, MapOrnaments.resting, reason: 'no sheet, so the ornaments rest at the foot');
    hold.complete();
    await _frames(tester);
    expect(covered(), greaterThan(atMinimum + 20), reason: 'the sheet did not come back taller: the test proves nothing');
    expect(lifts.last, greaterThanOrEqualTo(covered()), reason: 'the rebuilt sheet covers the wordmark and the «i» (${lifts.last} < ${covered()})');
  });

  testWidgets('while the sheet is dragged the ornaments are moved on jumps of 8 px, not on every pixel, and the end of the drag settles them exactly (review of fad822036, L1)',
      (WidgetTester tester) async {
    final List<double> lifts = <double>[];
    PropertiesMapPage.debugOrnamentLift = lifts.add;
    addTearDown(() => PropertiesMapPage.debugOrnamentLift = null);
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ'), _pin('b', 'فيلا ب'), _pin('c', 'فيلا ج')];
    await _pump(tester, server);
    final Finder sheet = find.byType(DraggableScrollableSheet);
    final Finder rows = find.descendant(of: sheet, matching: find.byType(ListView));
    double covered() => tester.getRect(sheet).bottom - tester.getRect(rows).top;
    final int before = lifts.length;
    final TestGesture drag = await tester.startGesture(tester.getCenter(rows));
    // 30 steps of 3 px: ninety pixels up, one small step at a time.
    for (int i = 0; i < 30; i++) {
      await drag.moveBy(const Offset(0, -3));
      await tester.pump(const Duration(milliseconds: 16));
    }
    final double moved = covered();
    final int duringDrag = lifts.length - before;
    expect(duringDrag, lessThan(16), reason: '$duringDrag platform updates for a 90 px drag (every pixel would be ~30)');
    expect(duringDrag, greaterThan(3), reason: 'the ornaments did not follow the drag at all');
    await drag.up();
    await _frames(tester);
    expect(lifts.last, greaterThanOrEqualTo(covered()), reason: 'the end of the drag left the ornaments under the sheet');
    expect(lifts.last, lessThan(covered() + MapOrnaments.breathing + 1), reason: 'the end of the drag left them higher than needed');
    expect(moved, greaterThan(0));
  });

  testWidgets('an advertisement opened from the map closed: the pins are read again from the server, and the sheet lists them',
      (WidgetTester tester) async {
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ')];
    final GlobalKey<NavigatorState> nav = await _pump(tester, server);
    expect(server.asked, <String>['pins']);
    expect(_row('فيلا أ'), findsOneWidget);

    // One pin for another: the test's screen fits one row of the sheet, and the test font overflows any wider screen.
    server.pins = <Property>[_pin('b', 'فيلا ب')];
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('إعلان')))));
    await _frames(tester);
    expect(server.asked, <String>['pins'], reason: 'a covered map reads nothing');
    nav.currentState!.pop();
    await _frames(tester);
    expect(server.asked, <String>['pins', 'pins'], reason: 'read past the minute the pins are kept: a return wants the server');
    expect(_row('فيلا ب'), findsOneWidget);
    expect(_row('فيلا أ'), findsNothing);
  });

  testWidgets('a push heard while the map is shown reads the pins again', (WidgetTester tester) async {
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ')];
    await _pump(tester, server);
    server.pins = <Property>[_pin('b', 'فيلا ب')];
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.asked, <String>['pins', 'pins']);
    expect(_row('فيلا ب'), findsOneWidget);
    expect(_row('فيلا أ'), findsNothing, reason: 'an ad gone since is gone from the sheet');
  });

  testWidgets('while the read is out the sheet keeps its rows with no spinner; a failure keeps them and says nothing',
      (WidgetTester tester) async {
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ')];
    await _pump(tester, server);
    final Completer<void> slow = Completer<void>();
    server
      ..holds.add(slow)
      ..fail = true;
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.asked, <String>['pins', 'pins']);
    expect(_row('فيلا أ'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    slow.complete();
    await _frames(tester);
    expect(_row('فيلا أ'), findsOneWidget);
    expect(find.text('تعذر تحميل الإعلانات'), findsNothing);
  });

  testWidgets('a quiet read that lands after the map\'s own failure clears it', (WidgetTester tester) async {
    final _Pins server = _Pins()
      ..pins = <Property>[_pin('a', 'فيلا أ')]
      ..fail = true;
    await _pump(tester, server);
    expect(find.text('تعذر تحميل الإعلانات'), findsOneWidget);
    server.fail = false;
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(find.text('تعذر تحميل الإعلانات'), findsNothing);
    expect(_row('فيلا أ'), findsOneWidget);
  });

  testWidgets('nothing is read again while the first read is out', (WidgetTester tester) async {
    final Completer<void> first = Completer<void>();
    final _Pins server = _Pins()
      ..pins = <Property>[_pin('a', 'فيلا أ')]
      ..holds.add(first);
    await _pump(tester, server);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.asked, <String>['pins']);
    first.complete();
    await _frames(tester);
    expect(_row('فيلا أ'), findsOneWidget);
  });

  testWidgets('a quiet read overtaken by filters applied on the map is dropped when it lands last: the filtered pins stay', (WidgetTester tester) async {
    final _Pins server = _Pins()..pins = <Property>[_pin('a', 'فيلا أ')];
    await _pump(tester, server);
    final Completer<void> slow = Completer<void>();
    server.holds.add(slow);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.asked, <String>['pins', 'pins'], reason: 'the quiet read is out, holding the old pins');
    server.pins = <Property>[_pin('b', 'فيلا ب')];
    // The map's own non-quiet read now: filters applied from its «الفلاتر» (owner, 17 Nov 2026; the «تحديث» it had
    // sat in the title row the map no longer has).
    await tester.tap(find.byKey(const ValueKey<String>('mapFiltersButton')));
    await _frames(tester);
    final Finder body = find
        .descendant(of: find.byKey(const ValueKey<String>('boardFiltersBody')), matching: find.byType(Scrollable))
        .first;
    await tester.scrollUntilVisible(find.byKey(const ValueKey<String>('since-7')), 150, scrollable: body);
    await tester.tap(find.byKey(const ValueKey<String>('since-7')));
    await _frames(tester);
    await tester.tap(find.byKey(const ValueKey<String>('boardFiltersApply')));
    await _frames(tester);
    expect(server.asked, <String>['pins', 'pins', 'pins']);
    expect(_row('فيلا ب'), findsOneWidget);
    slow.complete();
    await _frames(tester);
    expect(_row('فيلا ب'), findsOneWidget, reason: 'the older answer does not undo the newer one');
    expect(_row('فيلا أ'), findsNothing);
  });
}
