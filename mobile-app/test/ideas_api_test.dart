// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The ideas gallery over HTTP (C7), driven by a MockClient: what the client sends for each filter
// shape (the pickers' Arabic words → the API's ids), what it makes of an item, how its cursor walks,
// and what it refuses to trust; and the cubit's gallery reading whichever store it is handed.
// Phone-shaped fixtures are declared in backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/ideas_api.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

const String _phone = '+966552160051';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true},
    <String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false},
  ],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[
    <String, dynamic>{'id': 3, 'label': 'سباكة'},
    <String, dynamic>{'id': 7, 'label': 'كهرباء'},
  ],
};

Map<String, dynamic> _item(String id, {Object? cityId = 11, List<int> tradeIds = const <int>[3, 99], String imageUrl = ''}) => <String, dynamic>{
      'id': id,
      'imageUrl': imageUrl.isEmpty ? 'https://files.example.invalid/ideas/$id.webp' : imageUrl,
      'title': 'مجلس $id', 'note': 'تشطيب', 'tradeIds': tradeIds, 'cityId': cityId,
      'createdAt': '2026-10-01T09:00:00.000Z', 'completedOn': null,
      'contractorSlug': 'مؤسسة-$id', 'contractorName': 'مؤسسة $id',
      'contractorImageUrl': 'https://files.example.invalid/avatars/$id.webp', 'contractorVerified': true,
    };

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  IdeasApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return _ok(_places);
        if (req.url.path.endsWith('/trades')) return _ok(_trades);
        return handler(req);
      }),
    );
    return IdeasApi(client, PlacesApi(client), TradesApi(client));
  }

  Iterable<http.Request> get gallery => requests.where((http.Request r) => r.url.path == '/api/v1/ideas');
}

/// A store that answers the pages it is given, in order, and counts the asks.
class _Pages implements IdeasReads {
  _Pages(this.pages);
  final List<IdeasPage> pages;
  final List<String> asked = <String>[];
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    asked.add('$reset|$trade|$city');
    return pages.isEmpty ? IdeasPage.end : pages.removeAt(0);
  }
}

IdeaPhoto _photo(String id, {String phone = ''}) => IdeaPhoto(
      imageUrl: 'https://files.example.invalid/ideas/$id.webp', title: id, note: '', contractorPhone: phone,
      contractorName: 'مقاول', contractorImageUrl: '', contractorLocation: 'الخرج', portfolioId: id);

