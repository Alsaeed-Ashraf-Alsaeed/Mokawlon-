// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CLOSED GOOD, OPENED BY ITS PARTIES (goods P1b; the owner, 9 Dec 2026: «4-a»): a good sold, rented, or a wish met opens for its
// owner and for each person who took it, and for nobody else, as a closed property has since 25 Nov 2026. The app's half:
//   THE WIRE: the detail is read as whoever asks (a signed-in reader's token goes with it, a guest's read carries none), and
//   `takenByYou` is the server's word, false when absent, under the name backend/core declares.
//   THE PAGE: a closed good offers none of what is for a good still offered: no heart, no «مشاركة», no report, no «قابل للتفاوض», no
//   stars (the property page's rule, pwJ review N4). Its taker's «مراسلة» opens BY THE GOOD, where the server finds their chat; a 404
//   there, or from a read again, is the good gone for them as for a live one (P1a). A live page whose good closes with this viewer as
//   its taker reads again to the closed good, «مراسلة» kept.
//   «المفضلة»: a saved good that closed is left out and its heart kept, as the properties tab (pwJ review B1).
import 'dart:convert';
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/property_page.dart' show kPropertyGoneLine;
import 'package:real_state/ui/pages/saved_page.dart';
import 'package:real_state/ui/widgets/marketplace/save_listing_button.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = kSavedTestAccount, _seller = '+966552160051';
const String _id = '01a0c1d2-0000-7000-8000-00000000ab01';

const Key _goneBar = ValueKey<String>('listing-gone-bar');
const Key _stars = ValueKey<String>('listingPublisherStars');
final Finder _contact = find.text('مراسلة');

/// A good as the detail draws it: [deal] its state, [taken] the server's word that this reader took it.
Listing _good({String id = _id, String owner = _seller, String deal = 'available', bool taken = false, String title = 'حديد تسليح للبيع'}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': owner, 'ownerName': 'مورد', 'contactPhone': '', 'title': title, 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'priceNegotiable': true, 'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved',
      'dealStatus': deal, 'isActive': true, 'takenByYou': taken,
      'ownerRatings': <String, dynamic>{'overall': <String, dynamic>{'count': 3, 'avg': 4.5}},
    }, id: id);

// ------------------------------------------------------------------------------------------------- the wire

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true}],
  'districts': <Map<String, dynamic>>[],
};

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> _detail(String deal, {bool? taken}) => <String, dynamic>{
      'id': _id, 'slug': 'حديد-$_id', 'title': 'حديد تسليح', 'description': 'وصف', 'categoryKey': 'cement', 'offerType': 'sale',
      'offerGroup': 'sale', 'condition': 'isNew', 'quantity': 5, 'unitKey': 'ton', 'price': 100, 'priceUnit': 'perUnit',
      'cityId': 10, 'regionId': 1, 'dealStatus': deal, 'images': <String>[], 'specs': <String, dynamic>{}, 'views': 0,
      'postedAt': '2026-09-23T07:00:00.000Z', 'sellerName': 'مورد',
      if (taken != null) 'takenByYou': taken,
    };

/// The API over a scripted server that answers the detail with [body], each request's sign-in recorded.
ListingsApi _api(MemoryTokenStore tokens, Map<String, dynamic> body, List<String?> bearers) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: tokens,
    clock: () => DateTime.utc(2026, 9, 27, 10),
    client: MockClient((http.Request req) async {
      if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
      bearers.add(req.headers['Authorization']);
      return http.Response(jsonEncode(body), 200, headers: _json);
    }),
  );
  return ListingsApi(client, PlacesApi(client));
}

MemoryTokenStore _signedIn() => MemoryTokenStore(Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2026, 9, 27, 11), refreshToken: 'ref',
    refreshValidUntil: DateTime.utc(2027)));

// ------------------------------------------------------------------------------------------------- the page

