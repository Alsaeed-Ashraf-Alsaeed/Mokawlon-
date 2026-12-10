// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear to the users main profile so other
// users can see it»). The doors' paths and signing, the one 404, the body read as the server writes it (and nothing else drawn), the
// same card as the account's own, and the ratings page opened READ ONLY under the person's name with the person's answers kept.
import 'dart:async';
import 'dart:convert';
import 'dart:io' show Directory, File, FileSystemEntity;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> _summary({int count = 2, double? avg = 4.5}) => <String, dynamic>{
      'overall': <String, dynamic>{'count': count, 'avg': avg},
      'project': <String, dynamic>{'count': 1, 'avg': 5.0},
      'property': <String, dynamic>{'count': 1, 'avg': 4.0},
      'good': <String, dynamic>{'count': 0, 'avg': null},
    };

Map<String, dynamic> _body({String kind = 'customer', Object? slug, bool fal = false, bool nafath = false, bool verified = true}) => <String, dynamic>{
      'name': 'سلطان',
      'imageUrl': null,
      'kind': kind,
      'city': 'الرياض',
      'joinedAt': '2026-10-01',
      'verified': verified,
      'nafathVerified': nafath,
      'falVerified': fal,
      'contractorSlug': slug,
      'ratings': _summary(),
    };

Map<String, dynamic> _item(String kind, String id, {Object? reply}) => <String, dynamic>{
      'kind': kind,
      'id': id,
      'thingId': 't-$id',
      'title': 'عنوان $id',
      'rate': 4,
      'body': 'نص $id',
      'writtenAt': '2026-11-12T10:00:00.000Z',
      'reply': reply,
      'repliedAt': reply == null ? null : '2026-11-12T11:00:00.000Z',
      'raterName': 'مقيّم $id',
      'raterImageUrl': null,
    };

class _Wire {
  _Wire(this.answer, {this.signedIn = true});

  final http.Response Function(http.Request) answer;
  final bool signedIn;
  final List<http.Request> requests = <http.Request>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1',
    build: '34',
    platform: 'android',
    tokens: MemoryTokenStore(signedIn
        ? Tokens(
            accountId: 'me',
            accessToken: 'acc',
            accessExpiresAt: DateTime.utc(2030, 12, 31),
            refreshToken: 'ref',
            refreshValidUntil: DateTime.utc(2027),
          )
        : null),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return answer(req);
    }),
  );
  late final PublicProfileApi api = PublicProfileApi(client, places: PlacesApi(client), trades: TradesApi(client));
}

// S-C2: the catalogues a card's ids are read with, and one card of each board as that board's route writes it.
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 100, 'cityId': 11, 'name': 'النهضة'}],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
};
final PlaceNames _names = PlaceNames.fromJson(_places);

Map<String, dynamic> _propertyCard(String id) => <String, dynamic>{
      'id': id, 'slug': 'فيلا-$id', 'title': 'فيلا $id', 'description': 'وصف', 'propertyType': 'villa',
      'offerType': 'sale', 'offerGroup': 'sale', 'advertiserRole': 'owner', 'cityId': 11, 'regionId': 1,
      'districtId': 100, 'districtRaw': null, 'area': 300, 'price': 900, 'priceNegotiable': false,
      'dealStatus': 'available', 'adLicenseNumber': 'L-$id', 'adLicenseExpiry': '2027-12-31',
      'coverImage': null, 'postedAt': '2026-11-10T07:00:00.000Z', 'rooms': 5, 'bedrooms': 4, 'bathrooms': null, 'floors': 2,
    };

Map<String, dynamic> _listingCard(String id) => <String, dynamic>{
      'id': id, 'slug': 'اسمنت-$id', 'title': 'أسمنت $id', 'description': 'وصف', 'categoryKey': 'cement',
      'offerType': 'sale', 'offerGroup': 'sale', 'condition': 'isNew', 'brand': 'ب', 'model': null,
      'quantity': null, 'minOrder': 5, 'unitKey': 'ton', 'unitRaw': null, 'price': null, 'priceText': 'عند الطلب',
      'priceUnit': 'perUnit', 'priceNegotiable': true, 'vatIncluded': false, 'cityId': 11, 'regionId': 1,
      'districtId': 100, 'districtRaw': null, 'deliveryScope': 'city', 'deliveryAvailable': true,
      'dealStatus': 'available', 'coverImage': null, 'postedAt': '2026-11-10T07:00:00.000Z',
    };

Map<String, dynamic> _projectCard(String id) => <String, dynamic>{
      'id': id, 'slug': 'سباكة-$id', 'details': 'تمديد سباكة $id', 'trades': <int>[3], 'photoCount': 0,
      'cityId': 11, 'regionId': 1, 'districtId': null, 'projectTypeKey': null, 'contractScope': null,
      'budgetMin': 5000, 'budgetMax': 15000, 'isUrgent': false, 'applicationsCount': 0,
      'publishedAt': '2026-11-10T07:00:00.000Z', 'views': 3, 'status': 'open',
    };

Property _property(String id) => Property.fromJson(propertyJsonFromApi(_propertyCard(id), _names), id: id, isCard: true);
Listing _listing(String id) => Listing.fromJson(listingJsonFromApi(_listingCard(id), _names), id: id, isCard: true);
AskedService _project(String id) => AskedService.fromJson(requestJsonFromBoard(_projectCard(id), _names, TradeNames.fromJson(_trades)));

/// A store answering from memory, recording what was asked.
class _Store implements PublicProfileStore {
  _Store(this.profile, {this.items = const <RatingItem>[]});

  final PublicProfile? profile;
  final List<RatingItem> items;
  final List<String> calls = <String>[];

