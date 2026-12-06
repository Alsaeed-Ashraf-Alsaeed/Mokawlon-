// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TWO OF THE OWNER'S PATH-WALK DISPLAY FIXES (25 Nov 2026, first-hand: «1-yes», «3-fix it»; goods batch GO; the third, F46, is goods_go_mine_test.dart):
//   F43  the goods page's «المعلن» line shows the seller's «نفاذ», as the property page shows its publisher's (his rule of 21 Nov: every viewer sees every badge);
//   F44  the moderators' queue cards read «متوفر 8 أمتار طولية» and «متوفر 4 أيام», never «8 متر طولي» / «4 يوم» (Arabic grammar: goods plan §4).
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart' show ListingsPage;
import 'package:real_state/data/api/my_ratings_api.dart' show MyRatingsStore;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteDaysLabel;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000cc01';

Listing _good({String id = _id, String status = 'approved', String dealStatus = 'available', num quantity = 0, String unit = '', num minOrder = 0, bool? nafath,
        bool? publisher}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': _viewer, 'title': 'سلعة للاختبار', 'description': 'وصف كافٍ للاختبار', 'category': 'cement',
      'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 900, 'priceUnit': 'perUnit', 'unit': unit,
      'quantity': quantity, 'minOrder': minOrder, 'specs': <String, dynamic>{}, 'dealStatus': dealStatus,
      // A listing waiting for review says so in one short line of its own when it has no date (the footer's longer sentence overflows the test font's width,
      // which has nothing to do with these cases).
      'date': status == 'pending' ? '' : '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000', 'status': status, 'isActive': true,
      if (nafath != null) 'nafathVerified': nafath,
      if (publisher != null) 'publisherVerified': publisher,
    }, id: id);

Future<void> _pumpApp(WidgetTester tester, Widget home) async {
  tester.view.physicalSize = const Size(1080, 5200);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings extends ListingsCubit {
  _Listings(ListingsOwnerReads owner) : super(listingsOwner: owner);
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

class _NoOwner implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

Future<void> _pumpWithCubits(WidgetTester tester, Widget page, {ListingsOwnerReads? owner}) async {
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(owner ?? _NoOwner())..phone = _viewer;
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(listings.close);
  await _pumpApp(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
        BlocProvider<ListingsCubit>.value(value: listings),
        BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()..phone = _viewer),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: page,
    ),
  );
}

// ---------------------------------------------------------------------------------------------------- F43: the seller's «نفاذ»

/// What the page asks for the seller's public profile: answers [answer] (or throws), and records each read as `<door>:<key>`.
class _Profiles implements PublicProfileStore {
  _Profiles({this.answer, this.fail = false});
  final PublicProfile? answer;
  final bool fail;
  final List<String> loads = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    loads.add('${door.name}:$key');
    if (fail) throw StateError('the network went away');
    return answer;
  }

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError();
  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) => throw UnimplementedError();
  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) => throw UnimplementedError();
  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) => throw UnimplementedError();
}

PublicProfile _profile({required bool nafath, bool verified = false}) => PublicProfile(
      name: 'مورد', imageUrl: null, isContractor: false, city: null, joinedAt: '2026-01-01', verified: verified, nafathVerified: nafath,
      contractorSlug: null, ratings: RatingsSummary.empty,
    );

// ---------------------------------------------------------------------------------------------------- F44: the queue's card

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

ApiClient _client(Object Function(String path) answer) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1',
      build: '34',
      platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String path = req.url.path.replaceFirst('/api/v1', '');
        return http.Response(jsonEncode(path == '/places' ? _places : answer(path)), 200, headers: _json);
      }),
    );

