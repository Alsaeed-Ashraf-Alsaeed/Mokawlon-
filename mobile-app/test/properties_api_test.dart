// قسم العقارات over HTTP, driven by a MockClient: what the client sends, what it
// makes of a card and a detail, and the two rules the survey named — a card is
// LIVE on the phone (the licence clock), and the four counts reach `specs`.
// Phone-shaped fixtures are declared in backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/api/page.dart';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true},
    <String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false},
  ],
  // 101 hangs on a region's own entry, the seat city (254 of the 612 districts do): «الرياض» + «العليا» is a district of it.
  'districts': <Map<String, dynamic>>[
    <String, dynamic>{'id': 100, 'cityId': 11, 'name': 'النهضة'},
    <String, dynamic>{'id': 101, 'cityId': 10, 'name': 'العليا'},
  ],
};

Map<String, dynamic> _card(String id, {String type = 'villa', String? expiry = '2027-12-31'}) => <String, dynamic>{
      'id': id, 'slug': 'فيلا-$id', 'title': 'فيلا في حي النهضة $id', 'description': 'وصف', 'propertyType': type,
      'offerType': 'sale', 'offerGroup': 'sale', 'advertiserRole': 'broker', 'cityId': 11, 'regionId': 1,
      'districtId': 100, 'districtRaw': null, 'area': 300, 'price': null, 'priceNegotiable': true,
      'dealStatus': 'available', 'adLicenseNumber': '7000099998', 'adLicenseExpiry': expiry,
      'coverImage': 'https://files.mokawlon.com/public/images/$id.webp', 'postedAt': '2026-09-23T07:00:00.000Z',
      'rooms': 5, 'bedrooms': 4, 'bathrooms': null, 'floors': 2,
    };

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  PropertiesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        return handler(req);
      }),
    );
    return PropertiesApi(client, PlacesApi(client));
  }
}

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

