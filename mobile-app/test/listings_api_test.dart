// The marketplace over HTTP, driven by a MockClient: what the client SENDS
// for each filter, what it makes of what comes back, and what it does when the
// API says no. No network, no Firebase. Phone-shaped fixtures are declared in
// backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/api/listings_reads.dart';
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

Map<String, dynamic> _card(String id, {String condition = 'isNew', int? cityId = 11, int? districtId = 100, String category = 'cement'}) => <String, dynamic>{
      'id': id, 'slug': 'اسمنت-$id', 'title': 'أسمنت $id', 'description': 'وصف', 'categoryKey': category,
      'offerType': 'sale', 'offerGroup': 'sale', 'condition': condition, 'brand': 'ب', 'model': null,
      'quantity': null, 'minOrder': 5, 'unitKey': 'ton', 'unitRaw': null, 'price': null, 'priceText': 'عند الطلب',
      'priceUnit': 'perUnit', 'priceNegotiable': true, 'vatIncluded': false, 'cityId': cityId, 'regionId': 1,
      'districtId': districtId, 'districtRaw': 'حي غير مفهرس', 'deliveryScope': 'city', 'deliveryAvailable': true,
      'dealStatus': 'available', 'coverImage': 'https://files.mokawlon.com/public/images/$id.webp',
      'postedAt': '2026-09-23T07:00:00.000Z',
    };

/// A server: answers /places with the catalogue, everything else through [handler].
class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];

  ListingsApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1',
      build: '34',
      platform: 'android',
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        return handler(req);
      }),
    );
    return ListingsApi(client, PlacesApi(client));
  }
}

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

