// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 20 Nov 2026: «in the properties page remove the title properites and make the toggle bewlo it has a
// lower hight and the selections for sale for rent required smaller too». The title row is held by
// pushed_board_back_arrow_test.dart; this file holds the two sizes, at the design size (400 x 800, one pixel a unit),
// where the old ones were a switch 41 high (9 + 9 around a 17 icon, 3 + 3 around that) and chips 36 high.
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
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'no_adverts.dart';

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-11-19 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

class _Reads implements PropertiesReads {
  final List<PropertyOfferGroup> asked = <PropertyOfferGroup>[];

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
    asked.add(offerGroup);
    return PropertiesPage(properties: <Property>[_row('${asked.length}')], cursor: null, exhausted: true);
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));
Finder _chip(String label) => find.widgetWithText(ChoiceChip, label);

/// The board opened over home, at the design size: one logical pixel is one unit of the 400 x 800 design.
Future<_Reads> _pump(WidgetTester tester) async {
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  tester.view.physicalSize = const Size(400, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final _Reads server = _Reads();
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: server)..bind('');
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
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Builder(
            builder: (BuildContext ctx) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(
                    builder: (_) => const Directionality(
                        textDirection: TextDirection.rtl, child: board.PropertiesPage(pushed: true)),
                  )),
                  child: const Text('home'),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('home'));
  await tester.pumpAndSettle();
  return server;
}

void main() {
  testWidgets('the view switch is at most 30 high (it was 41), and the arrow beside it is no taller',
      (WidgetTester tester) async {
    await _pump(tester);
    final double height = tester.getSize(_key('boardViewSwitch')).height;
    expect(height, lessThanOrEqualTo(30), reason: 'the switch, lower (owner, 20 Nov)');
    expect(height, greaterThanOrEqualTo(24), reason: 'still a control a thumb can hit');
    expect(tester.getSize(_key('boardBack')).height, lessThanOrEqualTo(height),
        reason: 'the arrow on the switch\'s row does not make the row taller than the switch');
  });

  testWidgets('each offer chip is at most 28 high (they were 36), and a chip is still the way to choose',
      (WidgetTester tester) async {
    final _Reads server = await _pump(tester);
    final List<String> labels = PropertyOfferGroup.values.map((PropertyOfferGroup g) => g.label).toList();
    expect(labels, containsAll(<String>['للبيع', 'للإيجار', 'مطلوب']));
    for (final String label in labels) {
      expect(tester.getSize(_chip(label)).height, lessThanOrEqualTo(28), reason: '«$label», smaller (owner, 20 Nov)');
    }
    await tester.tap(_chip('للإيجار'));
    await tester.pumpAndSettle();
    expect(server.asked.last, PropertyOfferGroup.rent, reason: 'the smaller chip still asks the board for its offer');
    expect(tester.widget<ChoiceChip>(_chip('للإيجار')).selected, isTrue);
  });

  testWidgets('the chosen offer is no wider than when it is not chosen: its colour says so, no ✓ widens it',
      (WidgetTester tester) async {
    await _pump(tester);
    expect(tester.widget<ChoiceChip>(_chip('للبيع')).selected, isTrue, reason: 'the board opens on للبيع');
    final double chosen = tester.getSize(_chip('للبيع')).width;
    await tester.tap(_chip('للإيجار'));
    await tester.pumpAndSettle();
    final double plain = tester.getSize(_chip('للبيع')).width;
    // A ✓ took a square as wide as the chip's content box (32 here), whatever its own size.
    expect(chosen, closeTo(plain, 1), reason: 'chosen ${chosen.toStringAsFixed(1)}, plain ${plain.toStringAsFixed(1)}');
    expect(<FontWeight?>[
      tester.widget<ChoiceChip>(_chip('للإيجار')).labelStyle?.fontWeight,
      tester.widget<ChoiceChip>(_chip('للبيع')).labelStyle?.fontWeight,
    ], <FontWeight>[FontWeight.bold, FontWeight.normal], reason: 'the chosen chip is told apart by its bold label');
  });
}