  /// S-C2: each list's pages, keyed `list|cursor` ('' for the first); a key not here is an empty last page, one in [failing] throws.
  final Map<String, (List<Object>, String?)> pages = <String, (List<Object>, String?)>{};
  final Set<String> failing = <String>{};

  /// A page in here answers only once its completer is completed: the frames drawn while it is still being read.
  final Map<String, Completer<void>> held = <String, Completer<void>>{};

  Future<ProfileItems<T>> _page<T>(ProfileList list, ProfileDoor door, String key, String? cursor) async {
    final String at = '${list.name}|${cursor ?? ''}';
    calls.add('${list.name} ${door.segment} $key ${cursor ?? '-'}');
    if (held[at] case final Completer<void> hold) await hold.future;
    if (failing.contains(at)) throw const ApiException(500, 'internal');
    final (List<Object>, String?) page = pages[at] ?? (const <Object>[], null);
    return ProfileItems<T>(page.$1.cast<T>().toList(), page.$2);
  }

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) =>
      _page<Property>(ProfileList.properties, door, key, cursor);

  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) =>
      _page<Listing>(ProfileList.listings, door, key, cursor);

  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) =>
      _page<AskedService>(ProfileList.projects, door, key, cursor);

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    calls.add('load ${door.segment} $key');
    return profile;
  }

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => _Ratings(this, door, key);
}

class _Ratings implements MyRatingsStore {
  _Ratings(this.store, this.door, this.key);

  final _Store store;
  final ProfileDoor door;
  final String key;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    store.calls.add('ratings ${door.segment} $key ${kind?.wire ?? 'all'}');
    return RatingsRead(
      summary: store.profile?.ratings ?? RatingsSummary.empty,
      items: <RatingItem>[for (final RatingItem i in store.items) if (kind == null || i.kind == kind) i],
      next: null,
    );
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    store.calls.add('reply ${item.id}');
    return DateTime.utc(2026);
  }
}

Future<void> _pump(WidgetTester tester, Widget page) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: page)),
  ));
  await tester.pumpAndSettle();
}