void main() {
  group('the gallery request', () {
    test('a trade label becomes trade=, a city city=, a region\'s own entry region= (as the directory sends it); the cursor walks per filter shape', () async {
      int calls = 0;
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_item('p${calls++}')], 'nextCursor': 'cur-$calls'}));
      final IdeasApi api = s.api();
      final IdeasPage first = await api.paginateIdeas(reset: true, trade: 'سباكة', city: 'الخرج');
      expect(s.gallery.last.url.queryParameters, <String, String>{'trade': '3', 'city': '11', 'limit': '24'});
      expect(first.exhausted, isFalse);
      await api.paginateIdeas(trade: 'سباكة', city: 'الخرج');
      expect(s.gallery.last.url.queryParameters['cursor'], 'cur-1');
      // «الرياض» is a region's own entry: the gallery sends region=, as the directory does, so the whole province
      // answers and not only the photographs filed under the entry (0546).
      await api.paginateIdeas(reset: true, city: 'الرياض');
      expect(s.gallery.last.url.queryParameters, <String, String>{'region': '10', 'limit': '24'});
      // CONTROL: a city of that region is still the city alone.
      await api.paginateIdeas(reset: true, city: 'الخرج');
      expect(s.gallery.last.url.queryParameters, <String, String>{'city': '11', 'limit': '24'});
      // With a trade, the region composes with it.
      await api.paginateIdeas(reset: true, trade: 'سباكة', city: 'الرياض');
      expect(s.gallery.last.url.queryParameters, <String, String>{'trade': '3', 'region': '10', 'limit': '24'});
      await api.paginateIdeas(reset: true, trade: 'سباكة', city: 'الخرج');
      expect(s.gallery.last.url.queryParameters.containsKey('cursor'), isFalse, reason: 'reset starts the shape over');
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/places')).length, 1);
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/trades')).length, 1);
    });

    test('an unknown trade or place matches nothing, without a request; «الكل» is no place', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}));
      final IdeasApi api = s.api();
      final IdeasPage trade = await api.paginateIdeas(reset: true, trade: 'نجارة السفن');
      final IdeasPage place = await api.paginateIdeas(reset: true, city: 'مدينة لا توجد');
      expect(<bool>[trade.exhausted, place.exhausted], <bool>[true, true]);
      expect(<int>[trade.photos.length, place.photos.length], <int>[0, 0]);
      expect(s.gallery, isEmpty, reason: 'an unknown word is not the whole gallery');
      // CONTROL: the sentinel is no filter, and that does ask.
      await api.paginateIdeas(reset: true, city: AllCities.cities.first);
      expect(s.gallery.single.url.queryParameters, <String, String>{'limit': '24'});
    });

    test('the limit goes as asked, clamped to 1..50 (C7\'s MAX_LIMIT); none asked is C7\'s own page of 24', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_item('p1')], 'nextCursor': 'more'}));
      final IdeasApi api = s.api();
      await api.paginateIdeas(reset: true, limit: 30);
      await api.paginateIdeas(reset: true, limit: 80);
      await api.paginateIdeas(reset: true, limit: 0);
      await api.paginateIdeas(reset: true);
      expect(s.gallery.map((http.Request r) => r.url.queryParameters['limit']), <String>['30', '50', '1', '24']);
    });

    test('the absence of nextCursor is the end, and an ended shape asks nothing more until reset', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'items': <dynamic>[_item('p1')], 'nextCursor': null}));
      final IdeasApi api = s.api();
      expect((await api.paginateIdeas(reset: true)).exhausted, isTrue);
      expect((await api.paginateIdeas()).photos, isEmpty);
      expect(s.gallery.length, 1);
      await api.paginateIdeas(reset: true);
      expect(s.gallery.length, 2);
    });

    test('A READ FROM THE TOP THAT FAILS leaves the place where it was: the next page follows the photographs already read, and an ended gallery stays ended', () async {
      int served = 0;
      bool down = false;
      bool last = false;
      final _Server s = _Server((http.Request req) {
        if (down) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json);
        served++;
        return _ok(<String, dynamic>{'items': <dynamic>[_item('p$served')], 'nextCursor': last ? null : 'cur-$served'});
      });
      final IdeasApi api = s.api();
      await api.paginateIdeas(reset: true);
      await api.paginateIdeas();
      down = true;
      await expectLater(api.paginateIdeas(reset: true), throwsA(isA<ApiException>()));
      down = false;
      await api.paginateIdeas();
      expect(s.gallery.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'cur-1', null, 'cur-2']);
      last = true;
      await api.paginateIdeas(reset: true, trade: 'سباكة');
      down = true;
      await expectLater(api.paginateIdeas(reset: true, trade: 'سباكة'), throwsA(isA<ApiException>()));
      down = false;
      expect(await api.paginateIdeas(trade: 'سباكة'), same(IdeasPage.end));
      expect(s.gallery.length, 6, reason: 'an ended gallery asked again from the top would land under itself');
    });
  });

  group('an item', () {
    test('becomes the tile: the slug to open it by, the city\'s name, the trades\' labels, the id kept — and no phone, even one that arrives', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[<String, dynamic>{..._item('p1'), 'contractorPhone': _phone}],
            'nextCursor': null,
          }));
      final IdeaPhoto p = (await s.api().paginateIdeas(reset: true)).photos.single;
      expect(<Object>[p.portfolioId, p.contractorSlug, p.contractorAddress, p.contractorPhone], <Object>['p1', 'مؤسسة-p1', 'مؤسسة-p1', '']);
      expect(<Object>[p.contractorName, p.contractorLocation, p.contractorVerified, p.title, p.note], <Object>['مؤسسة p1', 'الخرج', true, 'مجلس p1', 'تشطيب']);
      expect(p.trades, <String>['سباكة'], reason: 'an unknown trade id is no chip');
      expect(p.date, '2026-10-01T09:00:00.000Z');
    });

    test('with no picture, or no id, is no tile; with no city it has no place', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{
            'items': <dynamic>[
              <String, dynamic>{..._item('p1'), 'imageUrl': ' '},
              <String, dynamic>{..._item('p2'), 'id': ''},
              _item('p3', cityId: null),
            ],
            'nextCursor': null,
          }));
      final List<IdeaPhoto> photos = (await s.api().paginateIdeas(reset: true)).photos;
      expect(photos.map((IdeaPhoto p) => p.portfolioId), <String>['p3']);
      expect(photos.single.contractorLocation, '');
    });

    test('saved, a Firestore photograph is written as it was; an API one keeps its slug and id', () {
      final Map<String, dynamic> fs = const IdeaPhoto(imageUrl: 'https://files.example.invalid/x.webp', title: 't', note: '',
          contractorPhone: _phone, contractorName: 'n', contractorImageUrl: '', contractorLocation: '').toJson();
      expect(fs.containsKey('contractorSlug') || fs.containsKey('portfolioId'), isFalse);
      final IdeaPhoto api = IdeaPhoto.fromJson(_photo('p9').toJson());
      expect(<String>[api.portfolioId, api.contractorAddress], <String>['p9', '']);
      final IdeaPhoto withSlug = IdeaPhoto.fromJson(<String, dynamic>{..._photo('p9').toJson(), 'contractorSlug': 's-9'});
      expect(withSlug.contractorAddress, 's-9');
    });
  });

  group('the cubit\'s gallery reads the store it is handed', () {
    test('its photographs, one photograph twice once; the filters are the pickers\' words', () async {
      final _Pages store = _Pages(<IdeasPage>[
        IdeasPage(<IdeaPhoto>[_photo('a'), _photo('b'), _photo('a')], exhausted: false),
      ]);
      final UsersCubit cubit = UsersCubit()..ideasReads = store;
      await cubit.paginateIdeas(trade: 'سباكة', city: 'الخرج', keepFilters: false);
      expect(cubit.ideas.map((IdeaPhoto p) => p.portfolioId), <String>['a', 'b']);
      expect(store.asked, <String>['true|سباكة|الخرج']);
      await cubit.close();
    });
  });
}
