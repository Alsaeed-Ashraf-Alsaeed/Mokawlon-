// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The map's pins are held for the cache window UNDER THE BOARD'S FILTERS (owner, 17 Nov 2026: the map's «الفلاتر» «does the
// exact same as the listings properties»): the same filters inside the window are the pins in hand; another set is a new read;
// the order alone is not another set; and an answer that lands after the filters moved is never served for the new ones.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';

Property _pin(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

class _Reads implements PropertiesReads {
  final List<({PropertyOfferGroup? offer, String? after, BoardRanges ranges, List<String> types, TypeSpecFilters specs})> asked =
      <({PropertyOfferGroup? offer, String? after, BoardRanges ranges, List<String> types, TypeSpecFilters specs})>[];
  final List<Completer<void>> holds = <Completer<void>>[];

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
    asked.add((offer: offerGroup, after: postedAfter, ranges: ranges, types: propertyTypes, specs: specs));
    final String id = 'read-${asked.length}';
    if (holds.isNotEmpty) await holds.removeAt(0).future;
    return PinsResult(pins: <Property>[_pin(id)], truncated: false);
  }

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

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('the same filters are the pins in hand; another set reads; the order alone does not; reset always reads', () async {
    final _Reads s = _Reads();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: s)..bind('');
    addTearDown(cubit.close);

    await cubit.loadPins();
    await cubit.loadPins();
    expect(s.asked.length, 1);
    expect(s.asked.single.offer, PropertyOfferGroup.sale, reason: 'the board\'s offer, always');

    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(since: kPostedSinceOptions.firstWhere((PostedSince o) => o.days == 7)));
    final PinsResult dated = await cubit.loadPins();
    expect(s.asked.length, 2, reason: 'another filter set is another read');
    expect(s.asked.last.after, isNotNull);
    expect(dated.pins.single.id, 'read-2');

    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(sort: PropertySort.priceDesc));
    await cubit.loadPins();
    expect(s.asked.length, 2, reason: 'the order is not a filter the pins answer');

    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(typeFilter: 'residential'));
    await cubit.loadPins();
    expect(s.asked.length, 3);
    expect(s.asked.last.types, isNotEmpty, reason: 'a group is its type keys, as the board sends them');

    await cubit.loadPins(reset: true);
    expect(s.asked.length, 4);
  });

  test("one type's own filters are part of the pins' question: changed, the pins are read again, with them", () async {
    final _Reads s = _Reads();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: s)..bind('');
    addTearDown(cubit.close);
    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(typeFilter: 'villa'));
    await cubit.loadPins();
    expect(s.asked.length, 1);
    expect(s.asked.last.specs, TypeSpecFilters.none);
    final TypeSpecFilters pool = TypeSpecFilters.none.withValue('pool', true);
    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(specs: pool));
    await cubit.loadPins();
    expect(s.asked.length, 2, reason: "another of the type's filters is another question");
    expect(s.asked.last.specs, pool);
    expect(s.asked.last.types, <String>['villa']);
    await cubit.loadPins();
    expect(s.asked.length, 2, reason: 'the same set is the pins in hand');
  });

  test('an answer that lands after the filters moved is never served for the new ones', () async {
    final _Reads s = _Reads();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: s)..bind('');
    addTearDown(cubit.close);
    final Completer<void> slow = Completer<void>();
    s.holds.add(slow);

    final Future<PinsResult> old = cubit.loadPins(); // read-1, for no filters, held
    await cubit.applyBoardFilters(cubit.boardFilters.copyWith(ranges: const BoardRanges(priceMax: 900000)));
    final PinsResult fresh = await cubit.loadPins(); // read-2, for the price ceiling
    expect(fresh.pins.single.id, 'read-2');
    slow.complete();
    expect((await old).pins.single.id, 'read-1');

    // The held answer landed last; asking for the CURRENT filters must not be handed it.
    final PinsResult again = await cubit.loadPins();
    expect(again.pins.single.id, isNot('read-1'), reason: 'the old filters\' pins were served as the new ones\'');
    expect(s.asked.last.ranges.priceMax, 900000);
  });
}
