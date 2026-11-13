// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLISHER'S PICTURE ON THE FOUR ADMIN QUEUES, AND ITS TAP (S-C3b; the owner, 12 Nov 2026, through taker: «the same avatar
// on the admin page»). Three things are held here:
//  1. the wire: each queue reads the id and picture under the names ITS route declares (the server's route files are read
//     beside the clients, as the profile's wire pin reads profile-routes.ts);
//  2. each queue's parser keeps them beside the row, and the model it hands on (to the ad's page, the board's card) holds no
//     account id;
//  3. each page draws the avatar on the row's name line, and a tap opens the profile through the moderators' door, by-account,
//     keyed by that id; a row named nobody keeps its plain name line, with no tap. A projects row draws the person ONCE: its
//     card's own header avatar carries the queue's picture, and the name line keeps the tap with no picture of its own.
//     All of it on «قيد المراجعة» AND on a history tab (one route, one row, so the same line on both).
import 'dart:convert';
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/api/queue_person.dart';
import 'package:real_state/data/api/queue_tabs.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/pages/request_queue_api_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/moderation/queue_person_line.dart';
import 'package:real_state/ui/widgets/project_card.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 70, 'name': 'النرجس', 'cityId': 7}],
};

const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 4, 'label': 'كهرباء'}],
};

/// The person on every row unless a row says otherwise: an account id no other field of the row holds, and a picture.
const String _who = '01a0c1d2-0000-7000-8000-00000000e501';
const String _pic = 'https://cdn.mokawlon.test/u/e501.jpg';

/// One queue: its route, the role its wire names the person by, a row of it, and how its page and its two reads are made.
class _Queue {
  const _Queue(this.name, this.route, this.role, this.serverFile, this.clientFile, this.row, this.page, this.pending, this.history);

  final String name;
  final String route;
  final String role;
  final String serverFile;
  final String clientFile;
  final Map<String, dynamic> Function(String id, Map<String, dynamic> person) row;
  final Widget Function(ApiClient client, PublicProfileStore profiles) page;
  final Future<List<Object>> Function(ApiClient client) pending;
  final Future<List<Object>> Function(ApiClient client) history;
}