void main() {
  group('the board request', () {
    test('sends ids for places, the sort word as is, a whole group as repeated types=, the window, the cursor', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a')], 'nextCursor': 'c-2'}));
      final PropertiesApi api = s.api();
      final PropertiesPage page = await api.fetchBoard(
        offerGroup: PropertyOfferGroup.rent, place: 'الخرج', district: 'النهضة',
        propertyTypes: const <String>['villa', 'duplex'], postedAfter: '2026-09-20', sort: PropertySort.priceAsc, ranges: const BoardRanges(priceMax: 900000), limit: 20,
      );
      final http.Request req = s.requests.last;
      expect(req.url.path, '/api/v1/properties');
      expect(req.url.queryParameters, <String, String>{
        'offerGroup': 'rent', 'city': '11', 'district': '100', 'types': 'duplex',
        'postedAfter': '2026-09-20T00:00:00+03:00', 'sort': 'priceAsc', 'priceMax': '900000', 'limit': '20',
      });
      expect(req.url.queryParametersAll['types'], <String>['villa', 'duplex']);
      expect(page.exhausted, isFalse);
      expect(page.cursor?.token, 'c-2');
      await api.fetchBoard(offerGroup: PropertyOfferGroup.rent, propertyTypes: const <String>['villa'], startAfter: page.cursor);
      expect(s.requests.last.url.queryParameters['type'], 'villa', reason: 'one key is the singular');
      expect(s.requests.last.url.queryParameters['cursor'], 'c-2');
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/places')).length, 1);
    });

    test('a region sends region=; the sentinel and an unknown place behave as the Firestore twin', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final PropertiesApi api = s.api();
      await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الرياض');
      expect(s.requests.last.url.queryParameters['region'], '10');
      await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الكل');
      expect(s.requests.last.url.queryParameters.containsKey('region'), isFalse);
      expect(s.requests.last.url.queryParameters.containsKey('city'), isFalse);
      final int before = s.requests.length;
      final PropertiesPage none = await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'مدينة لا وجود لها');
      expect(s.requests.length, before);
      expect(none.exhausted, isTrue);
    });
  });

  group('a district under a region\'s own entry (pathwalk F66)', () {
    Future<Map<String, String>> asked(Future<void> Function(PropertiesApi api) ask) async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      await ask(s.api());
      return s.requests.last.url.queryParameters;
    }

    test('الرياض + العليا carries the district (city= and district=), never region= alone with the district dropped', () async {
      final Map<String, String> q = await asked((PropertiesApi api) =>
          api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الرياض', district: 'العليا'));
      expect(q['district'], '101', reason: 'the list showed the whole province under a district\'s name');
      expect(q['city'], '10');
      expect(q.containsKey('region'), isFalse, reason: 'region= is the whole province: only while no district is picked');
    });

    test('CONTROL: الرياض alone is still the whole province, region=10, and no district', () async {
      final Map<String, String> q =
          await asked((PropertiesApi api) => api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الرياض'));
      expect(q['region'], '10');
      expect(q.containsKey('city') || q.containsKey('district'), isFalse);
    });

    test('CONTROL: a city that is no region\'s entry keeps its pair: الخرج + النهضة is city=11 and district=100', () async {
      final Map<String, String> q = await asked((PropertiesApi api) =>
          api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الخرج', district: 'النهضة'));
      expect(<String?>[q['city'], q['district'], q['region']], <String?>['11', '100', null]);
    });

    test('a district the catalogue does not hold under the seat is not sent: the pick stays the whole province', () async {
      final Map<String, String> q = await asked((PropertiesApi api) =>
          api.fetchBoard(offerGroup: PropertyOfferGroup.sale, place: 'الرياض', district: 'النهضة'));
      expect(<String?>[q['region'], q['district'], q['city']], <String?>['10', null, null],
          reason: 'النهضة hangs on الخرج, not on الرياض: the board\'s own fallback for a district it cannot name');
    });

    test('the map\'s pins ask the same question as the list: الرياض + العليا is city= and district=', () async {
      final _Server s = _Server((http.Request req) =>
          _ok(<String, dynamic>{'type': 'FeatureCollection', 'truncated': false, 'features': <dynamic>[]}));
      await s.api().fetchPins(offerGroup: PropertyOfferGroup.sale, place: 'الرياض', district: 'العليا');
      final Map<String, String> q = s.requests.last.url.queryParameters;
      expect(<String?>[q['city'], q['district'], q['region']], <String?>['10', '101', null]);
    });
  });

  group('what comes back', () {
    test('a card is LIVE on the phone, its counts reach specs, names resolve, on request is 0', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a')], 'nextCursor': null}));
      final Property p = (await s.api().fetchBoard(offerGroup: PropertyOfferGroup.sale)).properties.single;
      expect(p.id, 'a');
      expect(p.isLive, isTrue, reason: 'a served row is live: approved, active, licence unexpired — the card must say so');
      expect(p.isCard, isTrue, reason: 'a board\'s card, which the page it opens reads whole (rev22, O-2)');
      expect(p.adLicenseExpiry, '2027-12-31');
      expect(p.specs, <String, dynamic>{'rooms': 5, 'bedrooms': 4, 'floors': 2}, reason: 'null counts are omitted, not zeroed');
      expect(p.city, 'الخرج');
      expect(p.district, 'النهضة');
      expect(p.region, 'منطقة الرياض');
      expect(p.propertyType, 'villa');
      expect(p.offerType, PropertyOfferType.sale);
      expect(p.advertiserRole, AdvertiserRole.broker);
      expect(p.price, 0);
      expect(p.priceOnRequest, isTrue);
      expect(p.area, 300);
      expect(p.images, <String>['https://files.mokawlon.com/public/images/a.webp']);
      expect(p.coverImage, 'https://files.mokawlon.com/public/images/a.webp');
      expect(p.date, '2026-09-23T07:00:00.000Z');
      expect(p.lat, isNull);
    });

    test('a card whose licence has lapsed is NOT live — the clock is the server\'s value, not a sentinel', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('old', expiry: '2020-01-01')], 'nextCursor': null}));
      final Property p = (await s.api().fetchBoard(offerGroup: PropertyOfferGroup.sale)).properties.single;
      expect(p.isLicenceExpired, isTrue);
      expect(p.isLive, isFalse);
    });

    test('exhausted is the absence of a cursor; the strip and the similar rail are wrapped in items', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': List<dynamic>.generate(req.url.path.endsWith('/similar') ? 4 : 15, (int i) => _card('r$i')), 'nextCursor': null,
          }));
      final PropertiesApi api = s.api();
      final PropertiesPage board = await api.fetchBoard(offerGroup: PropertyOfferGroup.sale);
      expect(board.properties.length, 15);
      expect(board.exhausted, isTrue);
      final PropertiesPage strip = await api.fetchStrip();
      expect(s.requests.last.url.path, '/api/v1/properties/strip');
      expect(s.requests.last.url.queryParameters, <String, String>{'limit': '6'});
      expect(strip.exhausted, isTrue);
      final List<Property> similar = await api.fetchSimilar(board.properties.first);
      expect(s.requests.last.url.path, '/api/v1/properties/r0/similar');
      expect(similar.length, 4);
    });

    test('a detail carries its pictures, the API\'s specs (a hotel\'s roomsCount stays), the advertiser and the phone; 404 is null', () async {
      final _Server s = _Server((http.Request req) {
        if (req.url.path.endsWith('/gone')) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        if (req.url.path.endsWith('/similar')) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        final Map<String, dynamic> d = _card('h', type: 'hotel')..remove('coverImage')..remove('rooms');
        d['images'] = <String>['https://files.mokawlon.com/public/images/h1.webp', 'https://files.mokawlon.com/public/images/h2.webp'];
        d['specs'] = <String, dynamic>{'roomsCount': 40, 'stars': 4};
        d['advertiserName'] = 'مكتب النهضة';
        d['advertiserImageUrl'] = 'https://files.mokawlon.com/public/images/who.webp';
        d['contactPhone'] = '+966552180141';
        d['views'] = 12;
        d['locationUrl'] = 'https://maps.app.goo.gl/x';
        d['advertiserRatings'] = <String, dynamic>{'overall': <String, dynamic>{'count': 3, 'avg': 3.3}, 'project': <String, dynamic>{'count': 2, 'avg': 4.5}, 'property': <String, dynamic>{'count': 1, 'avg': 2}, 'good': <String, dynamic>{'count': 0, 'avg': null}};
        return _ok(d);
      });
      final PropertiesApi api = s.api();
      final Property? d = await api.fetchById('h');
      expect(d, isNotNull);
      expect(d!.images.length, 2);
      expect(d.isCard, isFalse, reason: 'the advert whole is not read again');
      expect(d.specs['roomsCount'], 40);
      expect(d.specs['bedrooms'], 4, reason: 'the flat counts still reach specs on a detail');
      expect(d.ownerName, 'مكتب النهضة');
      expect(d.ownerImageUrl, 'https://files.mokawlon.com/public/images/who.webp', reason: 'the «المعلن» row draws it at once');
      expect(d.contactPhone, '+966552180141');
      expect(<Object?>[d.ownerRatings?.overall.avg, d.ownerRatings?.overall.count, d.ownerRatings?.project.avg, d.ownerRatings?.good.count],
          <Object?>[3.3, 3, 4.5, 0], reason: 'the «المعلن» row draws the advertiser\'s stars from the detail (14 Nov 2026)');
      expect(d.views, 12);
      expect(d.isLive, isTrue);
      expect(await api.fetchById('gone'), isNull);
      expect(await api.fetchById(''), isNull);
      expect(await api.fetchSimilar(d), isEmpty, reason: 'a subject the server does not consider live is an empty rail, not an error');
    });

    // A CLOSED advert opens for its owner and for the person who took it, and for nobody else (25 Nov 2026; the owner: «the owner
    // and the buyer can still open the advertise»): so the detail is read AS WHOEVER ASKS, as the strip is.
    test('the detail goes with the reader\'s sign-in when there is one, and with nothing when there is not', () async {
      final List<String?> bearers = <String?>[];
      PropertiesApi api(MemoryTokenStore store) {
        final ApiClient client = ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
          clock: () => DateTime.utc(2026, 9, 27, 10),
          client: MockClient((http.Request req) async {
            if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
            bearers.add(req.headers['Authorization']);
            return _ok(_card('h'));
          }),
        );
        return PropertiesApi(client, PlacesApi(client));
      }

      await api(MemoryTokenStore(Tokens(
              accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2026, 9, 27, 11), refreshToken: 'ref',
              refreshValidUntil: DateTime.utc(2027))))
          .fetchById('h');
      await api(MemoryTokenStore(null)).fetchById('h');
      expect(bearers, <String?>['Bearer acc', null], reason: 'a signed-in reader is asked as themselves, a guest as nobody');
    });

    test('a closed advert\'s detail says who is reading it: takenByYou is the server\'s word, false when absent; a card says whether its licence was checked', () async {
      final _Server s = _Server((http.Request req) {
        final Map<String, dynamic> d = _card('c')..['dealStatus'] = 'closed'..['takenByYou'] = true..['adLicenceChecked'] = true;
        if (req.url.path.endsWith('/c')) return _ok(d);
        return _ok(_card('o')..['dealStatus'] = 'closed');
      });
      final PropertiesApi api = s.api();
      final Property taken = (await api.fetchById('c'))!;
      expect(<Object?>[taken.dealStatus, taken.takenByYou, taken.adLicenceChecked, taken.isLive],
          <Object?>[PropertyDealStatus.closed, true, true, false]);
      final Property theirs = (await api.fetchById('o'))!;
      expect(<Object?>[theirs.dealStatus, theirs.takenByYou, theirs.adLicenceChecked], <Object?>[PropertyDealStatus.closed, false, false],
          reason: 'a server that says nothing of it is read as: not yours, not checked');
    });

    test("THE CLOSED PAGE'S NAMES are the detail's and the card's (25 Nov 2026): backend/core declares takenByYou and adLicenceChecked, and the app reads those keys", () {
      final String core = File('../backend/core/src/property-detail.ts').readAsStringSync();
      final int at = core.indexOf('export const PROPERTY_DETAIL_SCHEMA = {');
      expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
      final String detail = core.substring(at, core.indexOf('} as const;', at));
      expect(detail, contains("\n    takenByYou: { type: 'boolean' },"), reason: 'the detail no longer says who is reading a closed advert');
      expect(detail, contains("\n    adLicenceChecked: { type: 'boolean' },"));
      final String cards = File('../backend/core/src/properties.ts').readAsStringSync();
      final int c = cards.indexOf('export const PROPERTY_CARD_SCHEMA = {');
      expect(cards.substring(c, cards.indexOf('} as const;', c)), contains("\n    adLicenceChecked: { type: 'boolean' },"),
          reason: 'the card no longer says whether its licence was checked: «إعلان موثّق» has nothing to stand on');
      final String app = File('lib/data/api/properties_api.dart').readAsStringSync();
      expect(app, contains("'takenByYou': a['takenByYou'] == true,"), reason: 'the app reads another key');
      expect(app, contains("'adLicenceChecked': a['adLicenceChecked'] == true,"), reason: 'the app reads another key');
    });

    test("THE PICTURE'S NAME is the detail's (S-C3, gen4 a8ee3e11): backend/core declares advertiserImageUrl on PROPERTY_DETAIL_SCHEMA, and the app reads that key — a rename on either side is red", () {
      final String core = File('../backend/core/src/property-detail.ts').readAsStringSync();
      final int at = core.indexOf('export const PROPERTY_DETAIL_SCHEMA = {');
      expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
      final String schema = core.substring(at, core.indexOf('} as const;', at));
      expect(schema, contains("\n    advertiserImageUrl: { type: ['string', 'null'] },"), reason: 'the detail no longer declares the picture the row draws');
      final String app = File('lib/data/api/properties_api.dart').readAsStringSync();
      expect(app, contains("'ownerImageUrl': a['advertiserImageUrl'] is String ? a['advertiserImageUrl'] : '',"), reason: 'the app reads another key');
      // The stars (14 Nov 2026), the same way: the detail declares the card, and the app reads that key.
      expect(schema, contains("\n    advertiserRatings: RATING_SUMMARY_SCHEMA,"), reason: 'the detail no longer declares the advertiser\'s ratings');
      expect(app, contains("'ownerRatings': a['advertiserRatings'],"), reason: 'the app reads another key for the stars');
    });
  });

  group('the pins (G3)', () {
    Map<String, dynamic> feature(String id, {List<dynamic> coords = const <dynamic>[46.7, 24.7], int? districtId = 100}) => <String, dynamic>{
          'type': 'Feature', 'id': id,
          'geometry': <String, dynamic>{'type': 'Point', 'coordinates': coords},
          'properties': <String, dynamic>{
            'id': id, 'slug': 'فيلا-$id', 'title': 'فيلا $id', 'price': 1500000, 'priceNegotiable': false,
            'propertyType': 'villa', 'offerType': 'sale', 'offerGroup': 'sale', 'cityId': 11, 'districtId': districtId,
            'districtRaw': 'حي غير مفهرس', 'coverImage': 'https://files.mokawlon.com/public/images/$id.webp',
          },
        };

    test('asks for the cap with no bbox on the first load, and a feature becomes a LIVE pinned Property with lng first', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'type': 'FeatureCollection', 'truncated': false,
            'features': <dynamic>[feature('p1'), feature('p2', districtId: 999)],
          }));
      final PinsResult r = await s.api().fetchPins(offerGroup: PropertyOfferGroup.sale);
      expect(s.requests.last.url.path, '/api/v1/properties/pins');
      expect(s.requests.last.url.queryParameters, <String, String>{'offerGroup': 'sale', 'limit': '500'});
      expect(r.truncated, isFalse);
      expect(r.pins.length, 2);
      final Property p = r.pins.first;
      expect(p.id, 'p1');
      expect(p.lng, 46.7, reason: 'coordinates[0] is longitude');
      expect(p.lat, 24.7);
      expect(p.hasPin, isTrue);
      expect(p.isLive, isTrue, reason: 'a served pin is live without a licence expiry to check');
      expect(p.servedLive, isTrue);
      expect(p.adLicenseExpiry, '');
      expect(p.city, 'الخرج');
      expect(p.district, 'النهضة');
      expect(r.pins[1].district, 'حي غير مفهرس');
      expect(p.price, 1500000);
      expect(p.coverImage, 'https://files.mokawlon.com/public/images/p1.webp');
      expect(p.offerGroup, PropertyOfferGroup.sale);
    });

    test('a malformed geometry drops the feature, never throws; truncated is surfaced', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'type': 'FeatureCollection', 'truncated': true,
            'features': <dynamic>[
              feature('ok'),
              feature('short', coords: <dynamic>[46.7]),
              feature('text', coords: <dynamic>['46.7', '24.7']),
              <String, dynamic>{'type': 'Feature', 'id': 'nogeo', 'properties': <String, dynamic>{'id': 'nogeo', 'title': 'x'}},
            ],
          }));
      final PinsResult r = await s.api().fetchPins();
      expect(s.requests.last.url.queryParameters, <String, String>{'limit': '500'});
      expect(r.pins.map((Property p) => p.id).toList(), <String>['ok']);
      expect(r.truncated, isTrue);
    });
  });

  group("one type's own filters (owner, 19 Nov 2026: «the filters should show the filters that are linked to that type only»)", () {
    final TypeSpecFilters specs = TypeSpecFilters.none
        .withValue('pool', true)
        .withValue('floors', <String, int>{'min': 2})
        .withValue('furnished', <String>['مفروشة بالكامل']);

    test('beside ONE type: floors as its own parameter, the rest as one spec, on the board and on the map alike', () async {
      final _Server s = _Server((http.Request req) => req.url.path.endsWith('/pins')
          ? _ok(<String, dynamic>{'type': 'FeatureCollection', 'truncated': false, 'features': <dynamic>[]})
          : _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final PropertiesApi api = s.api();
      await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, propertyTypes: const <String>['villa'], specs: specs);
      expect(s.requests.last.url.queryParameters, <String, String>{
        'offerGroup': 'sale', 'type': 'villa', 'floors': '2', 'spec': '{"furnished":["مفروشة بالكامل"],"pool":true}',
        'sort': 'newest', 'limit': '15',
      });
      await api.fetchPins(offerGroup: PropertyOfferGroup.sale, propertyTypes: const <String>['villa'], specs: specs);
      expect(s.requests.last.url.path, '/api/v1/properties/pins');
      expect(s.requests.last.url.queryParameters, <String, String>{
        'offerGroup': 'sale', 'type': 'villa', 'floors': '2', 'spec': '{"furnished":["مفروشة بالكامل"],"pool":true}',
        'limit': '500',
      });
    });

    test('beside a group of types, nothing of them is sent: the server takes them beside one type only', () async {
      final _Server s = _Server((http.Request req) => req.url.path.endsWith('/pins')
          ? _ok(<String, dynamic>{'type': 'FeatureCollection', 'truncated': false, 'features': <dynamic>[]})
          : _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final PropertiesApi api = s.api();
      await api.fetchBoard(offerGroup: PropertyOfferGroup.sale, propertyTypes: const <String>['villa', 'duplex'], specs: specs);
      expect(s.requests.last.url.queryParameters.containsKey('spec'), isFalse);
      expect(s.requests.last.url.queryParameters.containsKey('floors'), isFalse);
      await api.fetchPins(offerGroup: PropertyOfferGroup.sale, specs: specs);
      expect(s.requests.last.url.queryParameters, <String, String>{'offerGroup': 'sale', 'limit': '500'});
    });
  });

  group("the pins take the board's filters (owner, 17 Nov 2026: the map's «الفلاتر» «does the exact same»)", () {
    test('the same question as the board, field for field, without the order, the cursor or the page size', () async {
      final _Server s = _Server((http.Request req) => req.url.path.endsWith('/pins')
          ? _ok(<String, dynamic>{'type': 'FeatureCollection', 'truncated': false, 'features': <dynamic>[]})
          : _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final PropertiesApi api = s.api();
      const BoardRanges ranges = BoardRanges(priceMin: 100000, priceMax: 900000, areaMin: 120, areaMax: 600, rooms: 3, baths: 2);
      await api.fetchBoard(
        offerGroup: PropertyOfferGroup.rent, place: 'الخرج', district: 'النهضة',
        propertyTypes: const <String>['villa', 'duplex'], postedAfter: '2026-09-20', sort: PropertySort.priceAsc, ranges: ranges,
      );
      final Map<String, List<String>> board = Map<String, List<String>>.of(s.requests.last.url.queryParametersAll)
        ..remove('sort')
        ..remove('limit');
      await api.fetchPins(
        offerGroup: PropertyOfferGroup.rent, place: 'الخرج', district: 'النهضة',
        propertyTypes: const <String>['villa', 'duplex'], postedAfter: '2026-09-20', ranges: ranges,
      );
      final http.Request pins = s.requests.last;
      expect(pins.url.path, '/api/v1/properties/pins');
      final Map<String, List<String>> asked = Map<String, List<String>>.of(pins.url.queryParametersAll);
      expect(asked.remove('limit'), <String>['500']);
      expect(asked, board);
      // Written out too, so the pair cannot agree on dropping something.
      expect(asked, <String, List<String>>{
        'offerGroup': <String>['rent'], 'city': <String>['11'], 'district': <String>['100'], 'types': <String>['villa', 'duplex'],
        'postedAfter': <String>['2026-09-20T00:00:00+03:00'], 'priceMin': <String>['100000'], 'priceMax': <String>['900000'],
        'areaMin': <String>['120'], 'areaMax': <String>['600'], 'rooms': <String>['3'], 'baths': <String>['2'],
      });
      expect(asked.containsKey('sort') || asked.containsKey('cursor'), isFalse);
    });

    test('a region is region=, one type is type=, and a place the catalogue does not know is no pins without a request', () async {
      final _Server s = _Server((http.Request req) =>
          _ok(<String, dynamic>{'type': 'FeatureCollection', 'truncated': false, 'features': <dynamic>[]}));
      final PropertiesApi api = s.api();
      await api.fetchPins(offerGroup: PropertyOfferGroup.sale, place: 'الرياض', propertyTypes: const <String>['villa']);
      expect(s.requests.last.url.queryParameters['region'], '10');
      expect(s.requests.last.url.queryParameters['type'], 'villa');
      final int before = s.requests.length;
      final PinsResult none = await api.fetchPins(offerGroup: PropertyOfferGroup.sale, place: 'مدينة لا وجود لها');
      expect(s.requests.length, before, reason: 'an unknown place asked the server for every pin');
      expect(none.pins, isEmpty);
    });
  });

  group('when the API says no', () {
    test('bad_cursor is the code; the network is status 0; a wrong-typed query value is refused before any request', () async {
      final _Server s = _Server((http.Request req) => http.Response(
          jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor', 'issues': <String>['cursor is not one this route minted']}}), 400, headers: _json));
      await expectLater(
        s.api().fetchBoard(offerGroup: PropertyOfferGroup.sale, startAfter: const PageCursor('junk')),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'bad_cursor')),
      );
      final _Server down = _Server((http.Request req) => throw Exception('refused'));
      await expectLater(down.api().fetchStrip(), throwsA(isA<ApiException>().having((ApiException e) => e.isNetwork, 'isNetwork', isTrue)));
      final ApiClient client = ApiClient(baseUrl: 'https://mokawlon.test/api/v1', client: MockClient((http.Request req) async => _ok(<String, dynamic>{})));
      await expectLater(client.getJson('/properties', query: <String, Object?>{'limit': 15}), throwsArgumentError);
    });
  });
}
