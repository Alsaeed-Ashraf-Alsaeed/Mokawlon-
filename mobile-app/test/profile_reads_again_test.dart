// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE, SHOWN AGAIN (owner, 12 Nov 2026: «update any page you navigate to it», and every push refreshes the
// page it is heard on). A page above it closing, or a push heard while it is shown, reads the person again, quietly: what is drawn
// stays until the answer lands, and a failure keeps it. The tab shown reads its rows again as far as they were walked, and
// «عرض المزيد» goes on from the new last row; a tab read before but not shown reads again when chosen. The rating card reads on
// its own only on the contractor page, where nobody hands it the person.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

final PlaceNames _names = PlaceNames.fromJson(const <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 100, 'cityId': 11, 'name': 'النهضة'}],
});

Property _property(String id, String title) => Property.fromJson(
    propertyJsonFromApi(<String, dynamic>{
      'id': id, 'slug': 'فيلا-$id', 'title': title, 'description': 'وصف', 'propertyType': 'villa',
      'offerType': 'sale', 'offerGroup': 'sale', 'advertiserRole': 'owner', 'cityId': 11, 'regionId': 1,
      'districtId': 100, 'districtRaw': null, 'area': 300, 'price': 900, 'priceNegotiable': false,
      'dealStatus': 'available', 'adLicenseNumber': 'L-$id', 'adLicenseExpiry': '2099-12-31',
      'coverImage': null, 'postedAt': '2026-11-10T07:00:00.000Z', 'rooms': 5, 'bedrooms': 4, 'bathrooms': null, 'floors': 2,
    }, _names),
    id: id,
    isCard: true);

Listing _listing(String id, String title) => Listing.fromJson(
    listingJsonFromApi(<String, dynamic>{
      'id': id, 'slug': 'اسمنت-$id', 'title': title, 'description': 'وصف', 'categoryKey': 'cement',
      'offerType': 'sale', 'offerGroup': 'sale', 'condition': 'isNew', 'brand': 'ب', 'model': null,
      'quantity': null, 'minOrder': 5, 'unitKey': 'ton', 'unitRaw': null, 'price': null, 'priceText': 'عند الطلب',
      'priceUnit': 'perUnit', 'priceNegotiable': true, 'vatIncluded': false, 'cityId': 11, 'regionId': 1,
      'districtId': 100, 'districtRaw': null, 'deliveryScope': 'city', 'deliveryAvailable': true,
      'dealStatus': 'available', 'coverImage': null, 'postedAt': '2026-11-10T07:00:00.000Z',
    }, _names),
    id: id,
    isCard: true);

String _idOf(Object row) => row is Property ? row.id : (row as Listing).id;

/// The server: one person, and their lists newest first, read 15 a page after the row a cursor names (a keyset, as the real
/// one is: a cursor kept from before a row came in at the top goes on from that same row, never from a position).
class _Server implements PublicProfileStore {
  String name = 'سلطان';
  int rated = 2;
  bool gone = false;
  bool failing = false;
  Completer<void>? hold;
  final List<String> calls = <String>[];
  final Map<ProfileList, List<Object>> rows = <ProfileList, List<Object>>{
    for (final ProfileList l in ProfileList.values) l: <Object>[],
  };

  void fill(ProfileList list, int n, String word) => rows[list] = <Object>[
        for (int i = 0; i < n; i++)
          list == ProfileList.listings ? _listing('g$i', 'أسمنت $word $i') : _property('p$i', 'فيلا $word $i'),
      ];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    calls.add('load');
    if (hold != null) await hold!.future;
    if (failing) throw const ApiException(500, 'internal');
    if (gone) return null;
    return PublicProfile.tryParse(<String, dynamic>{
      'name': name,
      'imageUrl': null,
      'kind': 'customer',
      'city': 'الرياض',
      'joinedAt': '2026-10-01',
      'verified': false,
      'nafathVerified': false,
      'contractorSlug': null,
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': rated, 'avg': 4.0},
        'project': <String, dynamic>{'count': 0, 'avg': null},
        'property': <String, dynamic>{'count': rated, 'avg': 4.0},
        'good': <String, dynamic>{'count': 0, 'avg': null},
      },
    });
  }

  Future<ProfileItems<T>> _page<T>(ProfileList list, String? cursor) async {
    calls.add('${list.name} ${cursor ?? '-'}');
    if (hold != null) await hold!.future;
    if (failing) throw const ApiException(500, 'internal');
    final List<Object> all = rows[list]!;
    final int from = cursor == null ? 0 : all.indexWhere((Object r) => _idOf(r) == cursor) + 1;
    final List<Object> page = all.skip(from).take(15).toList();
    return ProfileItems<T>(page.cast<T>(), from + page.length < all.length ? _idOf(page.last) : null);
  }

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) =>
      _page<Property>(ProfileList.properties, cursor);

  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) =>
      _page<Listing>(ProfileList.listings, cursor);

  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) =>
      _page<AskedService>(ProfileList.projects, cursor);

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError('not opened here');
}