final List<_Queue> _queues = <_Queue>[
  _Queue(
    'properties', '/admin/properties', 'owner', 'property-routes.ts', 'property_queue_api.dart',
    (String id, Map<String, dynamic> person) => <String, dynamic>{
      'id': id, 'slug': 'villa-$id', 'title': 'فيلا التجربة', 'description': 'فيلا دورين مع ملحق', 'propertyType': 'villa',
      'offerType': 'sale', 'offerGroup': 'sale', 'price': 1500000, 'area': 400, 'status': 'pending', 'reviewNote': '',
      'cityId': 7, 'districtId': 70, 'contactPhone': null, 'hasDisputes': false, 'rightsNotes': '',
      'adLicenseNumber': '7200000001', 'adLicenseExpiry': '2099-12-31', 'licenceLapsed': false, 'advertiserRole': 'owner',
      'falLicenseNumber': '', 'photos': <String>[], 'ownerName': 'مالك التجربة', ...person,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    },
    (ApiClient c, PublicProfileStore p) => PropertyQueueApiPage(queue: PropertyQueueApi(c, PlacesApi(c)), profiles: p),
    (ApiClient c) async => PropertyQueueApi(c, PlacesApi(c)).pending(),
    (ApiClient c) async => (await PropertyQueueApi(c, PlacesApi(c)).byTab(QueueTab.published)).items,
  ),
  _Queue(
    'listings', '/admin/listings', 'seller', 'listing-routes.ts', 'listing_queue_api.dart',
    (String id, Map<String, dynamic> person) => <String, dynamic>{
      'id': id, 'slug': 'cement-$id', 'title': 'أسمنت التجربة', 'description': 'أسمنت بورتلاندي مقاوم للأملاح',
      'categoryKey': 'cement', 'offerType': 'sale', 'price': 20, 'priceText': '٢٠ ريال', 'priceUnit': 'perUnit', 'quantity': 40,
      'unitKey': 'ton', 'unitRaw': null, 'condition': 'isNew', 'status': 'pending', 'reviewNote': '', 'cityId': 7,
      'photos': <String>[], 'sellerName': 'مؤسسة البائع', ...person,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    },
    (ApiClient c, PublicProfileStore p) => ListingQueueApiPage(queue: ListingQueueApi(c, PlacesApi(c)), profiles: p),
    (ApiClient c) async => ListingQueueApi(c, PlacesApi(c)).pending(),
    (ApiClient c) async => (await ListingQueueApi(c, PlacesApi(c)).byTab(QueueTab.published)).items,
  ),
  _Queue(
    'projects', '/admin/requests', 'customer', 'request-routes.ts', 'request_queue_api.dart',
    (String id, Map<String, dynamic> person) => <String, dynamic>{
      'id': id, 'slug': 'project-$id', 'details': 'ترميم حمام كامل مع تغيير السباكة والبلاط', 'status': 'pending',
      'reviewNote': '', 'cityId': 7, 'districtId': null, 'projectTypeKey': 'renovation', 'contractScope': 'labourAndMaterials',
      'budgetMin': 5000, 'budgetMax': 12000, 'isUrgent': false, 'tradeIds': <int>[4, 3], 'sitePhotos': <String>[],
      'inspirationPhotos': <String>[], 'customerName': 'عميل التجربة', ...person,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    },
    (ApiClient c, PublicProfileStore p) =>
        RequestQueueApiPage(queue: RequestQueueApi(c, PlacesApi(c), TradesApi(c)), profiles: p),
    (ApiClient c) async => RequestQueueApi(c, PlacesApi(c), TradesApi(c)).pending(),
    (ApiClient c) async => (await RequestQueueApi(c, PlacesApi(c), TradesApi(c)).byTab(QueueTab.published)).items,
  ),
  _Queue(
    'sponsored adverts', '/admin/ads', 'publisher', 'ad-routes.ts', 'ad_queue_api.dart',
    (String id, Map<String, dynamic> person) => <String, dynamic>{
      'id': id, 'slug': 'ad-$id', 'title': 'إعلان التجربة', 'details': 'تفاصيل الإعلان', 'kind': 'service',
      'priceText': '١٠٠ ريال', 'price': 100, 'status': 'pending', 'reviewNote': null, 'isActive': true, 'ownerVisible': true,
      'cityId': 7, 'tradeIds': <int>[3], 'photos': <Object>[], 'postedAt': '2026-11-01T10:00:00.000Z', 'expiresAt': null,
      'contactPhone': null, 'publisherName': 'مؤسسة التجربة', ...person, 'updatedAt': '2026-11-01T10:00:00.000Z',
    },
    (ApiClient c, PublicProfileStore p) => AdQueueApiPage(queue: AdQueueApi(c, PlacesApi(c), TradesApi(c)), profiles: p),
    (ApiClient c) async => AdQueueApi(c, PlacesApi(c), TradesApi(c)).pending(),
    (ApiClient c) async => (await AdQueueApi(c, PlacesApi(c), TradesApi(c)).byTab(QueueTab.published)).items,
  ),
];

/// The person as [q]'s wire names them.
Map<String, dynamic> _person(_Queue q, {Object? id = _who, Object? image = _pic}) =>
    <String, dynamic>{if (id != null) '${q.role}Id': id, '${q.role}ImageUrl': image};

ApiClient _client(_Queue q, List<Map<String, dynamic>> rows) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String path = req.url.path.replaceFirst('/api/v1', '');
        if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
        if (path == '/trades') return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (path == q.route) return http.Response(jsonEncode(<String, dynamic>{'items': rows, 'nextCursor': null}), 200, headers: _json);
        return http.Response('{}', 404, headers: _json);
      }),
    );