/// A door's scripted answer: a [Listing] (found), null (its 404), or anything else, thrown.
Future<Listing?> _answer(Object? a) async {
  if (a == null || a is Listing) return a as Listing?;
  throw a;
}

/// The page's two doors, scripted, and the server's word on whose the good is (P1a's harness).
class _Doors extends ListingsCubit {
  Object? ownDoor, publicDoor;
  final List<String> reads = <String>[];

  @override
  Future<Listing?> mineDetailOrThrow(String id) {
    reads.add('mine');
    return _answer(ownDoor);
  }

  @override
  Future<Listing?> loadByIdOrThrow(String id) {
    reads.add('public');
    return _answer(publicDoor);
  }

  @override
  Future<bool> ownsOnServer(String id) async => false;

  @override
  Future<void> registerListingView(Listing listing) async {}
}

/// The chat behind «مراسلة», as the API's store decides: the detail names no account and no number, so a party is one it can open
/// only by THE GOOD. A tap is answered with [refusal], thrown; each party asked is recorded.
class _Chat implements ChatStore {
  Object refusal = const ApiException(404, 'not_found');
  final List<ChatParty> asked = <ChatParty>[];

  @override
  bool canOpen(ChatParty other) => other.listingId == _id;

  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async {
    asked.add(other);
    throw refusal;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Doors doors, Listing listing, {_Chat? store}) async {
  isGuestUser = false;
  userPhone = _viewer;
  doors.phone = _viewer;
  final ChatCubit chat = ChatCubit(store: store ?? _Chat());
  final UsersCubit users = UsersCubit();
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(doors.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
          BlocProvider<ListingsCubit>.value(value: doors),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: ListingPage(listing: listing)),
      ),
    ),
  ));
  await _frames(tester);
}

Future<void> _pushHeard(WidgetTester tester) async {
  ShownPageNudge.pushHeard();
  await _frames(tester);
}

/// What the bar under the good offers: «مراسلة», the gone line, or nothing.
String _bar() {
  final bool contact = _contact.evaluate().isNotEmpty, gone = find.byKey(_goneBar).evaluate().isNotEmpty;
  if (contact && gone) return 'both';
  return contact ? 'مراسلة' : (gone ? 'gone' : 'none');
}

/// What the page offers of what is for a good still offered, by name, in a fixed order.
List<String> _offered() => <String>[
      if (find.byType(SaveListingButton).evaluate().isNotEmpty) 'heart',
      if (find.byTooltip('مشاركة').evaluate().isNotEmpty) 'share',
      if (find.byType(ModerationMenu).evaluate().isNotEmpty) 'report',
      if (find.text('قابل للتفاوض').evaluate().isNotEmpty) 'negotiable',
      if (find.byKey(_stars).evaluate().isNotEmpty) 'stars',
    ];

const List<String> _everything = <String>['heart', 'share', 'report', 'negotiable', 'stars'];

// ------------------------------------------------------------------------------------------------- «المفضلة»

const String _sold = '01a0c1d2-0000-7000-8000-00000000ab0d';
const String _open = '01a0c1d2-0000-7000-8000-00000000ab0e';
const String _soldTitle = 'خلاطة اشتراها المستخدم بعد حفظها';
const String _openTitle = 'خلاطة ما زالت للبيع';