void main() {
  // The cards' hearts read the device's saved ids.
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('THE DOORS: one route per thing, the key as one segment; a thread, a moderator\'s account door and a rater\'s rated door are '
      'signed, the rest are public reads', () async {
    final _Wire wire = _Wire((_) => http.Response(jsonEncode(_body()), 200, headers: _json));
    final Map<ProfileDoor, String> paths = <ProfileDoor, String>{
      ProfileDoor.property: '/api/v1/profiles/by-property/k%2F1',
      ProfileDoor.listing: '/api/v1/profiles/by-listing/k%2F1',
      ProfileDoor.request: '/api/v1/profiles/by-request/k%2F1',
      ProfileDoor.review: '/api/v1/profiles/by-review/k%2F1',
      ProfileDoor.thread: '/api/v1/profiles/by-thread/k%2F1',
      ProfileDoor.contractor: '/api/v1/profiles/by-contractor/k%2F1',
      ProfileDoor.account: '/api/v1/profiles/by-account/k%2F1',
      ProfileDoor.rated: '/api/v1/profiles/by-rated/k%2F1',
    };
    expect(paths.keys.toSet(), ProfileDoor.values.toSet());
    for (final MapEntry<ProfileDoor, String> door in paths.entries) {
      expect(await wire.api.load(door.key, 'k/1'), isNotNull);
      expect(wire.requests.last.method, 'GET');
      expect(wire.requests.last.url.path, door.value, reason: door.key.name);
    }
    // A guest reads every door but the thread's: nothing is required of it.
    final _Wire guest = _Wire((_) => http.Response(jsonEncode(_body()), 200, headers: _json), signedIn: false);
    expect(await guest.api.load(ProfileDoor.review, 'r1'), isNotNull);
    expect(guest.requests.last.headers['authorization'], isNull);
    expect(ProfileDoor.values.where((ProfileDoor d) => d.signed), <ProfileDoor>[ProfileDoor.thread, ProfileDoor.account, ProfileDoor.rated]);
    // A moderator's door is always signed: the server answers it only to a moderator, and a guest gets 401.
    final _Wire moderator = _Wire((_) => http.Response(jsonEncode(_body()), 200, headers: _json));
    expect(await moderator.api.load(ProfileDoor.account, 'a1'), isNotNull);
    expect(moderator.requests.last.url.path, '/api/v1/profiles/by-account/a1');
    expect(moderator.requests.last.headers['authorization'], 'Bearer acc');
    // So is a rater's (0460): the server names a rating's subject only to the person who wrote it, and a guest gets 401.
    final _Wire rater = _Wire((_) => http.Response(jsonEncode(_body()), 200, headers: _json));
    expect(await rater.api.load(ProfileDoor.rated, 'r1'), isNotNull);
    expect(rater.requests.last.url.path, '/api/v1/profiles/by-rated/r1');
    expect(rater.requests.last.headers['authorization'], 'Bearer acc');
  });

  test('THE ONE MISS: a 404 is «not available» (null); any other failure is a failure, not a missing person', () async {
    final _Wire gone = _Wire((_) => http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404, headers: _json));
    expect(await gone.api.load(ProfileDoor.review, 'r1'), isNull);
    final _Wire down = _Wire((_) => http.Response(jsonEncode(<String, dynamic>{'error': 'internal'}), 500, headers: _json));
    await expectLater(down.api.load(ProfileDoor.review, 'r1'), throwsA(isA<ApiException>()));
  });

  test('THE BODY: read as written; a body without a name, a day or a known kind is not drawn; a slug only for a contractor', () {
    final PublicProfile p = PublicProfile.tryParse(_body(kind: 'contractor', slug: 'sultan-1'))!;
    expect(p.name, 'سلطان');
    expect(p.isContractor, isTrue);
    expect(p.city, 'الرياض');
    expect(p.joinedAt, '2026-10-01');
    expect(p.verified, isTrue);
    expect(p.nafathVerified, isFalse);
    expect(p.contractorSlug, 'sultan-1');
    expect(p.ratings.overall.count, 2);
    expect(p.ratings.overall.avg, 4.5);
    expect(PublicProfile.tryParse(_body(slug: 'x'))!.contractorSlug, isNull, reason: 'a customer has no contractor page');
    expect(PublicProfile.tryParse(<String, dynamic>{..._body(), 'name': ''}), isNull);
    expect(PublicProfile.tryParse(<String, dynamic>{..._body(), 'joinedAt': null}), isNull);
    expect(PublicProfile.tryParse(<String, dynamic>{..._body(), 'kind': 'admin'}), isNull);
    expect(PublicProfile.tryParse(<String, dynamic>{..._body(), 'city': null})!.city, isNull);
  });

  test('THE LIST: the same body as /me/ratings, through the same door; nothing is ever sent to answer', () async {
    final _Wire wire = _Wire((_) => http.Response(
        jsonEncode(<String, dynamic>{'summary': _summary(), 'items': <dynamic>[_item('good', 'g1', reply: 'شكرًا')], 'nextCursor': 'c2'}),
        200,
        headers: _json));
    final MyRatingsStore list = wire.api.ratings(ProfileDoor.contractor, 'sultan-1');
    final RatingsRead read = await list.page(kind: RatingKind.good, cursor: 'c1');
    expect(wire.requests.last.url.path, '/api/v1/profiles/by-contractor/sultan-1/ratings');
    expect(wire.requests.last.url.queryParameters, <String, String>{'kind': 'good', 'cursor': 'c1'});
    expect(read.items.single.reply, 'شكرًا', reason: 'the person\'s own answer is kept');
    expect(read.next, 'c2');
    final int sent = wire.requests.length;
    await expectLater(list.reply(read.items.single, 'x'), throwsUnsupportedError);
    expect(wire.requests.length, sent);
  });

  testWidgets('THE PAGE: who, the kind, the city, since when, the verification, and THE SAME CARD as the account\'s own', (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()));
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    expect(store.calls, <String>['load by-review r1', 'properties by-review r1 -'], reason: 'the profile, then the first tab\'s first page');
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text(kPublicCustomer), findsOneWidget);
    expect(kPublicCustomer, 'صاحب مشروع أو عقار', reason: 'the word the signup and the account\'s own profile use (phone, 12 Nov 2026)');
    expect(find.text(kPublicContractor), findsNothing);
    expect(find.text('الرياض'), findsOneWidget);
    expect(find.text('عضو منذ 2026-10-01'), findsOneWidget);
    // The account is verified (the fixture says so), and the platform's own seal is drawn nowhere (legal issue 17; the owner, 10 Dec 2026:
    // «don't display the mokalwon verifcation badge only»): no marks row for it, no word, no rosette, no chip.
    expect(PublicProfile.tryParse(_body())!.verified, isTrue, reason: 'CONTROL: a verified account');
    expect(find.byKey(const ValueKey<String>('publicProfileMarks')), findsNothing);
    expect(find.text('موثّق'), findsNothing);
    expect(find.bySemanticsLabel('موثّق من منصة مقاولون'), findsNothing);
    expect(find.text('حساب موثق'), findsNothing, reason: 'nor the chip it once replaced');
    expect(find.byIcon(Icons.verified), findsNothing, reason: 'no rosette and no plain tick');
    expect(find.byKey(const ValueKey<String>('officialBadge-nafath')), findsNothing, reason: 'not verified, no «نفاذ»');
    expect(find.byKey(const ValueKey<String>('officialBadge-fal')), findsNothing, reason: 'no FAL, no «فال»');
    expect(find.byType(RatingsOverallCard), findsOneWidget);
    expect(find.text('4.5'), findsOneWidget);
    expect(find.text('من تقييمين'), findsOneWidget);
  });

  testWidgets('THE CARD OPENS EVERY RATING, READ ONLY: the person\'s name on top, no button to answer, the answers given kept', (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()), items: <RatingItem>[
      RatingItem.tryParse(_item('project', 'p1'))!,
      RatingItem.tryParse(_item('good', 'g1', reply: 'شكرًا لك'))!,
    ]);
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    await tester.tap(find.byType(RatingsOverallCard));
    await tester.pumpAndSettle();
    expect(find.byType(RatingsPage), findsOneWidget);
    expect(find.text('تقييمات \u2068سلطان\u2069'), findsOneWidget);
    expect(find.text(kRatingsTitle), findsNothing, reason: 'a public page is not «تقييماتي»');
    expect(store.calls, contains('ratings by-review r1 all'));
    expect(find.text('عنوان p1'), findsOneWidget);
    expect(find.text('رد على التقييم'), findsNothing, reason: 'a public page offers no answer, even to an unanswered rating');
    expect(find.text('شكرًا لك'), findsOneWidget);
    expect(find.text('رد \u2068سلطان\u2069'), findsOneWidget);
    expect(store.calls.where((String c) => c.startsWith('reply')), isEmpty);
  });

  testWidgets('A MISS IS ONE LINE, and a failure offers another try', (WidgetTester tester) async {
    await _pump(tester, PublicProfilePage(door: ProfileDoor.thread, thing: 't1', store: _Store(null)));
    expect(find.text(kPublicProfileGone), findsOneWidget);
    expect(find.byType(RatingsOverallCard), findsNothing);
  });

  test('EVERY DOOR HAS ITS ENTRY, each through its own thing: the chat header, a property\'s publisher, a listing\'s seller, a '
      'request\'s customer, a rating\'s rater, and the contractor page (the screens are heavy, so this reads their source)', () {
    String src(String path) => File(path).readAsStringSync();
    final Map<String, String> entries = <String, String>{
      'lib/ui/pages/chat_room_page.dart': 'PublicProfilePage(door: ProfileDoor.thread, thing: widget.chatId)',
      // The profile already read for the row's avatar travels with it (taker, 12 Nov: the publisher's picture on the ad).
      'lib/ui/pages/property_page.dart': 'PublicProfilePage(door: ProfileDoor.property, thing: property.id, initial: _publisherProfile',
      'lib/ui/pages/listing_page.dart': 'PublicProfilePage(door: ProfileDoor.listing, thing: listing.id, initial: _sellerProfile',
      // A rating the reader gave, from the notice of a reply to it (0460): the rated person's ratings page, on that rating.
      'lib/ui/pages/notifications_page.dart': 'publicRatingsPage(profiles, ProfileDoor.rated, id,',
      'lib/ui/pages/full_asked_service_page.dart': 'PublicProfilePage(door: ProfileDoor.request, thing: widget.askedService.apiId)',
      'lib/ui/pages/ratings_page.dart': 'PublicProfilePage(door: ProfileDoor.review, thing: item.id)',
      'lib/ui/pages/each_worker_page.dart': 'PublicRatingsCard(door: ProfileDoor.contractor, thing: eachWorker!.slug',
    };
    for (final MapEntry<String, String> e in entries.entries) {
      expect(src(e.key), contains(e.value), reason: '${e.key} no longer opens the profile through its own thing');
    }
    // Every door the server has is entered from somewhere in the app, and through no other thing.
    final Set<String> used = <String>{};
    for (final FileSystemEntity f in Directory('lib/ui').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      for (final RegExpMatch m in RegExp(r'\(door: ProfileDoor\.(\w+), thing: |publicRatingsPage\(\w+, ProfileDoor\.(\w+), ')
          .allMatches(f.readAsStringSync())) {
        used.add(m[1] ?? m[2]!);
      }
    }
    expect(used, <String>{for (final ProfileDoor d in ProfileDoor.values) d.name});
  });

  testWidgets('A RATER\'S AVATAR on the ratings page opens the rater\'s profile through that rating (by-review)', (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()), items: <RatingItem>[RatingItem.tryParse(_item('property', 'h1'))!]);
    await _pump(tester, RatingsPage(store: store.ratings(ProfileDoor.review, 'r0'), readOnly: true, title: 'x'));
    await tester.tap(find.descendant(of: find.byType(GestureDetector), matching: find.byType(CircleAvatar)).first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    final PublicProfilePage opened = tester.widget<PublicProfilePage>(find.byType(PublicProfilePage));
    expect(opened.door, ProfileDoor.review);
    expect(opened.thing, 'h1');
  });
  // ---- S-C2: what the person publishes (owner item 14, a FULL profile) ----

  test('S-C2 THE LISTS\' WIRE: one route per list under the profile\'s door, `cursor` the only query, signed as the profile is; each '
      'card read by its board\'s parser; a card with no address dropped; the one 404 an empty list; any other failure a failure', () async {
    http.Response answer(http.Request req) {
      final String p = req.url.path;
      if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
      if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
      final Map<String, Object?> body = switch (p.split('/').last) {
        'properties' => <String, Object?>{'items': <Object?>[_propertyCard('a'), <String, dynamic>{..._propertyCard('x'), 'id': ''}], 'nextCursor': 'c2'},
        'listings' => <String, Object?>{'items': <Object?>[_listingCard('b')], 'nextCursor': null},
        'projects' => <String, Object?>{'items': <Object?>[_projectCard('p')], 'nextCursor': ''},
        _ => <String, Object?>{},
      };
      return http.Response(jsonEncode(body), 200, headers: _json);
    }

    final _Wire wire = _Wire(answer);
    final ProfileItems<Property> props = await wire.api.properties(ProfileDoor.listing, 'k/1', cursor: 'c1');
    // the last request to the profile (a catalogue may be read after it, once)
    http.Request lastOf(_Wire w) => w.requests.lastWhere((http.Request r) => r.url.path.contains('/profiles/'));
    final http.Request asked = lastOf(wire);
    expect(asked.method, 'GET');
    expect(asked.url.path, '/api/v1/profiles/by-listing/k%2F1/properties');
    expect(asked.url.queryParameters, <String, String>{'cursor': 'c1'});
    expect(asked.headers['authorization'], 'Bearer acc', reason: 'signed when there is an account: a blocked person\'s list is empty');
    expect(props.items.map((Property p) => '${p.id} ${p.title} ${p.city}').toList(), <String>['a فيلا a الخرج'],
        reason: 'the board\'s parser (the city\'s NAME from its id); the card with no address is not drawn');
    expect(props.next, 'c2');

    final ProfileItems<Listing> goods = await wire.api.listings(ProfileDoor.review, 'r1');
    expect(lastOf(wire).url.path, '/api/v1/profiles/by-review/r1/listings');
    expect(lastOf(wire).url.queryParameters, isEmpty, reason: 'the first page sends no cursor');
    expect(goods.items.map((Listing l) => '${l.id} ${l.title}').toList(), <String>['b أسمنت b']);
    expect(goods.next, isNull);

    final ProfileItems<AskedService> projects = await wire.api.projects(ProfileDoor.request, 'q1');
    expect(lastOf(wire).url.path, '/api/v1/profiles/by-request/q1/projects');
    expect(projects.items.single.apiId, 'p');
    expect(projects.items.single.services, <String>['سباكة'], reason: 'the trades\' ids read as the catalogue\'s labels');
    expect(projects.next, isNull, reason: 'an empty cursor is the end');

    // A guest reads every door but the thread's unsigned; the thread's is always signed.
    final _Wire guest = _Wire(answer, signedIn: false);
    await guest.api.listings(ProfileDoor.contractor, 's');
    expect(lastOf(guest).headers['authorization'], isNull);
    final _Wire party = _Wire(answer);
    await party.api.projects(ProfileDoor.thread, 't1');
    expect(lastOf(party).url.path, '/api/v1/profiles/by-thread/t1/projects');
    expect(lastOf(party).headers['authorization'], 'Bearer acc');

    final _Wire gone = _Wire((http.Request req) => req.url.path.endsWith('/places')
        ? http.Response(jsonEncode(_places), 200, headers: _json)
        : http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404, headers: _json));
    final ProfileItems<Property> none = await gone.api.properties(ProfileDoor.review, 'r1');
    expect(<Object?>[none.items, none.next], <Object?>[isEmpty, isNull]);
    final _Wire down = _Wire((_) => http.Response(jsonEncode(<String, dynamic>{'error': 'internal'}), 500, headers: _json));
    await expectLater(down.api.listings(ProfileDoor.review, 'r1'), throwsA(isA<ApiException>()));
  });

  testWidgets('S-C2 THE TAB SHOWN FIRST is the kind of thing the profile was reached through; the property ads otherwise', (WidgetTester tester) async {
    final Map<ProfileDoor, String> first = <ProfileDoor, String>{
      ProfileDoor.property: 'properties', ProfileDoor.listing: 'listings', ProfileDoor.request: 'projects',
      ProfileDoor.review: 'properties', ProfileDoor.thread: 'properties', ProfileDoor.contractor: 'properties',
      ProfileDoor.account: 'properties', ProfileDoor.rated: 'properties',
    };
    expect(first.keys.toSet(), ProfileDoor.values.toSet());
    for (final MapEntry<ProfileDoor, String> e in first.entries) {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      await _pump(tester, PublicProfilePage(key: UniqueKey(), door: e.key, thing: 'k', store: store));
      expect(store.calls, <String>['load ${e.key.segment} k', '${e.value} ${e.key.segment} k -'], reason: e.key.name);
      final ChoiceChip shown = tester.widget<ChoiceChip>(find.ancestor(of: find.text(kPublicListTabs[firstProfileList(e.key)]!), matching: find.byType(ChoiceChip)));
      expect(shown.selected, isTrue, reason: e.key.name);
      expect(kPublicListTabs[firstProfileList(e.key)], kPublicListTabs[ProfileList.values.byName(e.value)]);
    }
  });

  testWidgets('S-C2 THE TABS: each list drawn with ITS BOARD\'S CARD; a tab read the first time it is shown and kept, so going back reads '
      'nothing; an empty tab says so', (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()));
    store.pages['properties|'] = (<Object>[_property('a'), _property('b')], null);
    store.pages['projects|'] = (<Object>[_project('p')], null);
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    expect(<String>[for (final ProfileList l in ProfileList.values) kPublicListTabs[l]!], <String>['العقارات', 'إعلانات السوق', 'المشاريع']);
    await tester.scrollUntilVisible(find.text('فيلا b'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.byType(PropertyListTile), findsNWidgets(2));
    expect(find.text('فيلا a'), findsOneWidget);

    await tester.scrollUntilVisible(find.text(kPublicListTabs[ProfileList.listings]!), -200, scrollable: find.byType(Scrollable).first);
    // Centred before the tap: «visible» can mean under the bar, and the seal row above the chips moved the tabs a little (item 50).
    await Scrollable.ensureVisible(tester.element(find.text(kPublicListTabs[ProfileList.listings]!)), alignment: 0.5);
    await tester.pumpAndSettle();
    await tester.tap(find.text(kPublicListTabs[ProfileList.listings]!));
    await tester.pumpAndSettle();
    expect(find.text(kPublicListEmpty[ProfileList.listings]!), findsOneWidget);
    expect(find.byType(PropertyListTile), findsNothing);
    expect(find.byType(ListingListTile), findsNothing);

    await tester.tap(find.text(kPublicListTabs[ProfileList.projects]!));
    await tester.pumpAndSettle();
    expect(find.byType(ProjectCard), findsOneWidget);

    await tester.tap(find.text(kPublicListTabs[ProfileList.properties]!));
    await tester.pumpAndSettle();
    expect(find.byType(PropertyListTile), findsWidgets);
    expect(store.calls, <String>['load by-review r1', 'properties by-review r1 -', 'listings by-review r1 -', 'projects by-review r1 -'],
        reason: 'each tab read ONCE: going back to one already shown reads nothing again');
    expect(kPublicListEmpty.keys.toSet(), ProfileList.values.toSet());
  });

  testWidgets('S-C2 «عرض المزيد»: shown only while the server has a next page, reads it with THAT TAB\'S cursor, and appends',
      (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()));
    store.pages['listings|'] = (<Object>[_listing('g1')], 'cur-g');
    store.pages['listings|cur-g'] = (<Object>[_listing('g2')], null);
    store.pages['properties|'] = (<Object>[_property('a')], 'cur-p');
    await _pump(tester, PublicProfilePage(door: ProfileDoor.listing, thing: 'L', store: store));
    final Finder more = find.text(kPublicListMore);
    await tester.scrollUntilVisible(more, 200, scrollable: find.byType(Scrollable).first);
    expect(find.byType(ListingListTile), findsOneWidget);
    await tester.tap(more);
    await tester.pumpAndSettle();
    expect(store.calls.last, 'listings by-listing L cur-g');
    await tester.scrollUntilVisible(find.text('أسمنت g2'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.byType(ListingListTile), findsNWidgets(2), reason: 'the next page is added under the first');
    // To the very end of the page, where the button would be (a sliver below the screen is not built, so a look from higher up
    // would find nothing whether the button were there or not).
    await tester.fling(find.byType(Scrollable).first, const Offset(0, -4000), 4000);
    await tester.pumpAndSettle();
    expect(find.text('أسمنت g2'), findsOneWidget, reason: 'the end of the list is on screen');
    expect(more, findsNothing, reason: 'the last page has no next');
    // The other tab keeps its own cursor: its first read sends none, and its «عرض المزيد» sends its own.
    await tester.scrollUntilVisible(find.text(kPublicListTabs[ProfileList.properties]!), -200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text(kPublicListTabs[ProfileList.properties]!));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'properties by-listing L -');
    await tester.scrollUntilVisible(more, 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(more);
    await tester.pumpAndSettle();
    expect(store.calls.last, 'properties by-listing L cur-p');
  });

  testWidgets('S-C2 A FAILED READ says so and offers another try, which reads the same page again; the header stays', (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body()));
    store.failing.add('properties|');
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    expect(find.text('سلطان'), findsOneWidget);
    await tester.scrollUntilVisible(find.text(kPublicListFailed), 200, scrollable: find.byType(Scrollable).first);
    store.failing.clear();
    store.pages['properties|'] = (<Object>[_property('a')], null);
    await tester.tap(find.text(kPublicProfileRetry));
    await tester.pumpAndSettle();
    expect(store.calls.where((String c) => c == 'properties by-review r1 -').length, 2);
    expect(find.text(kPublicListFailed), findsNothing);
    await tester.scrollUntilVisible(find.text('فيلا a'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.byType(PropertyListTile), findsOneWidget);
  });

  test('S-C2 A CARD OPENS AS ITS BOARD OPENS IT (the detail pages are heavy, so this reads the source)', () {
    final String page = File('lib/ui/pages/public_profile_page.dart').readAsStringSync();
    // ... each with its status, «متاح» as well as «محجوز» (taker, 12 Nov: «with the status of all the listings»).
    expect(page, contains('Property p => PropertyListTile(property: p, onTap: () => openPropertyPage(context, p), showAvailable: true),'));
    expect(page, contains('Listing l => ListingListTile(listing: l, onTap: () => openListingPage(context, l), showAvailable: true),'));
    expect(page, contains('BlocProvider<UsersCubit>.value(value: users, child: FullAskedServcePoge(askedService: project))'));
  });

  // The owner, 12 Nov 2026: a tap on whoever published something shows their profile, «for contractor the current profile
  // page is good but also add their listings with the status of all the listings». Every door goes through this page, so a
  // contractor reached through ANY of them is shown their contractor page.
  group('a contractor is shown their contractor page', () {
    testWidgets('a contractor with a page: the page is opened in place with their slug, and the general profile is never drawn',
        (WidgetTester tester) async {
      final List<String> opened = <String>[];
      final _Store store = _Store(PublicProfile.tryParse(_body(kind: 'contractor', slug: 'sultan-1')));
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: PublicProfilePage(
            door: ProfileDoor.property,
            thing: 'p1',
            store: store,
            openContractor: (BuildContext context, String slug) async {
              opened.add(slug);
              return true;
            },
          ),
        ),
      ));
      await tester.pump();
      await tester.pump();
      expect(opened, <String>['sultan-1']);
      expect(find.text('سلطان'), findsNothing, reason: 'the general profile does not flash before the contractor page');
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(store.calls.where((String c) => c.startsWith('properties') || c.startsWith('listings') || c.startsWith('projects')),
          isEmpty, reason: 'nothing of the general page is read');
    });

    testWidgets('when the contractor page cannot be built, the general profile is shown, never nothing', (WidgetTester tester) async {
      final List<String> opened = <String>[];
      await _pump(
        tester,
        PublicProfilePage(
          door: ProfileDoor.listing,
          thing: 'l1',
          store: _Store(PublicProfile.tryParse(_body(kind: 'contractor', slug: 'sultan-1'))),
          openContractor: (BuildContext context, String slug) async {
            opened.add(slug);
            return false;
          },
        ),
      );
      expect(opened, <String>['sultan-1']);
      expect(find.text('سلطان'), findsOneWidget);
      expect(find.text(kPublicContractor), findsOneWidget);
    });

    testWidgets('a customer, and a contractor with no page (no slug), stay on the general profile; the opener is not asked',
        (WidgetTester tester) async {
      for (final Map<String, dynamic> body in <Map<String, dynamic>>[_body(), _body(kind: 'contractor')]) {
        final List<String> opened = <String>[];
        await _pump(
          tester,
          PublicProfilePage(
            key: UniqueKey(),
            door: ProfileDoor.thread,
            thing: 't1',
            store: _Store(PublicProfile.tryParse(body)),
            openContractor: (BuildContext context, String slug) async {
              opened.add(slug);
              return true;
            },
          ),
        );
        expect(opened, isEmpty, reason: '${body['kind']}');
        expect(find.text('سلطان'), findsOneWidget);
      }
    });

    testWidgets('a profile handed in is not read again (the ad\'s publisher row already read it)', (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      await _pump(tester, PublicProfilePage(door: ProfileDoor.property, thing: 'p1', store: store, initial: PublicProfile.tryParse(_body())));
      expect(store.calls.where((String c) => c.startsWith('load')), isEmpty);
      expect(find.text('سلطان'), findsOneWidget);
    });

    test('the default opener needs the app\'s UsersCubit and goes there by the slug, replacing the route', () {
      final String src = File('lib/ui/pages/public_profile_page.dart').readAsStringSync();
      expect(src, contains('this.openContractor = openContractorPageInPlace,'));
      expect(src, contains('worker = await users.loadProfile(slug);'));
      expect(src, contains('Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => EachWorkerPage(worker: worker!)));'));
    });
  });

  group('each ad on a person\'s lists shows its status', () {
    testWidgets('a property: «متاح» when available, «محجوز» (and no «متاح») when reserved', (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      final Property reserved = Property.fromJson(
          propertyJsonFromApi(<String, dynamic>{..._propertyCard('b'), 'dealStatus': 'reserved'}, _names), id: 'b', isCard: true);
      store.pages['properties|'] = (<Object>[_property('a'), reserved], null);
      await _pump(tester, PublicProfilePage(door: ProfileDoor.property, thing: 'a', store: store));
      await tester.scrollUntilVisible(find.byKey(const ValueKey<String>('propertyStatusAvailable')), 200, scrollable: find.byType(Scrollable).first);
      await tester.scrollUntilVisible(find.text('محجوز'), 200, scrollable: find.byType(Scrollable).first);
      expect(find.text('محجوز'), findsOneWidget, reason: 'the reserved one says so');
      expect(find.text('متاح'), findsOneWidget, reason: 'and only the available one says «متاح»');
    });

    testWidgets('a good: the same', (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      final Listing reserved = Listing.fromJson(
          listingJsonFromApi(<String, dynamic>{..._listingCard('b'), 'dealStatus': 'reserved'}, _names), id: 'b', isCard: true);
      store.pages['listings|'] = (<Object>[_listing('a'), reserved], null);
      await _pump(tester, PublicProfilePage(door: ProfileDoor.listing, thing: 'a', store: store));
      await tester.scrollUntilVisible(find.byKey(const ValueKey<String>('listingStatusAvailable')), 200, scrollable: find.byType(Scrollable).first);
      await tester.scrollUntilVisible(find.text('محجوز'), 200, scrollable: find.byType(Scrollable).first);
      expect(find.text('محجوز'), findsOneWidget);
      expect(find.text('متاح'), findsOneWidget);
    });

    testWidgets('the boards keep «محجوز» alone: a card without the switch shows no «متاح»', (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(body: ListView(children: <Widget>[
            PropertyListTile(property: _property('a'), onTap: () {}),
            ListingListTile(listing: _listing('b'), onTap: () {}),
          ])),
        ),
      ));
      expect(find.byKey(const ValueKey<String>('propertyStatusAvailable')), findsNothing);
      expect(find.byKey(const ValueKey<String>('listingStatusAvailable')), findsNothing);
    });
  });

  // taker, 13 Nov 2026, the contractor page on Small_Phone: a tab chosen with the chips near the top of the screen drew a
  // spinner or a shorter list, the page got shorter, the scroll was pulled back, and the new rows landed below the screen.
  group('choosing a tab keeps the page where it stood', () {
    Finder chip(ProfileList l) => find.text(kPublicListTabs[l]!);
    ScrollPosition pageOf(WidgetTester tester) => tester.state<ScrollableState>(find.byType(Scrollable).first).position;
    double screenBottom(WidgetTester tester) => tester.getBottomLeft(find.byType(Scrollable).first).dy;
    List<Object> ads(int n) => <Object>[for (int i = 0; i < n; i++) _property('$i')];

    testWidgets('a tab with fewer rows, chosen with the chips at the top: the chips stay under the finger on the frame it is read '
        'on and once read, and its line comes in under them on the screen', (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      store.pages['properties|'] = (ads(4), null);
      final Completer<void> reading = Completer<void>();
      store.held['listings|'] = reading;
      await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
      await tester.ensureVisible(chip(ProfileList.listings));
      await tester.pumpAndSettle();
      final double at = tester.getTopLeft(chip(ProfileList.listings)).dy;
      final ScrollPosition page = pageOf(tester);
      // CONTROL: the page stands where the new tab alone could not hold it: the empty tab's line and the page's end are far
      // shorter than the screen under the chips, so without room the scroll would be pulled back.
      expect(page.pixels, greaterThan(0));
      expect(at, lessThan(screenBottom(tester) / 4), reason: 'the chips near the top of the screen');

      await tester.tap(chip(ProfileList.listings));
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsOneWidget, reason: 'the tab is still being read');
      expect(tester.getTopLeft(chip(ProfileList.listings)).dy, moreOrLessEquals(at), reason: 'the frame it is read on');
      reading.complete();
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(chip(ProfileList.listings)).dy, moreOrLessEquals(at), reason: 'once read');
      final Finder line = find.text(kPublicListEmpty[ProfileList.listings]!);
      expect(line, findsOneWidget);
      expect(tester.getTopLeft(line).dy, greaterThan(at), reason: 'under the chips');
      expect(tester.getBottomLeft(line).dy, lessThan(screenBottom(tester)), reason: 'on the screen');
    });

    testWidgets('each choice holds the page where it stood THEN: a later choice, further down the page, is held too',
        (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      store.pages['properties|'] = (ads(4), null);
      store.pages['projects|'] = (<Object>[_project('p')], null);
      await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
      // First, with the chips low on the screen (scrollUntilVisible leaves them at the top: the page is moved back down from
      // there); then back to the ads.
      await tester.scrollUntilVisible(chip(ProfileList.projects), 100, scrollable: find.byType(Scrollable).first);
      final ScrollPosition page = pageOf(tester);
      page.jumpTo((page.pixels - page.viewportDimension * 0.6).clamp(0.0, page.pixels).toDouble());
      await tester.pumpAndSettle();
      final double low = page.pixels;
      expect(tester.getTopLeft(chip(ProfileList.projects)).dy, greaterThan(screenBottom(tester) / 3),
          reason: 'CONTROL: the first choice is made with the chips low on the screen');
      await tester.tap(chip(ProfileList.projects));
      await tester.pumpAndSettle();
      await tester.tap(chip(ProfileList.properties));
      await tester.pumpAndSettle();
      // Then with the chips at the top, further down than the first choice.
      await tester.ensureVisible(chip(ProfileList.listings));
      await tester.pumpAndSettle();
      expect(pageOf(tester).pixels, greaterThan(low), reason: 'CONTROL: the second choice stands further down than the first');
      final double at = tester.getTopLeft(chip(ProfileList.listings)).dy;
      await tester.tap(chip(ProfileList.listings));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(chip(ProfileList.listings)).dy, moreOrLessEquals(at));
      expect(find.text(kPublicListEmpty[ProfileList.listings]!), findsOneWidget);
    });

    testWidgets('no room is added before a tab is chosen, nor once the rows reach: the page ends with its last row', (WidgetTester tester) async {
      final _Store store = _Store(PublicProfile.tryParse(_body()));
      store.pages['properties|'] = (ads(6), null);
      await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
      Future<double> gapAtTheEnd() async {
        final ScrollPosition page = pageOf(tester);
        page.jumpTo(page.maxScrollExtent);
        await tester.pumpAndSettle();
        return screenBottom(tester) - tester.getBottomLeft(find.byType(PropertyListTile).last).dy;
      }

      // Under the last row, only the page's own end (24.h) and the card's margin.
      final double natural = await gapAtTheEnd();
      expect(natural, lessThan(60), reason: 'before any choice');
      // A shorter tab chosen with the chips at the top, then the ads again: once they reach past the screen, the room is gone.
      await tester.scrollUntilVisible(chip(ProfileList.listings), -200, scrollable: find.byType(Scrollable).first);
      await tester.pumpAndSettle();
      await tester.tap(chip(ProfileList.listings));
      await tester.pumpAndSettle();
      await tester.tap(chip(ProfileList.properties));
      await tester.pumpAndSettle();
      expect(await gapAtTheEnd(), moreOrLessEquals(natural), reason: 'the rows reach past where the page stood');
    });
  });

  testWidgets('a broker whose FAL is current: «مرخّص من فال» beside the other marks, a badge only (0488; the owner, 18 Nov 2026: «yes»)',
      (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body(fal: true)));
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    // Under the name (the owner, 19 Nov 2026): the badge and «فال» beside it.
    expect(find.byKey(const ValueKey<String>('officialBadge-fal')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('publicProfileMarks')), matching: find.text('فال')), findsOneWidget);
    expect(find.bySemanticsLabel(kFalLicensed), findsOneWidget, reason: 'read aloud in the property page\'s words');
    expect(PublicProfile.tryParse(_body())!.falVerified, isFalse, reason: 'CONTROL: the parse');
  });

  // ITEM 50, as legal issue 17 left it (the owner, 10 Dec 2026: «don't display the mokalwon verifcation badge only»): «نفاذ», then «فال»,
  // whichever of them the person has; the platform's seal for nobody, a verified account included.
  testWidgets('THE MARKS ARE IN ONE ORDER: «نفاذ», «فال» (right to left), and the platform\'s for nobody, verified or not',
      (WidgetTester tester) async {
    final Finder marks = find.byKey(const ValueKey<String>('publicProfileMarks'));
    Finder inMarks(String key) => find.descendant(of: marks, matching: find.byKey(ValueKey<String>('officialBadge-$key')));
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: _Store(PublicProfile.tryParse(_body(nafath: true, fal: true)))));
    final List<double> x = <double>[for (final String k in <String>['nafath', 'fal']) tester.getCenter(inMarks(k)).dx];
    expect(x[0] > x[1], isTrue, reason: 'in a right-to-left line the first is the rightmost: «نفاذ», «فال» (x: $x)');
    expect(find.descendant(of: marks, matching: find.byIcon(Icons.verified)).evaluate().length, 2, reason: 'the two state seals and nothing else');
    expect(find.bySemanticsLabel('موثّق من منصة مقاولون'), findsNothing);
    // Verified by the platform alone: nothing to show, so no marks row.
    await _pump(tester, PublicProfilePage(key: UniqueKey(), door: ProfileDoor.review, thing: 'r1', store: _Store(PublicProfile.tryParse(_body()))));
    expect(find.text('سلطان'), findsOneWidget, reason: 'CONTROL: the page is drawn');
    expect(marks, findsNothing);
    // «نفاذ» and «فال» without the platform's check: the same two, and no «غير موثق» anywhere on a public page.
    await _pump(tester, PublicProfilePage(key: UniqueKey(), door: ProfileDoor.review, thing: 'r1',
        store: _Store(PublicProfile.tryParse(_body(nafath: true, fal: true, verified: false)))));
    expect(<int>[inMarks('nafath').evaluate().length, inMarks('fal').evaluate().length], <int>[1, 1]);
    expect(find.textContaining('غير موثق'), findsNothing);
    // Nothing at all: no marks row.
    await _pump(tester, PublicProfilePage(key: UniqueKey(), door: ProfileDoor.review, thing: 'r1', store: _Store(PublicProfile.tryParse(_body(verified: false)))));
    expect(marks, findsNothing);
  });

  testWidgets('verified through Nafath: the badge with «نفاذ» under the name, above the other chips (the owner, 19 Nov 2026)',
      (WidgetTester tester) async {
    final _Store store = _Store(PublicProfile.tryParse(_body(nafath: true)));
    await _pump(tester, PublicProfilePage(door: ProfileDoor.review, thing: 'r1', store: store));
    expect(find.byKey(const ValueKey<String>('officialBadge-nafath')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('publicProfileMarks')), matching: find.text('نفاذ')), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('officialBadge-fal')), findsNothing, reason: 'CONTROL: no FAL, no «فال»');
    final double name = tester.getTopLeft(find.text('سلطان')).dy;
    final double marks = tester.getTopLeft(find.byKey(const ValueKey<String>('publicProfileMarks'))).dy;
    final double kind = tester.getTopLeft(find.text(kPublicCustomer)).dy;
    expect(<bool>[marks > name, marks < kind], <bool>[true, true], reason: 'under the name, above the chips');
  });
}