/// The profile behind the avatar, from memory; its lists are empty pages and its ratings are never opened here.
class _Profiles implements PublicProfileStore {
  final List<String> loads = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    loads.add('${door.segment} $key');
    return PublicProfile.tryParse(<String, dynamic>{
      'name': 'صاحب الإعلان', 'imageUrl': _pic, 'kind': 'customer', 'city': null, 'joinedAt': '2026-01-01',
      'verified': false, 'nafathVerified': false, 'contractorSlug': null, 'ratings': null,
    });
  }

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) async =>
      const ProfileItems<Property>(<Property>[], null);
  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) async =>
      const ProfileItems<Listing>(<Listing>[], null);
  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) async =>
      const ProfileItems<AskedService>(<AskedService>[], null);
  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError('not opened here');
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _open(WidgetTester tester, Widget page) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: page),
  ));
  await _settle(tester);
}

String _read(String path) => File(path).readAsStringSync();

Map<String, dynamic> _modelJson(Object row) => switch (row) {
      final Property p => p.toJson(),
      final Listing l => l.toJson(),
      final AskedService a => a.toJson(),
      final SponsoredAd s => s.toJson(),
      _ => throw StateError('not a queue row: $row'),
    };

void main() {
  tearDown(ModeratorSession.instance.forget);

  test('THE WIRE: each queue reads the person under the names its own route declares, and nowhere else', () {
    for (final _Queue q in _queues) {
      final String server = _read('../backend/api/src/${q.serverFile}');
      // The route's item schema: the id, the name and the picture, side by side (gen4's S-C3b on the four routes).
      expect(server, contains("${q.role}Id: { type: 'string' }, ${q.role}Name: { type: 'string' }, "
          "${q.role}ImageUrl: { type: ['string', 'null'] }"), reason: '${q.serverFile} no longer sends the ${q.role}');
      // The client reads them through the one helper, with that role, once: the queue's single parser.
      final String client = _read('lib/data/api/${q.clientFile}');
      expect(RegExp(r"withQueuePerson\([^;]*, a, '(\w+)'\)").allMatches(client).map((RegExpMatch m) => m[1]).toList(),
          <String>[q.role], reason: '${q.clientFile} reads the person under another name');
    }
    // ... and the helper reads `<role>Id` and `<role>ImageUrl`, which are those names.
    final String helper = _read('lib/data/api/queue_person.dart');
    expect(helper, contains(r"item['${role}Id'], image = item['${role}ImageUrl']"));
  });

  for (final _Queue q in _queues) {
    group('the ${q.name} queue', () {
      test('ITS PARSER keeps the person beside each row, on the waiting tab and on the history; the model it hands on holds no '
          'account id', () async {
        final List<Map<String, dynamic>> rows = <Map<String, dynamic>>[
          q.row('01a0c1d2-0000-7000-8000-0000000f0001', _person(q)),
          q.row('01a0c1d2-0000-7000-8000-0000000f0002', _person(q, image: null)),
          q.row('01a0c1d2-0000-7000-8000-0000000f0003', _person(q, image: '  ')),
          q.row('01a0c1d2-0000-7000-8000-0000000f0004', _person(q, id: null)),
          q.row('01a0c1d2-0000-7000-8000-0000000f0005', _person(q, id: '  ')),
        ];
        for (final Future<List<Object>> Function(ApiClient) read in <Future<List<Object>> Function(ApiClient)>[q.pending, q.history]) {
          final List<Object> items = await read(_client(q, rows));
          expect(items, hasLength(5));
          expect(<String?>[for (final Object row in items) queuePersonOf(row)?.id],
              <String?>[_who, _who, _who, null, null]);
          expect(<String?>[for (final Object row in items) queuePersonOf(row)?.imageUrl], <String?>[_pic, '', '', null, null]);
          for (final Object row in items) {
            expect(jsonEncode(_modelJson(row)), isNot(contains(_who)), reason: 'the model carries the account id');
          }
          // A projects row hands the picture to its card, whose header draws it (blank is none, so the stock picture).
          if (q.role == 'customer') {
            expect(<String>[for (final Object row in items) (row as AskedService).customerImageUrl],
                <String>[_pic, '', '', _pic, _pic], reason: 'the card\'s header avatar does not draw the queue\'s picture');
          }
        }
      });

      for (final QueueTab tab in <QueueTab>[QueueTab.pending, QueueTab.published]) {
        testWidgets('ITS PAGE, on «${tab.label}», draws the picture on the row\'s name line, and a tap opens the profile through '
            'the moderators\' door, by that id; a row named nobody keeps its line with no tap', (WidgetTester tester) async {
          final _Profiles profiles = _Profiles();
          await _open(tester, q.page(_client(q, <Map<String, dynamic>>[
            q.row('01a0c1d2-0000-7000-8000-0000000f0001', _person(q)),
            q.row('01a0c1d2-0000-7000-8000-0000000f0004', _person(q, id: null)),
          ]), profiles));
          if (tab != QueueTab.pending) {
            // The history reads the same route; the client hands it the same two rows.
            await tester.tap(find.text(tab.label));
            await _settle(tester);
            expect(find.byKey(const ValueKey<String>('queue-row-badge')), findsNWidgets(2), reason: 'not on the history tab');
          }

          final Finder line = find.byKey(const ValueKey<String>('queuePerson:$_who'));
          expect(line, findsOneWidget, reason: 'one row has a person, the other none');
          final Finder avatar = find.descendant(of: line, matching: find.byType(RemoteAvatar));
          // A projects row draws its person once, in its card's header (whose tap opens the project); the others on the line.
          final bool byCard = q.role == 'customer';
          if (byCard) {
            expect(avatar, findsNothing, reason: 'a projects row draws a second picture under its card');
            expect(<String>[
              for (final RemoteAvatar a in tester.widgetList<RemoteAvatar>(
                  find.descendant(of: find.byType(ProjectCard), matching: find.byType(RemoteAvatar))))
                a.url,
            ], <String>[_pic, _pic], reason: 'each card\'s header draws the queue\'s picture, also on the row named nobody');
          } else {
            expect(avatar, findsOneWidget);
            expect(tester.widget<RemoteAvatar>(avatar).url, _pic);
          }
          // One picture a row at most, page-wide: the projects page's two cards, the others' one line.
          expect(find.byType(RemoteAvatar), findsNWidgets(byCard ? 2 : 1));
          // The row named nobody: no person's line on the page but the one.
          expect(
              find.byWidgetPredicate((Widget w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('queuePerson:')),
              findsOneWidget);
          // Both rows keep their name line; only the one with a person has a picture and a tap on it.
          final Finder lines = find.byType(QueuePersonLine);
          expect(lines, findsNWidgets(2));
          final String name = <String, String>{
            'owner': 'المعلن: مالك التجربة (مالك العقار)',
            'seller': 'المعلن: مؤسسة البائع',
            'customer': 'عميل التجربة',
            'publisher': 'مؤسسة التجربة',
          }[q.role]!;
          expect(find.descendant(of: lines, matching: find.text(name)), findsNWidgets(2), reason: 'both rows keep their name line');
          expect(<int>[
            find.descendant(of: lines, matching: find.byType(RemoteAvatar)).evaluate().length,
            find.descendant(of: lines, matching: find.byType(InkWell)).evaluate().length,
          ], <int>[if (byCard) 0 else 1, 1]);

          await tester.ensureVisible(line);
          await tester.tap(line);
          await _settle(tester);
          final PublicProfilePage opened = tester.widget<PublicProfilePage>(find.byType(PublicProfilePage));
          expect(<Object>[opened.door, opened.thing], <Object>[ProfileDoor.account, _who]);
          expect(profiles.loads, <String>['by-account $_who']);
          expect(find.text('صاحب الإعلان'), findsWidgets);
        });
      }
    });
  }
}