Future<GlobalKey<NavigatorState>> _pump(WidgetTester tester, Widget page) async {
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: nav,
      home: Directionality(textDirection: TextDirection.rtl, child: page),
    ),
  ));
  await tester.pumpAndSettle();
  return nav;
}

/// Frames enough for a route to come and go and the reads after it to land (no pumpAndSettle: a spinner, if one were drawn,
/// would never settle, and drawing none is part of what is tested).
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A page opened above the profile, and closed: what the person does when they open an ad from the profile and come back.
Future<void> _coverAndReturn(WidgetTester tester, GlobalKey<NavigatorState> nav, _Server server) async {
  unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('فوق')))));
  await _frames(tester);
  expect(server.calls, isEmpty, reason: 'a covered profile reads nothing');
  nav.currentState!.pop();
  await _frames(tester);
}

Finder get _list => find.byType(Scrollable).first;

void main() {
  // The cards' hearts read the device's saved ids.
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('a page above it closed: the person is read again and drawn, the name and the rating card with them',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text('من تقييمين'), findsOneWidget);

    server
      ..name = 'سلطان العتيبي'
      ..rated = 3
      ..calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -'], reason: 'the person once, and the tab shown from its top');
    expect(find.text('سلطان العتيبي'), findsOneWidget);
    expect(find.text('من 3 تقييمات'), findsOneWidget, reason: 'the card is drawn from the person read again, not from the first read');
  });

  testWidgets('a push heard while it is shown reads it again; one heard while it is covered waits for the return',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    server
      ..name = 'سلطان العتيبي'
      ..calls.clear();
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.calls, <String>['load', 'properties -']);
    expect(find.text('سلطان العتيبي'), findsOneWidget);

    server.calls.clear();
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('فوق')))));
    await _frames(tester);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(server.calls, isEmpty, reason: 'covered, the push is not acted on');
    nav.currentState!.pop();
    await _frames(tester);
    expect(server.calls, <String>['load', 'properties -'], reason: 'read once, on the return');
  });

  testWidgets('while the read is out the page keeps what it shows, with no spinner; a failure keeps it, and says nothing',
      (WidgetTester tester) async {
    final _Server server = _Server()..fill(ProfileList.properties, 3, 'قبل');
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    server
      ..calls.clear()
      ..hold = Completer<void>()
      ..name = 'سلطان العتيبي';
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -'], reason: 'both reads are out');
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text('فيلا قبل 0'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);

    server.failing = true;
    server.hold!.complete();
    await _frames(tester);
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text('فيلا قبل 0'), findsOneWidget);
    expect(find.text(kPublicProfileFailed), findsNothing);
    expect(find.text(kPublicListFailed), findsNothing);
  });

  testWidgets('a person no longer there is said so when the page is shown again', (WidgetTester tester) async {
    final _Server server = _Server();
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    server
      ..gone = true
      ..calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(find.text(kPublicProfileGone), findsOneWidget);
    expect(find.text('سلطان'), findsNothing);
  });

  testWidgets('nothing is read again before the first read answers: not after it failed (its line has its own button), not while a '
      'contractor\'s page replaces it', (WidgetTester tester) async {
    final _Server server = _Server()..failing = true;
    GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    expect(find.text(kPublicProfileFailed), findsOneWidget);
    server.calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, isEmpty);

    server.failing = false;
    await tester.tap(find.text(kPublicProfileRetry));
    await _frames(tester);
    expect(find.text('سلطان'), findsOneWidget);
    server.calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -'], reason: 'answered by the retry, it reads again');

    final _Server contractor = _Server();
    nav = await _pumpContractor(tester, contractor);
    contractor.calls.clear();
    await _coverAndReturn(tester, nav, contractor);
    expect(contractor.calls, isEmpty, reason: 'the profile is being replaced by the contractor page, which reads for itself');
  });

  testWidgets('the tab shown reads its rows again as far as they were walked, and «عرض المزيد» goes on from the new last row: a row '
      'that came in at the top skips nothing', (WidgetTester tester) async {
    final _Server server = _Server()..fill(ProfileList.properties, 40, 'قبل');
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    await tester.scrollUntilVisible(find.text(kPublicListMore), 300, scrollable: _list);
    await tester.tap(find.text(kPublicListMore));
    await tester.pumpAndSettle();
    expect(server.calls.last, 'properties p14');
    await tester.scrollUntilVisible(find.text('فيلا قبل 29'), 300, scrollable: _list);

    // Back to the top, and a new ad has come in above the rest.
    await tester.fling(_list, const Offset(0, 20000), 8000);
    await tester.pumpAndSettle();
    server.rows[ProfileList.properties]!.insert(0, _property('new', 'فيلا جديدة'));
    server.calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -', 'properties p13'], reason: 'thirty rows walked: two pages, one request each');
    await tester.scrollUntilVisible(find.text('فيلا جديدة'), 300, scrollable: _list);

    await tester.scrollUntilVisible(find.text(kPublicListMore), 300, scrollable: _list);
    await tester.tap(find.text(kPublicListMore));
    await tester.pumpAndSettle();
    expect(server.calls.last, 'properties p28', reason: 'the next page starts after the last row now drawn');
    await tester.scrollUntilVisible(find.text('فيلا قبل 29'), 300, scrollable: _list);
    await tester.scrollUntilVisible(find.text('فيلا قبل 39'), 300, scrollable: _list);
  });

  testWidgets('«عرض المزيد» pressed while the tab reads again reads nothing: the page it would add is the one being replaced',
      (WidgetTester tester) async {
    final _Server server = _Server()..fill(ProfileList.properties, 40, 'قبل');
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    await tester.scrollUntilVisible(find.text(kPublicListMore), 300, scrollable: _list);
    await tester.tap(find.text(kPublicListMore));
    await tester.pumpAndSettle();
    server
      ..calls.clear()
      ..hold = Completer<void>();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -'], reason: 'the read again is out');
    await tester.scrollUntilVisible(find.text(kPublicListMore), 300, scrollable: _list);
    await tester.tap(find.text(kPublicListMore));
    await _frames(tester);
    expect(server.calls, <String>['load', 'properties -'], reason: 'no page read from the old cursor beside it');
    server.hold!.complete();
    server.hold = null;
    await _frames(tester);
    expect(server.calls, <String>['load', 'properties -', 'properties p14']);
  });

  testWidgets('a tab read before but not shown reads again when chosen, once; not when the page is shown again', (WidgetTester tester) async {
    final _Server server = _Server()
      ..fill(ProfileList.properties, 2, 'قبل')
      ..fill(ProfileList.listings, 2, 'قبل');
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    await tester.tap(find.text(kPublicListTabs[ProfileList.listings]!));
    await tester.pumpAndSettle();
    await tester.tap(find.text(kPublicListTabs[ProfileList.properties]!));
    await tester.pumpAndSettle();
    expect(server.calls, <String>['load', 'properties -', 'listings -']);

    server
      ..fill(ProfileList.listings, 2, 'بعد')
      ..calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load', 'properties -'], reason: 'only the tab in view');

    server.calls.clear();
    await tester.tap(find.text(kPublicListTabs[ProfileList.listings]!));
    await tester.pumpAndSettle();
    expect(server.calls, <String>['listings -']);
    expect(find.text('أسمنت بعد 0'), findsOneWidget);
    expect(find.text('أسمنت قبل 0'), findsNothing);

    await tester.tap(find.text(kPublicListTabs[ProfileList.properties]!));
    await tester.pumpAndSettle();
    await tester.tap(find.text(kPublicListTabs[ProfileList.listings]!));
    await tester.pumpAndSettle();
    expect(server.calls, <String>['listings -'], reason: 'read again once: moving between tabs reads nothing more');
  });

  testWidgets('a tab walked past ninety rows is left as it is', (WidgetTester tester) async {
    final _Server server = _Server()..fill(ProfileList.properties, 100, 'قبل');
    final GlobalKey<NavigatorState> nav = await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: server));
    for (int i = 0; i < 6; i++) {
      await tester.scrollUntilVisible(find.text(kPublicListMore), 600, scrollable: _list);
      await tester.tap(find.text(kPublicListMore));
      await tester.pumpAndSettle();
    }
    expect(server.calls.last, 'properties p89', reason: 'a hundred rows walked, or this proves nothing');
    server.calls.clear();
    await _coverAndReturn(tester, nav, server);
    expect(server.calls, <String>['load']);
  });

  group('the rating card', () {
    testWidgets('on the contractor page it reads the person itself, and again when shown again; a failure keeps it',
        (WidgetTester tester) async {
      final _Server server = _Server();
      final GlobalKey<NavigatorState> nav = await _pump(
          tester,
          Scaffold(
            body: PublicRatingsCard(door: ProfileDoor.contractor, thing: 'sultan-1', name: 'سلطان', store: server),
          ));
      expect(server.calls, <String>['load']);
      expect(find.text('من تقييمين'), findsOneWidget);

      server
        ..rated = 5
        ..calls.clear();
      await _coverAndReturn(tester, nav, server);
      expect(server.calls, <String>['load']);
      expect(find.text('من 5 تقييمات'), findsOneWidget);

      server
        ..failing = true
        ..calls.clear();
      await _coverAndReturn(tester, nav, server);
      expect(server.calls, <String>['load']);
      expect(find.text('من 5 تقييمات'), findsOneWidget);
    });

    testWidgets('handed the person, it reads nothing, then or later', (WidgetTester tester) async {
      final _Server server = _Server();
      final PublicProfile person = (await server.load(ProfileDoor.contractor, 'sultan-1'))!;
      server.calls.clear();
      final GlobalKey<NavigatorState> nav = await _pump(
          tester,
          Scaffold(
            body: PublicRatingsCard(door: ProfileDoor.contractor, thing: 'sultan-1', name: 'سلطان', profile: person, store: server),
          ));
      expect(find.text('من تقييمين'), findsOneWidget);
      await _coverAndReturn(tester, nav, server);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.calls, isEmpty);
    });
  });
}