/// The detail as the server answers it since goods P1b: its taker is answered a closed good, everybody an open one.
class _SavedReads implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  @override
  Future<Listing?> fetchOne(String id) async => id == _sold
      ? _good(id: id, deal: 'sold', taken: true, title: _soldTitle)
      : id == _open
          ? _good(id: id, title: _openTitle)
          : null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final List<SavedIdStore> _savedStores = <SavedIdStore>[SavedContractors.instance, SavedProperties.instance, SavedListings.instance];

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    ModeratorSession.instance.forget();
  });

  group('THE WIRE: the detail is read as whoever asks, and says whether they took the good', () {
    test('a signed-in reader\'s token goes with the detail, and a guest\'s read carries none', () async {
      final List<String?> bearers = <String?>[];
      await _api(_signedIn(), _detail('available'), bearers).fetchOne(_id);
      await _api(MemoryTokenStore(null), _detail('available'), bearers).fetchOne(_id);
      expect(bearers, <String?>['Bearer acc', null], reason: 'a closed good opens for its parties only: the server must know who asks');
    });

    test('takenByYou is the server\'s word, false when it says nothing; a closed good is not live', () async {
      final List<String?> bearers = <String?>[];
      final Listing taken = (await _api(_signedIn(), _detail('sold', taken: true), bearers).fetchOne(_id))!;
      final Listing owners = (await _api(_signedIn(), _detail('sold', taken: false), bearers).fetchOne(_id))!;
      final Listing silent = (await _api(_signedIn(), _detail('sold'), bearers).fetchOne(_id))!;
      expect(<Object?>[taken.dealStatus, taken.takenByYou, taken.isLive], <Object?>[ListingDealStatus.sold, true, false]);
      expect(<bool>[owners.takenByYou, silent.takenByYou], <bool>[false, false], reason: 'a server that says nothing of it: not yours');
      expect(Listing.fromJson(const <String, dynamic>{'takenByYou': 'true'}, id: _id).takenByYou, isFalse,
          reason: 'only a true is a yes');
    });

    test('THE NAME is the detail\'s: backend/core declares takenByYou on LISTING_DETAIL_SCHEMA, and the app reads that key', () {
      final String core = File('../backend/core/src/listing-detail.ts').readAsStringSync();
      final int at = core.indexOf('export const LISTING_DETAIL_SCHEMA = {');
      expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
      expect(core.substring(at, core.indexOf('} as const;', at)), contains("\n    takenByYou: { type: 'boolean' },"),
          reason: 'the detail no longer says who is reading a closed good');
      expect(File('lib/data/api/listings_api.dart').readAsStringSync(), contains("'takenByYou': a['takenByYou'] == true,"),
          reason: 'the app reads another key');
    });
  });

  group('THE PAGE of a closed good: none of what is for a good still offered, and its taker\'s «مراسلة» opens by the good', () {
    testWidgets('its TAKER: no heart, no «مشاركة», no report, no «قابل للتفاوض», no stars; «تم البيع» and «مراسلة», by the good',
        (WidgetTester tester) async {
      final _Chat store = _Chat()..refusal = const ApiException(500, 'internal');
      await _pump(tester, _Doors(), _good(deal: 'sold', taken: true), store: store);
      expect(_offered(), isEmpty);
      expect(find.text('تم البيع'), findsOneWidget, reason: 'where the good stands, in its mode\'s word');
      expect(_bar(), 'مراسلة');
      await tester.tap(_contact);
      await _frames(tester);
      expect(store.asked.map((ChatParty p) => p.listingId), <String>[_id], reason: 'by the good: the server finds THEIR chat');
      await tester.pump(const Duration(seconds: 6)); // the toast leaves
    });

    testWidgets('CONTROL: the same good LIVE offers all of it, and its «مراسلة» by the good', (WidgetTester tester) async {
      await _pump(tester, _Doors(), _good());
      expect(<Object>[_offered(), _bar()], <Object>[_everything, 'مراسلة']);
    });

    testWidgets('a RESERVED good is still offered (a deal under way is not a close): all of it, and «مراسلة» by the good',
        (WidgetTester tester) async {
      await _pump(tester, _Doors(), _good(deal: 'reserved'));
      expect(<Object>[_offered(), _bar()], <Object>[_everything, 'مراسلة']);
    });

    testWidgets('a closed good this viewer did NOT take: no «مراسلة» at all, the store can open no party by it', (WidgetTester tester) async {
      await _pump(tester, _Doors(), _good(deal: 'sold'));
      expect(<Object>[_offered(), _bar()], <Object>[<String>[], 'none']);
    });

    testWidgets('its OWNER: no «مشاركة» on their own closed good either (its link answers everybody else a 404), and no bar',
        (WidgetTester tester) async {
      await _pump(tester, _Doors(), _good(owner: _viewer, deal: 'sold'));
      expect(<Object>[_offered(), _bar()], <Object>[<String>[], 'none']);
    });

    testWidgets('CONTROL: the owner\'s own LIVE good keeps «مشاركة» and «قابل للتفاوض» (the heart and the report are never on one\'s own)',
        (WidgetTester tester) async {
      await _pump(tester, _Doors(), _good(owner: _viewer));
      expect(_offered(), <String>['share', 'negotiable', 'stars']);
    });
  });

  group('THE TAKER\'S GOOD, GONE: a 404 by the good is gone for them as for a live one (P1a)', () {
    setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
    tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

    testWidgets('a tap on their «مراسلة» that meets the server\'s 404: the line in the bar and in the toast', (WidgetTester tester) async {
      final _Chat store = _Chat();
      await _pump(tester, _Doors(), _good(deal: 'sold', taken: true), store: store);
      await tester.tap(_contact);
      await _frames(tester);
      expect(store.asked.map((ChatParty p) => p.listingId), <String>[_id], reason: 'CONTROL: asked, by the good');
      expect(_bar(), 'gone');
      expect(find.text(kPropertyGoneLine), findsNWidgets(2));
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('read again, every door answering 404: «مراسلة» gives way to the gone line', (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, _good(deal: 'sold', taken: true));
      expect(_bar(), 'مراسلة', reason: 'CONTROL');
      await _pushHeard(tester);
      expect(<Object>[doors.reads, _bar()], <Object>[<String>['mine', 'public'], 'gone']);
    });
  });

  testWidgets('A LIVE PAGE WHOSE GOOD CLOSES WITH THIS VIEWER AS ITS TAKER reads again to the closed good: «تم البيع», «مراسلة» kept, '
      'and nothing that is for a good still offered', (WidgetTester tester) async {
    final _Doors doors = _Doors();
    await _pump(tester, doors, _good());
    expect(<Object>[_offered(), _bar()], <Object>[_everything, 'مراسلة'], reason: 'CONTROL: drawn live');
    doors.publicDoor = _good(deal: 'sold', taken: true);
    await _pushHeard(tester);
    expect(doors.reads, <String>['mine', 'public']);
    expect(<Object>[_offered(), _bar(), find.text('تم البيع').evaluate().length], <Object>[<String>[], 'مراسلة', 1]);
  });

  testWidgets('«المفضلة»: a saved good that has CLOSED is not drawn as one still offered, its heart is kept, and an open one beside it '
      'is drawn', (WidgetTester tester) async {
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    await signInSavedStores(_savedStores);
    addTearDown(() => forgetSavedTestRemotes(_savedStores));
    await SavedListings.instance.save(_sold, ownerPhone: kSavedTestAccount);
    await SavedListings.instance.save(_open, ownerPhone: kSavedTestAccount);
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _SavedReads goods = _SavedReads();
    final ListingsCubit listings = ListingsCubit(listingsReads: goods, listingsWrites: goods, listingsOwner: goods);
    final PropertiesCubit properties = PropertiesCubit();
    final UsersCubit users = UsersCubit();
    addTearDown(listings.close);
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<ListingsCubit>.value(value: listings),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: const MaterialApp(home: SavedPage()),
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text(kSavedListingsTab));
    await tester.pumpAndSettle();
    expect(find.text(_openTitle), findsOneWidget, reason: 'CONTROL: the open good is drawn, so the tab is read');
    expect(find.text(_soldTitle), findsNothing, reason: 'a sold good drawn as one still offered, with no heart on its page to take it off');
    expect(SavedListings.instance.contains(_sold), isTrue, reason: 'left out, not unsaved: the heart is kept');
    expect(tester.takeException(), isNull);
  });
}