Map<String, dynamic> _queueItem(String offerType, {int quantity = 0, String? unitKey, int minOrder = 0}) => <String, dynamic>{
      'id': _id, 'slug': 'x-$_id', 'title': 'سلعة للمراجعة', 'description': 'وصف السلعة بحالة ممتازة', 'categoryKey': 'cement', 'offerType': offerType,
      'price': 900, 'priceText': '', 'priceUnit': 'perUnit', 'quantity': quantity, 'minOrder': minOrder, 'unitKey': unitKey, 'unitRaw': null,
      'condition': 'isNew', 'status': 'pending', 'reviewNote': '', 'cityId': 7, 'photos': <String>['https://files.test/a.webp'],
      'sellerId': '01a0c1d2-0000-7000-8000-00000000b001', 'sellerName': 'مؤسسة البائع', 'postedAt': '2026-11-01T10:00:00.000Z',
      'updatedAt': '2026-11-01T10:00:00.000Z',
    };

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('F43: the goods page shows its seller\'s «نفاذ», as the property page shows its publisher\'s', () {
    testWidgets('A SELLER WITH «نفاذ»: the mark stands beside «المعلن: مورد», read once through the listing\'s door after the page is up', (WidgetTester tester) async {
      final _Profiles profiles = _Profiles(answer: _profile(nafath: true));
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: profiles));
      expect(find.text('المعلن: \u2068مورد\u2069'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsOneWidget);
      expect(find.text('نفاذ'), findsOneWidget, reason: 'the mark says its name beside the logo, as on the property page');
      expect(profiles.loads, <String>['listing:$_id'], reason: 'one read, through the listing, by the door that serves a live listing\'s seller');
    });

    testWidgets('A SELLER WITHOUT IT, a profile that cannot be read, and a read that fails draw the line as it was: no mark, no number, the name still there',
        (WidgetTester tester) async {
      for (final _Profiles profiles in <_Profiles>[_Profiles(answer: _profile(nafath: false)), _Profiles(), _Profiles(fail: true)]) {
        await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: profiles));
        expect(profiles.loads, hasLength(1), reason: 'CONTROL: the read happened, so «no mark» is its answer');
        expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsNothing);
        expect(find.text('نفاذ'), findsNothing);
        expect(find.text('المعلن: \u2068مورد\u2069'), findsOneWidget);
      }
    });

    testWidgets('A LISTING THAT IS NOT LIVE (sold, or still waiting for review) is not asked for: the door answers a live one only, so the read could only be refused',
        (WidgetTester tester) async {
      for (final Listing l in <Listing>[_good(dealStatus: 'sold'), _good(status: 'pending')]) {
        final _Profiles profiles = _Profiles(answer: _profile(nafath: true));
        await _pumpWithCubits(tester, ListingPage(listing: l, profiles: profiles));
        expect(profiles.loads, isEmpty, reason: '${l.status.name} ${l.dealStatus.name}');
        expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsNothing);
        expect(find.text('المعلن: \u2068مورد\u2069'), findsOneWidget);
      }
    });

    testWidgets('A MODERATOR OPENS A GOOD WAITING FOR REVIEW from the queue: the queue row\'s own flag draws the «نفاذ» (the profile door is not asked of a good that is not live)',
        (WidgetTester tester) async {
      const Widget bar = SizedBox(key: ValueKey<String>('reviewBar'));
      final _Profiles profiles = _Profiles(answer: _profile(nafath: false));
      await _pumpWithCubits(tester, ListingPage(listing: _good(status: 'pending', nafath: true), reviewBar: bar, profiles: profiles));
      expect(find.byKey(const ValueKey<String>('reviewBar')), findsOneWidget, reason: 'CONTROL: this is the review page');
      expect(profiles.loads, isEmpty, reason: 'CONTROL: the profile was not asked, so the mark is the queue\'s');
      expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsOneWidget);
      expect(find.text('المعلن: \u2068مورد\u2069'), findsOneWidget);
      for (final bool? flag in <bool?>[false, null]) {
        await _pumpWithCubits(tester, ListingPage(listing: _good(status: 'pending', nafath: flag), reviewBar: bar, profiles: profiles));
        expect(find.byKey(const ValueKey<String>('reviewBar')), findsOneWidget);
        expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsNothing, reason: 'flag $flag: not verified, or not told');
      }
    });

    // Pathwalk item 50 (the owner, 27 Nov 2026): the platform's own seal beside the seller's name, first of the marks, from the profile when the good is live and from the
    // queue's row (REVIEW A-50-2) on the page a moderator opens for a good still waiting, which the profile door does not answer.
    testWidgets('THE PLATFORM\'S SEAL beside the seller: from the profile of a live good, from the queue\'s row on a good waiting for review, first of the marks, and never from «نفاذ»',
        (WidgetTester tester) async {
      Finder seal() => find.byKey(const ValueKey<String>('listingPublisherVerified'));
      final _Profiles live = _Profiles(answer: _profile(nafath: true, verified: true));
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: live));
      expect(seal(), findsOneWidget, reason: 'a live good, a verified seller');
      expect(find.descendant(of: seal(), matching: find.byKey(const ValueKey<String>('officialBadge-mokawlon'))), findsOneWidget);
      expect(find.text('موثّق'), findsOneWidget, reason: 'the word beside it, as «نفاذ» has its word beside it');
      expect(find.bySemanticsLabel('موثّق من منصة مقاولون'), findsOneWidget);
      expect(tester.getCenter(seal()).dx, greaterThan(tester.getCenter(find.byKey(const ValueKey<String>('listingPublisherNafath'))).dx),
          reason: 'right to left: the platform\'s seal comes before «نفاذ»');

      // «نفاذ» alone gives no platform seal; an unverified seller draws none.
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: _Profiles(answer: _profile(nafath: true))));
      expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsOneWidget, reason: 'CONTROL: «نفاذ» is drawn');
      expect(seal(), findsNothing);

      // A MODERATOR OPENS A GOOD WAITING FOR REVIEW: the profile is not asked, so the row's own flag draws the seal.
      const Widget bar = SizedBox(key: ValueKey<String>('reviewBar'));
      final _Profiles none = _Profiles(answer: _profile(nafath: false, verified: true));
      await _pumpWithCubits(tester, ListingPage(listing: _good(status: 'pending', publisher: true), reviewBar: bar, profiles: none));
      expect(find.byKey(const ValueKey<String>('reviewBar')), findsOneWidget, reason: 'CONTROL: this is the review page');
      expect(none.loads, isEmpty, reason: 'CONTROL: the profile was not asked, so the seal is the queue\'s');
      expect(seal(), findsOneWidget);
      for (final bool? flag in <bool?>[false, null]) {
        await _pumpWithCubits(tester, ListingPage(listing: _good(status: 'pending', publisher: flag, nafath: true), reviewBar: bar, profiles: none));
        expect(find.byKey(const ValueKey<String>('listingPublisherNafath')), findsOneWidget, reason: 'CONTROL: «نفاذ» from the row, as before');
        expect(seal(), findsNothing, reason: 'flag $flag: not verified, or not told (an older server)');
      }
    });

    // The same rule as the property page's (REVIEW N1): a profile that answered is the account as it stands now, the row is a copy read earlier.
    testWidgets('THE LIVE PROFILE WINS OVER THE ROW\'S COPY on the goods page too: «not verified» from the profile beats a stale «verified» on the row, both seals; a profile that did not answer leaves the row',
        (WidgetTester tester) async {
      Finder seal(String key) => find.byKey(ValueKey<String>(key));
      await _pumpWithCubits(tester, ListingPage(listing: _good(publisher: true, nafath: true), profiles: _Profiles(answer: _profile(nafath: false, verified: false))));
      expect(<int>[seal('listingPublisherVerified').evaluate().length, seal('listingPublisherNafath').evaluate().length], <int>[0, 0], reason: 'the profile says neither');
      await _pumpWithCubits(tester, ListingPage(listing: _good(publisher: false, nafath: false), profiles: _Profiles(answer: _profile(nafath: true, verified: true))));
      expect(<int>[seal('listingPublisherVerified').evaluate().length, seal('listingPublisherNafath').evaluate().length], <int>[1, 1], reason: 'the profile says both');
      await _pumpWithCubits(tester, ListingPage(listing: _good(publisher: true, nafath: true), profiles: _Profiles()));
      expect(<int>[seal('listingPublisherVerified').evaluate().length, seal('listingPublisherNafath').evaluate().length], <int>[1, 1], reason: 'no profile answered: the row');
    });

    testWidgets('TAPPING «المعلن» opens the seller\'s profile on a live good, and does nothing on a good that is sold or waiting for review (the door would refuse it)',
        (WidgetTester tester) async {
      final Finder line = find.byKey(const ValueKey<String>('listingPublisherProfile'));
      final _Profiles live = _Profiles(answer: _profile(nafath: false));
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: live));
      expect(live.loads, hasLength(1), reason: 'CONTROL: the profile was read, so the tap has a profile to open');
      await tester.tap(line);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(find.byType(PublicProfilePage), findsOneWidget, reason: 'CONTROL: a live good\'s seller line opens the profile page');

      // A live good whose profile read for the mark failed (a dropped network) still opens the profile: the page asks again, the tap is not dead.
      final _Profiles dropped = _Profiles(fail: true);
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: dropped));
      expect(dropped.loads, hasLength(1), reason: 'the mark\'s read was tried and failed');
      await tester.tap(line);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(find.byType(PublicProfilePage), findsOneWidget, reason: 'a live good opens its seller\'s profile even when the mark\'s read failed');

      for (final Listing l in <Listing>[_good(dealStatus: 'sold'), _good(status: 'pending')]) {
        final _Profiles profiles = _Profiles(answer: _profile(nafath: true));
        await _pumpWithCubits(tester, ListingPage(listing: l, profiles: profiles));
        expect(line, findsOneWidget, reason: '${l.status.name} ${l.dealStatus.name}: the line is still drawn');
        await tester.tap(line);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 800));
        expect(find.byType(PublicProfilePage), findsNothing, reason: '${l.status.name} ${l.dealStatus.name}: a profile the server refuses is not opened');
        expect(profiles.loads, isEmpty);
      }
    });

    testWidgets('THE MARK IS NEVER A NUMBER and the property page\'s other mark («فال», a broker\'s) is not drawn on a good', (WidgetTester tester) async {
      await _pumpWithCubits(tester, ListingPage(listing: _good(), profiles: _Profiles(answer: _profile(nafath: true))));
      expect(find.byKey(const ValueKey<String>('listingFalLicensed')), findsNothing);
      expect(find.textContaining('فال'), findsNothing);
      expect(find.textContaining(RegExp(r'\d{6,}')), findsNothing);
    });
  });

  group('F44: the quantity agrees with its unit', () {
    Future<void> queue(WidgetTester tester, Map<String, dynamic> item) async {
      final ApiClient client = _client((String path) => <String, dynamic>{'items': <Map<String, dynamic>>[item]});
      await _pumpApp(tester, ListingQueueApiPage(queue: ListingQueueApi(client, PlacesApi(client))));
      await tester.pump(const Duration(milliseconds: 300));
    }

    testWidgets('THE MODERATORS\' QUEUE CARD (the owner\'s two): «متوفر 8 أمتار طولية» and «متوفر 4 أيام», never «8 متر طولي» or «4 يوم»', (WidgetTester tester) async {
      await queue(tester, _queueItem('sale', quantity: 8, unitKey: 'متر طولي'));
      expect(find.textContaining('متوفر 8 أمتار طولية'), findsOneWidget);
      expect(find.textContaining('8 متر طولي'), findsNothing);
      await queue(tester, _queueItem('sale', quantity: 4, unitKey: 'يوم'));
      expect(find.textContaining('متوفر 4 أيام'), findsOneWidget);
      expect(find.textContaining('4 يوم '), findsNothing);
      expect(find.textContaining('4 يوم·'), findsNothing);
    });

    testWidgets('THE QUEUE CARD of a wish and of a one: «مطلوب 15 طنًا», «متوفر طن واحد», «متوفر طنان»; the foot line\'s lowest order: «أقل طلب 5 أطنان»',
        (WidgetTester tester) async {
      await queue(tester, _queueItem('wantedBuy', quantity: 15, unitKey: 'طن'));
      expect(find.textContaining('مطلوب 15 طنًا'), findsOneWidget);
      await queue(tester, _queueItem('sale', quantity: 1, unitKey: 'طن'));
      expect(find.textContaining('متوفر طن واحد'), findsOneWidget);
      await queue(tester, _queueItem('sale', quantity: 2, unitKey: 'طن'));
      expect(find.textContaining('متوفر طنان'), findsOneWidget);
      await queue(tester, _queueItem('sale', quantity: 50, unitKey: 'طن', minOrder: 5));
      expect(find.text('أقل طلب 5 أطنان'), findsOneWidget);
    });

    testWidgets('THE APPROVAL SHEET\'S DAY CHIPS read as the property and the ad sheets do, through the one day label: «14 يومًا», «30 يومًا», «90 يومًا», «180 يومًا», never «يوماً»',
        (WidgetTester tester) async {
      await queue(tester, _queueItem('sale', quantity: 8, unitKey: 'متر طولي'));
      await tester.tap(find.text('اعتماد ونشر').first);
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(<String>[for (final Element e in find.byType(ChoiceChip).evaluate()) ((e.widget as ChoiceChip).label as Text).data!].where((String t) => t.contains('يوم')).toList(),
          <String>['14 يومًا', '30 يومًا', '90 يومًا', '180 يومًا'], reason: 'the four runs, in order, each in the words Arabic gives its count');
      // The label every sheet shares, written out: three to ten the plural, eleven to ninety-nine and a hundred and eighty the accusative.
      expect(<String>[for (final int d in <int>[1, 2, 7, 10, 11, 14, 30, 90, 100, 180]) quoteDaysLabel(d)],
          <String>['يوم واحد', 'يومان', '7 أيام', '10 أيام', '11 يومًا', '14 يومًا', '30 يومًا', '90 يومًا', '100 يوم', '180 يومًا']);
    });

    testWidgets('THE GOODS PAGE\'S FACTS: «الكمية المتوفرة» and «أقل كمية للطلب» say their counts the same way, nominative',
        (WidgetTester tester) async {
      await _pumpWithCubits(tester, ListingPage(listing: _good(quantity: 8, unit: 'متر طولي', minOrder: 2), profiles: _Profiles()));
      expect(find.text('الكمية المتوفرة'), findsOneWidget);
      expect(find.text('8 أمتار طولية'), findsOneWidget);
      expect(find.text('أقل كمية للطلب'), findsOneWidget);
      expect(find.text('متران طوليان'), findsOneWidget, reason: 'two, as a label\'s value is: nominative');
      expect(find.text('8 متر طولي'), findsNothing);
      await _pumpWithCubits(tester, ListingPage(listing: _good(quantity: 120, unit: 'متر مربع'), profiles: _Profiles()));
      expect(find.text('120 مترًا مربعًا'), findsOneWidget);
    });
  });
}
