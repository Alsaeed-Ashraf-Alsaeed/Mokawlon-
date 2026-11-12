// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear to the users main profile so other
// users can see it»). The doors' paths and signing, the one 404, the body read as the server writes it (and nothing else drawn), the
// same card as the account's own, and the ratings page opened READ ONLY under the person's name with the person's answers kept.
import 'dart:convert';
import 'dart:io' show Directory, File, FileSystemEntity;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> _summary({int count = 2, double? avg = 4.5}) => <String, dynamic>{
      'overall': <String, dynamic>{'count': count, 'avg': avg},
      'project': <String, dynamic>{'count': 1, 'avg': 5.0},
      'property': <String, dynamic>{'count': 1, 'avg': 4.0},
      'good': <String, dynamic>{'count': 0, 'avg': null},
    };

Map<String, dynamic> _body({String kind = 'customer', Object? slug}) => <String, dynamic>{
      'name': 'سلطان',
      'imageUrl': null,
      'kind': kind,
      'city': 'الرياض',
      'joinedAt': '2026-10-01',
      'verified': true,
      'nafathVerified': false,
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
            accessExpiresAt: DateTime.utc(2027),
            refreshToken: 'ref',
            refreshValidUntil: DateTime.utc(2027),
          )
        : null),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return answer(req);
    }),
  );
  late final PublicProfileApi api = PublicProfileApi(client);
}

/// A store answering from memory, recording what was asked.
class _Store implements PublicProfileStore {
  _Store(this.profile, {this.items = const <RatingItem>[]});

  final PublicProfile? profile;
  final List<RatingItem> items;
  final List<String> calls = <String>[];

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
  test('THE DOORS: one route per thing, the key as one segment; only a thread is signed, the rest are public reads', () async {
    final _Wire wire = _Wire((_) => http.Response(jsonEncode(_body()), 200, headers: _json));
    final Map<ProfileDoor, String> paths = <ProfileDoor, String>{
      ProfileDoor.property: '/api/v1/profiles/by-property/k%2F1',
      ProfileDoor.listing: '/api/v1/profiles/by-listing/k%2F1',
      ProfileDoor.request: '/api/v1/profiles/by-request/k%2F1',
      ProfileDoor.review: '/api/v1/profiles/by-review/k%2F1',
      ProfileDoor.thread: '/api/v1/profiles/by-thread/k%2F1',
      ProfileDoor.contractor: '/api/v1/profiles/by-contractor/k%2F1',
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
    expect(ProfileDoor.values.where((ProfileDoor d) => d.signed), <ProfileDoor>[ProfileDoor.thread]);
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
    expect(store.calls, <String>['load by-review r1']);
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text(kPublicCustomer), findsOneWidget);
    expect(find.text(kPublicContractor), findsNothing);
    expect(find.text('الرياض'), findsOneWidget);
    expect(find.text('عضو منذ 2026-10-01'), findsOneWidget);
    expect(find.text(kPublicVerified), findsOneWidget);
    expect(find.text(kPublicNafath), findsNothing);
    expect(find.byType(RatingsOverallCard), findsOneWidget);
    expect(find.text('4.5'), findsOneWidget);
    expect(find.text('من 2 تقييم'), findsOneWidget);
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
    expect(find.text('تقييمات سلطان'), findsOneWidget);
    expect(find.text(kRatingsTitle), findsNothing, reason: 'a public page is not «تقييماتي»');
    expect(store.calls, contains('ratings by-review r1 all'));
    expect(find.text('عنوان p1'), findsOneWidget);
    expect(find.text('رد على التقييم'), findsNothing, reason: 'a public page offers no answer, even to an unanswered rating');
    expect(find.text('شكرًا لك'), findsOneWidget);
    expect(find.text('رد سلطان'), findsOneWidget);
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
      'lib/ui/pages/property_page.dart': 'PublicProfilePage(door: ProfileDoor.property, thing: property.id)',
      'lib/ui/pages/listing_page.dart': 'PublicProfilePage(door: ProfileDoor.listing, thing: listing.id)',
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
      for (final RegExpMatch m in RegExp(r'\(door: ProfileDoor\.(\w+), thing: ').allMatches(f.readAsStringSync())) {
        used.add(m[1]!);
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
}