/// A contractor reached through a door: the page waits for the contractor page that replaces it (here, an opener that says it
/// did, and never replaces anything).
Future<GlobalKey<NavigatorState>> _pumpContractor(WidgetTester tester, _Server server) async {
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      key: UniqueKey(),
      navigatorKey: nav,
      home: PublicProfilePage(
        door: ProfileDoor.property,
        thing: 'p1',
        store: _ContractorServer(server),
        openContractor: (BuildContext context, String slug) async => true,
      ),
    ),
  ));
  await _frames(tester);
  return nav;
}

/// The same server, answering the person as a contractor with a page.
class _ContractorServer implements PublicProfileStore {
  _ContractorServer(this.server);

  final _Server server;

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    server.calls.add('load');
    return PublicProfile.tryParse(<String, dynamic>{
      'name': 'سلطان',
      'imageUrl': null,
      'kind': 'contractor',
      'city': 'الرياض',
      'joinedAt': '2026-10-01',
      'verified': false,
      'nafathVerified': false,
      'contractorSlug': 'sultan-1',
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': 0, 'avg': null},
        'project': <String, dynamic>{'count': 0, 'avg': null},
        'property': <String, dynamic>{'count': 0, 'avg': null},
        'good': <String, dynamic>{'count': 0, 'avg': null},
      },
    });
  }

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) => server.properties(door, key, cursor: cursor);

  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) => server.listings(door, key, cursor: cursor);

  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) => server.projects(door, key, cursor: cursor);

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError('not opened here');
}
