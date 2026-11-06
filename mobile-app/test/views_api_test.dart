// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// VIEW-COUNTS (the owner, 6 Nov 2026): a property's, a listing's and a sponsored advert's page
// counts its opening through G11, H8 and I7, and the owner's own lists read the number back.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/api/views_api.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000a1';

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref',
    refreshValidUntil: DateTime.utc(2099));

ViewCounter _counter(List<http.Request> seen, http.Response Function(http.Request) answer) => ViewCounter(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        seen.add(req);
        return answer(req);
      }),
    ));

http.Response _json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});

http.Response _counted(bool yes) => _json(<String, dynamic>{'counted': yes});

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('THE DOOR', () {
    test('each target posts to its own route, signed, with an empty body', () async {
      for (final (ViewTarget target, String path) in <(ViewTarget, String)>[
        (ViewTarget.property, '/api/v1/properties/$_id/views'),
        (ViewTarget.listing, '/api/v1/listings/$_id/views'),
        (ViewTarget.ad, '/api/v1/ads/$_id/views'),
      ]) {
        final List<http.Request> seen = <http.Request>[];
        expect(await _counter(seen, (_) => _counted(true)).record(target, _id), isTrue);
        expect(<String>[seen.single.method, seen.single.url.path, '${seen.single.headers['authorization']}'],
            <String>['POST', path, 'Bearer acc']);
        expect(jsonDecode(seen.single.body), <String, dynamic>{});
      }
    });

    test('counted false is false; a 404 (not on the board) is null; any other refusal is thrown', () async {
      expect(await _counter(<http.Request>[], (_) => _counted(false)).record(ViewTarget.property, _id), isFalse);
      expect(
          await _counter(<http.Request>[], (_) => _json(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}, 404))
              .record(ViewTarget.property, _id),
          isNull);
      await expectLater(
          _counter(<http.Request>[], (_) => _json(<String, dynamic>{'error': <String, dynamic>{'code': 'internal'}}, 500))
              .record(ViewTarget.property, _id),
          throwsA(isA<ApiException>()));
    });

    test('the three routes are the ones the API declares', () {
      final String routes = File('../backend/api/src/views-routes.ts').readAsStringSync();
      expect(routes, contains("['properties', 'property'], ['listings', 'listing'], ['ads', 'sponsoredAd']"));
      expect(routes, contains(r"app.post(`/api/v1/${path}/:id/views`"));
    });
  });

  group('ONE OPENING, ONCE PER DEVICE', () {
    test('a guest is never counted: nothing is sent', () async {
      final List<http.Request> seen = <http.Request>[];
      await countOpening(counter: _counter(seen, (_) => _counted(true)), target: ViewTarget.ad, id: _id, signedIn: false);
      expect(seen, isEmpty);
    });

    test('signed in: one call, the counted view is told once, and the next opening sends nothing', () async {
      final List<http.Request> seen = <http.Request>[];
      final ViewCounter counter = _counter(seen, (_) => _counted(true));
      int told = 0;
      await countOpening(counter: counter, target: ViewTarget.property, id: _id, signedIn: true, onCounted: () => told++);
      await countOpening(counter: counter, target: ViewTarget.property, id: _id, signedIn: true, onCounted: () => told++);
      expect(seen, hasLength(1));
      expect(told, 1);
    });

    test('not counted (the owner, or seen today): nothing is told, and the device does not ask again', () async {
      final List<http.Request> seen = <http.Request>[];
      final ViewCounter counter = _counter(seen, (_) => _counted(false));
      int told = 0;
      await countOpening(counter: counter, target: ViewTarget.property, id: _id, signedIn: true, onCounted: () => told++);
      await countOpening(counter: counter, target: ViewTarget.property, id: _id, signedIn: true, onCounted: () => told++);
      expect(seen, hasLength(1));
      expect(told, 0);
    });

    test('a 404 or a failure leaves the device unmarked, so the next opening asks again; a failure is reported, never thrown', () async {
      final List<http.Request> seen = <http.Request>[];
      int status = 404;
      final ViewCounter counter =
          _counter(seen, (_) => _json(<String, dynamic>{'error': <String, dynamic>{'code': 'x'}}, status));
      final List<Object> errors = <Object>[];
      await countOpening(counter: counter, target: ViewTarget.listing, id: _id, signedIn: true, onError: (Object e, _) => errors.add(e));
      expect(errors, isEmpty, reason: 'a 404 is an answer, not a failure');
      status = 500;
      await countOpening(counter: counter, target: ViewTarget.listing, id: _id, signedIn: true, onError: (Object e, _) => errors.add(e));
      expect(errors, hasLength(1));
      status = 200;
      await countOpening(counter: _counter(seen, (_) => _counted(true)), target: ViewTarget.listing, id: _id, signedIn: true);
      expect(seen, hasLength(3), reason: 'asked on every opening until one was answered');
    });

    test('the mark is per target: a property and an advert with the same id are two openings', () async {
      final List<http.Request> seen = <http.Request>[];
      final ViewCounter counter = _counter(seen, (_) => _counted(true));
      await countOpening(counter: counter, target: ViewTarget.property, id: _id, signedIn: true);
      await countOpening(counter: counter, target: ViewTarget.ad, id: _id, signedIn: true);
      expect(seen.map((http.Request r) => r.url.path), <String>['/api/v1/properties/$_id/views', '/api/v1/ads/$_id/views']);
    });
  });

  group('THE CUBITS', () {
    test('a property opened by a signed-in viewer is counted, and the page\'s copy gains the view', () async {
      final List<http.Request> seen = <http.Request>[];
      final PropertiesCubit cubit = PropertiesCubit(views: _counter(seen, (_) => _counted(true)))..phone = '+966500000001';
      final Property property = Property.fromJson(<String, dynamic>{'views': 4}, id: _id);
      await cubit.registerPropertyView(property);
      expect(seen.single.url.path, '/api/v1/properties/$_id/views');
      expect(property.views, 5);
      await cubit.close();
    });

    test('an advert opened with no one signed in sends nothing', () async {
      final List<http.Request> seen = <http.Request>[];
      final SponsoredCubit cubit = SponsoredCubit()..views = _counter(seen, (_) => _counted(true));
      final SponsoredAd ad = SponsoredAd.fromJson(<String, dynamic>{'views': 2}, id: _id);
      await cubit.registerAdView(ad);
      expect(seen, isEmpty);
      expect(ad.views, 2);
      await cubit.close();
    });
  });

  group('THE OWNER READS THE NUMBER BACK', () {
    test('a listing, an advert and a request read `views` as served, and 0 when it is absent', () {
      final PlaceNames names = PlaceNames.fromJson(const <String, dynamic>{});
      final TradeNames trades = TradeNames.fromJson(const <String, dynamic>{});
      const String me = '+966500000001';
      expect(listingJsonFromApi(<String, dynamic>{'id': _id, 'views': 7}, names)['views'], 7);
      expect(listingJsonFromApi(<String, dynamic>{'id': _id}, names)['views'], 0);
      expect(adJsonFromMine(<String, dynamic>{'id': _id, 'views': 3}, names, trades, const <AdPhoto>[], phone: me)['views'], 3);
      expect(adJsonFromMine(<String, dynamic>{'id': _id}, names, trades, const <AdPhoto>[], phone: me)['views'], 0);
      expect(requestJsonFromMine(<String, dynamic>{'id': _id, 'views': 9}, names, trades, phone: me)['views'], 9);
      expect(requestJsonFromMine(<String, dynamic>{'id': _id}, names, trades, phone: me)['views'], 0);
    });
  });
}