void main() {
  group('the board request', () {
    test('sends the API\'s names: ids for places, the sort word, a date-time window, the cursor, the app headers', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a')], 'nextCursor': 'c-2'}));
      final ListingsApi api = s.api();
      final ListingsPage page = await api.fetchBoard(
        offerGroup: ListingOfferGroup.rent, place: 'الخرج', district: 'النهضة', categories: const <String>['cement'],
        postedAfter: '2026-09-20', sort: ListingSort.newest, limit: 20,
      );
      final http.Request req = s.requests.last;
      expect(req.url.path, '/api/v1/listings');
      expect(req.url.queryParameters, <String, String>{
        'offerGroup': 'rent', 'city': '11', 'district': '100', 'category': 'cement',
        'postedAfter': '2026-09-20T00:00:00+03:00', 'sort': 'newest', 'limit': '20',
      });
      expect(req.headers['X-Mokawlon-Build'], '34');
      expect(req.headers['X-Mokawlon-Platform'], 'android');
      expect(page.exhausted, isFalse);
      expect(page.cursor?.token, 'c-2');
      // The next page carries the token back as it came.
      await api.fetchBoard(offerGroup: ListingOfferGroup.rent, startAfter: page.cursor);
      expect(s.requests.last.url.queryParameters['cursor'], 'c-2');
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/places')).length, 1, reason: 'the catalogue is fetched once');
    });

    // A DISTRICT UNDER A REGION'S OWN ENTRY (pathwalk F66, owner item 16; the property board's rule, 167667770's twin): eight of the
    // thirteen entries are the seat city their districts hang on, and `region=` with the district dropped listed the whole province
    // under a district's name. The server ANDs `city`, `region` and `district` on their own columns (backend/core/src/listings.ts).
    group('a district under a region\'s own entry', () {
      Future<Map<String, String>> asked(String place, String district) async {
        final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
        await s.api().fetchBoard(offerGroup: ListingOfferGroup.sale, place: place, district: district);
        return s.requests.last.url.queryParameters;
      }

      test('الرياض + العليا carries the district (city= and district=), never region= alone with the district dropped', () async {
        final Map<String, String> q = await asked('الرياض', 'العليا');
        expect(q['district'], '101', reason: 'the board listed the whole province under a district\'s name');
        expect(q['city'], '10');
        expect(q.containsKey('region'), isFalse, reason: 'region= is the whole province: only while no district is picked');
      });

      test('CONTROL: الرياض alone is still the whole province, region=10, and no district', () async {
        final Map<String, String> q = await asked('الرياض', '');
        expect(q['region'], '10');
        expect(q.containsKey('city') || q.containsKey('district'), isFalse);
      });

      test('CONTROL: a city that is no region\'s entry keeps its pair: الخرج + النهضة is city=11 and district=100', () async {
        final Map<String, String> q = await asked('الخرج', 'النهضة');
        expect(<String?>[q['city'], q['district'], q['region']], <String?>['11', '100', null]);
      });

      test('a district the catalogue does not hold under the seat is not sent: the pick stays the whole province', () async {
        final Map<String, String> q = await asked('الرياض', 'النهضة');
        expect(<String?>[q['region'], q['district'], q['city']], <String?>['10', null, null],
            reason: 'النهضة hangs on الخرج, not on الرياض: the board\'s own fallback for a district it cannot name');
      });
    });

    test('a region filters with region=, every filter goes under every order with no price floor, an unknown place matches nothing', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ListingsApi api = s.api();
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, place: 'الرياض', district: 'النهضة', sort: ListingSort.cheapest, ranges: const MarketRanges(priceMax: 500));
      expect(s.requests.last.url.queryParameters, <String, String>{'offerGroup': 'sale', 'region': '10', 'sort': 'priceAsc', 'priceMax': '500', 'limit': '15'},
          reason: 'a listing «السعر عند الطلب» is the order\'s tail, as on the site, not left out by a floor');
      final int before = s.requests.length;
      final ListingsPage none = await api.fetchBoard(offerGroup: ListingOfferGroup.sale, place: 'مدينة لا وجود لها');
      expect(s.requests.length, before, reason: 'an unknown place is answered without a request: nothing, as the Firestore tag did — never the whole board');
      expect(none.exhausted, isTrue);
      expect(none.listings, isEmpty);
      await api.fetchBoard(
        offerGroup: ListingOfferGroup.sale, sort: ListingSort.newest, postedAfter: '2026-09-20', condition: ListingCondition.likeNew,
        ranges: const MarketRanges(priceMin: 100, priceMax: 900, qtyMin: 5, deliveryOnly: true),
      );
      expect(s.requests.last.url.queryParameters, <String, String>{
        'offerGroup': 'sale', 'sort': 'newest', 'postedAfter': '2026-09-20T00:00:00+03:00', 'condition': 'likeNew',
        'priceMin': '100', 'priceMax': '900', 'qtyMin': '5', 'deliveryOnly': 'true', 'limit': '15',
      }, reason: 'all of it under the date order, as the site\'s board sends it; the condition by its name, as core lists it');
    });

    test('every order the app offers is one H1 takes: each ListingSort sends a word core SORTS holds, and every word is offered (17 Nov 2026)', () async {
      // ONE PUSH WITH THE SERVER: a Dart order the server does not know is a 400 on the board, and the board an error.
      final String core = File('../backend/core/src/listings.ts').readAsStringSync();
      final RegExpMatch? m = RegExp(r"export const SORTS = \[([^\]]*)\] as const;").firstMatch(core);
      expect(m, isNotNull, reason: 'listings.ts no longer declares SORTS where this reads it');
      final Set<String> server = RegExp(r"'([A-Za-z]+)'").allMatches(m!.group(1)!).map((RegExpMatch x) => x.group(1)!).toSet();
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ListingsApi api = s.api();
      final Map<ListingSort, String> sent = <ListingSort, String>{};
      for (final ListingSort sort in ListingSort.values) {
        await api.fetchBoard(offerGroup: ListingOfferGroup.sale, sort: sort);
        sent[sort] = s.requests.last.url.queryParameters['sort']!;
      }
      // LITERALS for the words the Dart names differ from (cheapest/dearest), so a swapped pair is red.
      expect(sent, <ListingSort, String>{
        ListingSort.newest: 'newest', ListingSort.oldest: 'oldest',
        ListingSort.cheapest: 'priceAsc', ListingSort.dearest: 'priceDesc',
      });
      expect(sent.values.toSet(), server, reason: 'an order the server has and the app does not offer, or the reverse');
      expect(kListingSortLabel.keys.toSet(), ListingSort.values.toSet(), reason: 'every order has a pill label');
    });

    test('the brand is H1\'s to match (17 Nov 2026): sent as typed, tidied, under every order; none sends nothing', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ListingsApi api = s.api();
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, sort: ListingSort.dearest,
          ranges: MarketRanges.typed(brand: '  كاتر   بيلر '));
      expect(s.requests.last.url.queryParameters, <String, String>{
        'offerGroup': 'sale', 'sort': 'priceDesc', 'brand': 'كاتر بيلر', 'limit': '15',
      });
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, ranges: MarketRanges.typed(brand: '   '));
      expect(s.requests.last.url.queryParameters.containsKey('brand'), isFalse, reason: 'blanks are no brand');
    });

    test('a whole group is sent as repeated categories=, and the page is taken as the server narrowed it', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[_card('a', category: 'cement'), _card('c', category: 'sand')],
            'nextCursor': 'more',
          }));
      final ListingsPage page = await s.api().fetchBoard(offerGroup: ListingOfferGroup.sale, categories: const <String>['cement', 'sand']);
      final http.Request req = s.requests.last;
      expect(req.url.queryParameters.containsKey('category'), isFalse);
      expect(req.url.queryParametersAll['categories'], <String>['cement', 'sand']);
      expect(page.listings.map((Listing l) => l.id).toList(), <String>['a', 'c']);
      expect(page.exhausted, isFalse);
      expect(page.cursor?.token, 'more');
    });

    test('the place is normalised as the Firestore twin normalises it: the sentinel and whitespace are no place', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ListingsApi api = s.api();
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, place: 'الكل');
      expect(s.requests.last.url.queryParameters.containsKey('city'), isFalse, reason: 'the sentinel is the whole board, not an unknown city');
      expect(s.requests.last.url.queryParameters.containsKey('region'), isFalse);
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, place: ' الخرج ');
      expect(s.requests.last.url.queryParameters['city'], '11', reason: 'whitespace around a real name is not a different name');
    });
  });

  group('what comes back', () {
    test('a card becomes the model the widgets read: names resolved, words translated, nulls unstated, cover as the picture', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a')], 'nextCursor': null}));
      final Listing l = (await s.api().fetchBoard(offerGroup: ListingOfferGroup.sale)).listings.single;
      expect(l.id, 'a');
      expect(l.isCard, isTrue, reason: 'a board\'s card, which the page it opens reads whole (rev22, O-2)');
      expect(l.category, 'cement');
      expect(l.condition, ListingCondition.isNew, reason: 'the API says isNew, the model\'s wire word is new');
      expect(l.city, 'الخرج');
      expect(l.region, 'منطقة الرياض');
      expect(l.district, 'النهضة');
      expect(l.unit, 'ton');
      expect(l.price, 0, reason: 'null is the model\'s «عند الطلب»');
      expect(l.quantity, 0);
      expect(l.minOrder, 5);
      expect(l.images, <String>['https://files.mokawlon.com/public/images/a.webp']);
      expect(l.date, '2026-09-23T07:00:00.000Z');
      expect(l.isLive, isTrue, reason: 'a served row is approved, active, unexpired');
      expect(l.offerType, ListingOfferType.sale);
      expect(<String>[l.ownerName, l.ownerImageUrl], <String>['', ''], reason: 'a card carries no seller; the page reads them');
    });

    test('exhausted is the absence of a cursor, even on a full page', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': List<dynamic>.generate(15, (int i) => _card('r$i')), 'nextCursor': null,
          }));
      final ListingsPage page = await s.api().fetchBoard(offerGroup: ListingOfferGroup.sale);
      expect(page.listings.length, 15);
      expect(page.exhausted, isTrue);
      expect(page.cursor, isNull);
    });

    test('a district the catalogue does not know falls back to the raw district; unknown condition is unstated', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_card('a', districtId: 999, condition: 'unstated')], 'nextCursor': null}));
      final Listing l = (await s.api().fetchBoard(offerGroup: ListingOfferGroup.sale)).listings.single;
      expect(l.district, 'حي غير مفهرس');
      expect(l.condition, ListingCondition.unstated);
    });

    test('the strip is a bare array: one page, exhausted', () async {
      final _Server s = _Server((http.Request req) => _ok(<dynamic>[_card('a'), _card('b')]));
      final ListingsPage page = await s.api().fetchStrip();
      expect(s.requests.last.url.path, '/api/v1/listings/strip');
      expect(s.requests.last.url.queryParameters, <String, String>{'limit': '6'});
      expect(page.listings.length, 2);
      expect(page.exhausted, isTrue);
    });

    test('a detail carries its pictures, specs and contact phone; 404 is null', () async {
      final _Server s = _Server((http.Request req) {
        if (req.url.path.endsWith('/gone')) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        final Map<String, dynamic> d = _card('d')..remove('coverImage');
        d['images'] = <String>['https://files.mokawlon.com/public/images/d1.webp', 'https://files.mokawlon.com/public/images/d2.webp'];
        d['specs'] = <String, dynamic>{'grade': '42.5'};
        d['contactPhone'] = '+966552180138';
        d['locationUrl'] = 'https://maps.example/x';
        d['sellerName'] = 'مؤسسة البناء';
        d['sellerImageUrl'] = 'https://files.mokawlon.com/public/images/seller.webp';
        d['sellerRatings'] = <String, dynamic>{'overall': <String, dynamic>{'count': 3, 'avg': 3.3}, 'project': <String, dynamic>{'count': 2, 'avg': 4.5}, 'property': <String, dynamic>{'count': 1, 'avg': 2}, 'good': <String, dynamic>{'count': 0, 'avg': null}};
        return _ok(d);
      });
      final ListingsApi api = s.api();
      final Listing? d = await api.fetchOne('d');
      expect(d, isNotNull);
      expect(d!.images.length, 2);
      expect(d.isCard, isFalse, reason: 'the listing whole is not read again');
      expect(d.specs['grade'], '42.5');
      expect(d.contactPhone, '+966552180138');
      expect(d.locationUrl, 'https://maps.example/x');
      expect(<String>[d.ownerName, d.ownerImageUrl], <String>['مؤسسة البناء', 'https://files.mokawlon.com/public/images/seller.webp'],
          reason: 'the seller line shows them (before S-C3 the name never came, so the line never showed)');
      expect(<Object?>[d.ownerRatings?.overall.avg, d.ownerRatings?.overall.count, d.ownerRatings?.property.avg],
          <Object?>[3.3, 3, 2.0], reason: 'the seller line draws the seller\'s stars from the detail (14 Nov 2026)');
      expect(await api.fetchOne('gone'), isNull);
      expect(await api.fetchOne(''), isNull);
    });

    test("THE PICTURE'S NAME is the detail's (S-C3, gen4 a8ee3e11): backend/core declares sellerName and sellerImageUrl on LISTING_DETAIL_SCHEMA, and the app reads those keys — a rename on either side is red", () {
      final String core = File('../backend/core/src/listing-detail.ts').readAsStringSync();
      final int at = core.indexOf('export const LISTING_DETAIL_SCHEMA = {');
      expect(at, isNonNegative, reason: 'the schema moved: find it, or this proves nothing');
      final String schema = core.substring(at, core.indexOf('} as const;', at));
      expect(schema, contains("\n    sellerName: { type: 'string' },"), reason: 'the detail no longer declares the seller\'s name');
      expect(schema, contains("\n    sellerImageUrl: { type: ['string', 'null'] },"), reason: 'the detail no longer declares the seller\'s picture');
      final String app = File('lib/data/api/listings_api.dart').readAsStringSync();
      expect(app, contains("'ownerName': a['sellerName'] is String ? a['sellerName'] : '',"), reason: 'the app reads another key');
      expect(app, contains("'ownerImageUrl': a['sellerImageUrl'] is String ? a['sellerImageUrl'] : '',"), reason: 'the app reads another key');
      // The stars (14 Nov 2026), the same way.
      expect(schema, contains("\n    sellerRatings: RATING_SUMMARY_SCHEMA,"), reason: 'the detail no longer declares the seller\'s ratings');
      expect(app, contains("'ownerRatings': a['sellerRatings'],"), reason: 'the app reads another key for the stars');
    });
  });

  group('the vocabularies, whole', () {
    test('every member of the four Dart enums has an API word that parses back to it', () async {
      // The adapter is one table per vocabulary and this is its totality: the API speaks the
      // enum's own names (condition's `isNew` is the one the model spells `new` on the wire),
      // and `unstated` is the model's ''. A member this test does not reach is a word the
      // adapter would drop (c8, 53a audit).
      final List<Map<String, dynamic>> items = <Map<String, dynamic>>[];
      int n = 0;
      for (final ListingCondition c in ListingCondition.values) {
        items.add(_card('c${n++}', condition: c.name));
      }
      for (final ListingPriceUnit u in ListingPriceUnit.values) {
        items.add(_card('u${n++}')..['priceUnit'] = u.name);
      }
      for (final ListingDeliveryScope d in ListingDeliveryScope.values) {
        items.add(_card('d${n++}')..['deliveryScope'] = d.name);
      }
      for (final ListingDealStatus s in ListingDealStatus.values) {
        items.add(_card('s${n++}')..['dealStatus'] = s.name);
      }
      final _Server srv = _Server((http.Request req) => _ok(<String, dynamic>{'items': items, 'nextCursor': null}));
      final List<Listing> rows = (await srv.api().fetchBoard(offerGroup: ListingOfferGroup.sale)).listings;
      int i = 0;
      for (final ListingCondition c in ListingCondition.values) {
        expect(rows[i++].condition, c, reason: 'condition ${c.name}');
      }
      for (final ListingPriceUnit u in ListingPriceUnit.values) {
        expect(rows[i++].priceUnit, u, reason: 'priceUnit ${u.name}');
      }
      for (final ListingDeliveryScope d in ListingDeliveryScope.values) {
        expect(rows[i++].deliveryScope, d, reason: 'deliveryScope ${d.name}');
      }
      for (final ListingDealStatus s in ListingDealStatus.values) {
        expect(rows[i++].dealStatus, s, reason: 'dealStatus ${s.name}');
      }
      expect(i, rows.length);
    });

    test('a deal-status word this build does not know is reserved, never for sale; absent is for sale', () async {
      final _Server srv = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[_card('a')..['dealStatus'] = 'escrow', _card('b')..['dealStatus'] = null],
            'nextCursor': null,
          }));
      final List<Listing> rows = (await srv.api().fetchBoard(offerGroup: ListingOfferGroup.sale)).listings;
      expect(rows[0].dealStatus, ListingDealStatus.reserved);
      expect(rows[0].isLive, isTrue, reason: 'still shown, just not presented as available');
      expect(rows[1].dealStatus, ListingDealStatus.available);
    });
  });

  group('when the API says no', () {
    test('the code is what the exception carries — bad_cursor with its issues, not a status', () async {
      final _Server s = _Server((http.Request req) => http.Response(
          jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor', 'issues': <String>['cursor is not one this route minted']}}), 400, headers: _json));
      await expectLater(
        s.api().fetchBoard(offerGroup: ListingOfferGroup.sale, startAfter: const PageCursor('junk')),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'bad_cursor').having((ApiException e) => e.status, 'status', 400).having((ApiException e) => e.issues, 'issues', hasLength(1))),
      );
    });

    test('nothing answering is network, status 0; an unparseable body too', () async {
      final _Server down = _Server((http.Request req) => throw Exception('connection refused'));
      await expectLater(down.api().fetchStrip(), throwsA(isA<ApiException>().having((ApiException e) => e.isNetwork, 'isNetwork', isTrue)));
      final _Server garbage = _Server((http.Request req) => http.Response('<html>', 502));
      await expectLater(garbage.api().fetchStrip(), throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 502).having((ApiException e) => e.code, 'code', 'network')));
    });

    test('a failed catalogue fetch is not remembered: the next call tries again', () async {
      int placesCalls = 0;
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        client: MockClient((http.Request req) async {
          if (req.url.path.endsWith('/places')) {
            placesCalls++;
            if (placesCalls == 1) return http.Response('', 503);
            return _ok(_places);
          }
          return _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null});
        }),
      );
      final ListingsApi api = ListingsApi(client, PlacesApi(client));
      await expectLater(api.fetchStrip(), throwsA(isA<ApiException>()));
      expect((await api.fetchStrip()).exhausted, isTrue);
      expect(placesCalls, 2);
    });
  });

  // GOODS B9: «مدة الإيجار» and «وحدة البيع» ride in the ranges and reach H1 as `period` and `unit`, on their own tab.
  group('the board request: the period and the unit', () {
    test('a period goes as its name and a unit as its stored key; neither is sent when not set', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final ListingsApi api = s.api();
      await api.fetchBoard(offerGroup: ListingOfferGroup.rent, ranges: const MarketRanges(period: ListingPriceUnit.perWeek, priceMax: 700),
          sort: ListingSort.cheapest);
      expect(s.requests.last.url.queryParameters['period'], 'perWeek');
      expect(s.requests.last.url.queryParameters['priceMax'], '700');
      expect(s.requests.last.url.queryParameters['sort'], 'priceAsc');
      expect(s.requests.last.url.queryParameters.containsKey('unit'), isFalse);
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale, categories: const <String>['rebar'], ranges: const MarketRanges(unit: 'طن'));
      expect(s.requests.last.url.queryParameters['unit'], 'طن');
      expect(s.requests.last.url.queryParameters['category'], 'rebar');
      expect(s.requests.last.url.queryParameters.containsKey('period'), isFalse);
      await api.fetchBoard(offerGroup: ListingOfferGroup.sale);
      expect(s.requests.last.url.queryParameters.keys.toSet().intersection(<String>{'period', 'unit'}), isEmpty);
    });
  });
}
