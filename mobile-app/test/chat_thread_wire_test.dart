// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CLOSED-CHATS WIRE, AS THE APP READS IT (PLAN §6, §19.4; B3 serves it). J1 is asked a tab at a time (`state`, `kind`), and a
// cursor the server refuses (400 bad_cursor) is read from the top. Each row gains `closedAt` and `closedAs`, `about` (the listing,
// per kind) and `person` (a people chat's other party); J3's thread the same; J8 gains `tabs`. Read as sent: a word this build does
// not know is open / none, never a neighbour (LESSONS «a parser's fallback»); `closedAt` is null exactly when `closedAs` is '';
// `person.kind` is 'contractor' only on that word; a field the server does not send is absent, so a server before them draws
// today's page.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';

const String _me = 'me';
const String _account = '01a0c1d2-0000-7000-8000-0000000000b9', _other = '01a0c1d2-0000-7000-8000-0000000000b1';

/// The API over a mock: [answer] answers each request; [seen] is what was asked, `path?query`.
ApiClient _client(http.Response Function(http.Request) answer, List<String> seen) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1',
      build: '34',
      platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: _account, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2099))),
      client: MockClient((http.Request r) async {
        seen.add(r.url.query.isEmpty ? r.url.path : '${r.url.path}?${r.url.query}');
        return answer(r);
      }),
    );

http.Response _json(int status, Object body) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: const <String, String>{'content-type': 'application/json; charset=utf-8'});

Map<String, Object?> _row(String id, {String? kind, Map<String, Object?> extra = const <String, Object?>{}}) => <String, Object?>{
      'id': id, 'otherId': _other, 'otherName': 'سلطان', 'otherImageUrl': '', 'projectSummary': 'عنوان', 'requestId': null,
      'advertKind': kind, 'advertId': kind == null ? null : 'ad-$id', 'lastMessageText': 'مرحبا',
      'lastMessageAt': '2026-11-13T10:00:00.000Z', 'lastMessageMine': false, 'unread': 0, 'createdAt': '2026-11-13T09:00:00.000Z',
      ...extra,
    };

/// J1 answering [rows], read through ChatApi with [places] and [trades] when given.
Future<List<ChatThreadModel>> _read(List<Map<String, Object?>> rows,
    {Future<PlaceNames> Function()? places, Future<TradeNames> Function()? trades}) async {
  final ChatApi api = ChatApi(
    _client((http.Request r) => _json(200, <String, Object?>{'items': rows, 'nextCursor': null}), <String>[]),
    places: places,
    trades: trades,
  );
  return (await api.fetchThreads(myPhone: _me)).items;
}

final PlaceNames _places = PlaceNames.fromJson(<String, dynamic>{
  'regions': <Object?>[<String, Object?>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Object?>[<String, Object?>{'id': 11, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Object?>[<String, Object?>{'id': 101, 'cityId': 11, 'name': 'الملقا'}],
});
final TradeNames _trades = TradeNames(const <int, String>{3: 'سباكة', 4: 'كهرباء', 5: 'دهانات', 6: 'عزل'});

void main() {
  group('J1, A TAB AT A TIME', () {
    test('the tab names its state, and its kind unless «الكل»; the legacy call names neither', () async {
      final List<String> seen = <String>[];
      final ChatApi api = ChatApi(_client((http.Request r) => _json(200, <String, Object?>{'items': <Object?>[], 'nextCursor': null}), seen));
      await api.fetchThreads(myPhone: _me);
      await api.fetchThreads(myPhone: _me, state: ChatTabState.open, kind: ChatTabKind.all);
      await api.fetchThreads(myPhone: _me, state: ChatTabState.closed, kind: ChatTabKind.property);
      await api.fetchThreads(myPhone: _me, state: ChatTabState.open, kind: ChatTabKind.people);
      await api.fetchThreads(myPhone: _me, state: ChatTabState.agreed, kind: ChatTabKind.all);
      // «مغلقة» asks for the read-only chats alone ('readOnly'), never the two-tab build's 'closed', which holds the agreed too.
      expect(seen, <String>[
        '/api/v1/chats?limit=20',
        '/api/v1/chats?limit=20&state=open',
        '/api/v1/chats?limit=20&state=readOnly&kind=property',
        '/api/v1/chats?limit=20&state=open&kind=people',
        '/api/v1/chats?limit=20&state=agreed',
      ]);
    });

    test('A CURSOR THE SERVER REFUSES (400 bad_cursor, another tab\'s or an old one) is dropped and the tab read from the top; '
        'any other refusal, and a refusal of a first page, is thrown', () async {
      final List<String> seen = <String>[];
      String code = 'bad_cursor';
      final ChatApi api = ChatApi(_client((http.Request r) {
        if (r.url.queryParameters.containsKey('cursor') || code != 'bad_cursor') {
          return _json(400, <String, Object?>{'error': <String, Object?>{'code': code}});
        }
        return _json(200, <String, Object?>{'items': <Object?>[_row('c1')], 'nextCursor': 'fresh'});
      }, seen));
      final ChatPage<ChatThreadModel> page =
          await api.fetchThreads(myPhone: _me, cursor: const PageCursor('old'), state: ChatTabState.open, kind: ChatTabKind.property);
      expect(seen, <String>[
        '/api/v1/chats?limit=20&state=open&kind=property&cursor=old',
        '/api/v1/chats?limit=20&state=open&kind=property',
      ]);
      expect(<Object?>[page.items.single.id, page.cursor?.token], <Object?>['c1', 'fresh']);
      code = 'validation';
      await expectLater(api.fetchThreads(myPhone: _me, cursor: const PageCursor('old'), state: ChatTabState.open),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'validation')));
      code = 'bad_cursor';
      seen.clear();
      await expectLater(api.fetchThreads(myPhone: _me, state: ChatTabState.open), completes);
      expect(seen.length, 1);
    });
  });

  group('CLOSED', () {
    test('closed only on «agreed» or «readOnly» WITH a time; anything else is open, and then BOTH halves are dropped', () async {
      const String at = '2026-11-13T09:30:00.000Z';
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('agreed', kind: 'property', extra: <String, Object?>{'closedAs': 'agreed', 'closedAt': at}),
        _row('readOnly', kind: 'listing', extra: <String, Object?>{'closedAs': 'readOnly', 'closedAt': at}),
        _row('near-miss', kind: 'property', extra: <String, Object?>{'closedAs': 'Agreed', 'closedAt': at}),
        _row('unknown', kind: 'property', extra: <String, Object?>{'closedAs': 'closed', 'closedAt': at}),
        _row('no-word', kind: 'property', extra: <String, Object?>{'closedAt': at}),
        _row('no-time', kind: 'property', extra: <String, Object?>{'closedAs': 'agreed'}),
        _row('bad-time', kind: 'property', extra: <String, Object?>{'closedAs': 'readOnly', 'closedAt': 'yesterday'}),
        _row('null', kind: 'property', extra: <String, Object?>{'closedAs': null, 'closedAt': null}),
        _row('older-server', kind: 'property'),
      ]);
      expect(<String, Object?>{for (final ChatThreadModel t in got) t.id: <Object?>[t.closedAs, t.closedAt?.toUtc()]}, <String, Object?>{
        'agreed': <Object?>['agreed', DateTime.utc(2026, 11, 13, 9, 30)],
        'readOnly': <Object?>['readOnly', DateTime.utc(2026, 11, 13, 9, 30)],
        'near-miss': <Object?>['', null],
        'unknown': <Object?>['', null],
        'no-word': <Object?>['', null],
        'no-time': <Object?>['', null],
        'bad-time': <Object?>['', null],
        'null': <Object?>['', null],
        'older-server': <Object?>['', null],
      });
      for (final ChatThreadModel t in got) {
        expect(t.closedAs.isEmpty, t.closedAt == null, reason: '${t.id}: closedAt is null exactly when closedAs is \'\'');
      }
      // Each under the top tab its own mark names: the two who agreed «مكتملة», the read-only «مغلقة», the rest «نشطة».
      expect(<String, ChatTabState>{for (final ChatThreadModel t in got) t.id: t.tabState}, <String, ChatTabState>{
        'agreed': ChatTabState.agreed,
        'readOnly': ChatTabState.closed,
        'near-miss': ChatTabState.open,
        'unknown': ChatTabState.open,
        'no-word': ChatTabState.open,
        'no-time': ChatTabState.open,
        'bad-time': ChatTabState.open,
        'null': ChatTabState.open,
        'older-server': ChatTabState.open,
      });
    });

    test('J3, the room\'s own read, says closed the same way', () async {
      final ChatApi api = ChatApi(_client(
          (http.Request r) => _json(200, <String, Object?>{
                'thread': _row('k1', kind: 'request', extra: <String, Object?>{'closedAs': 'readOnly', 'closedAt': '2026-11-13T09:30:00.000Z'}),
                'messages': <Object?>[],
              }),
          <String>[]));
      final ChatThreadModel t = (await api.thread('k1', myPhone: _me))!;
      expect(<Object?>[t.closedAs, t.isClosed, t.tabState, t.tabKind], <Object?>['readOnly', true, ChatTabState.closed, ChatTabKind.request]);
    });
  });

  group('ABOUT', () {
    test('a property\'s, a good\'s, a project\'s and a sponsored ad\'s, field by field, with the place named by the catalogue', () async {
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('p', kind: 'property', extra: <String, Object?>{
          'about': <String, Object?>{
            'kind': 'property', 'title': 'شقة', 'status': 'live', 'mine': false, 'propertyType': 'apartment', 'offerType': 'yearlyRent',
            'offerGroup': 'rent', 'price': 85000, 'priceNegotiable': true, 'area': 120, 'bedrooms': 3, 'bathrooms': 2, 'cityId': 11,
            'districtId': 101, 'deal': <String, Object?>{'state': 'proposed', 'mine': true},
          },
        }),
        _row('l', kind: 'listing', extra: <String, Object?>{
          'about': <String, Object?>{
            'kind': 'listing', 'title': 'حديد', 'status': 'sold', 'mine': true, 'categoryKey': 'rebar', 'condition': 'isNew', 'price': 2450,
            'priceText': '', 'priceUnit': 'perUnit', 'unitKey': 'طن', 'unitRaw': null, 'priceNegotiable': false, 'cityId': 11, 'districtId': null,
            'deal': null,
          },
        }),
        _row('r', kind: 'request', extra: <String, Object?>{
          'about': <String, Object?>{
            'kind': 'request', 'title': 'ترميم', 'status': 'inProgress', 'mine': false, 'projectTypeKey': 'renovation', 'trades': <int>[3, 4],
            'budgetMin': 50000, 'budgetMax': 80000, 'isUrgent': true, 'applicationsCount': 5, 'cityId': 11, 'districtId': 101,
            'quote': 'pending', 'hire': 'hired',
          },
        }),
        _row('s', kind: 'sponsoredAd', extra: <String, Object?>{
          'about': <String, Object?>{'kind': 'sponsoredAd', 'title': 'عرض', 'status': 'paused', 'mine': true, 'price': 10, 'priceText': 'من 10', 'cityId': 11},
        }),
        // A good priced per a unit the seller wrote in their own words: the catalogue's unit is null, the words are the unit.
        _row('l2', kind: 'listing', extra: <String, Object?>{
          'about': <String, Object?>{
            'kind': 'listing', 'title': 'سلك', 'status': 'live', 'mine': false, 'categoryKey': 'cable', 'price': 30, 'priceText': '',
            'priceUnit': 'perUnit', 'unitKey': null, 'unitRaw': 'رول', 'priceNegotiable': false, 'cityId': null, 'districtId': null, 'deal': null,
          },
        }),
      ], places: () async => _places);
      final ChatAboutProperty p = got[0].about! as ChatAboutProperty;
      expect(<Object?>[p.kind, p.title, p.status, p.mine, p.propertyType, p.offerType, p.offerGroup, p.price, p.priceNegotiable, p.area,
            p.bedrooms, p.bathrooms, p.cityId, p.districtId, p.city, p.district, p.deal?.state, p.deal?.mine],
          <Object?>[ChatAdvertKind.property, 'شقة', ChatAboutStatus.live, false, 'apartment', 'yearlyRent', 'rent', 85000, true, 120, 3, 2, 11,
            101, 'الرياض', 'الملقا', ChatDealState.proposed, true]);
      final ChatAboutListing l = got[1].about! as ChatAboutListing;
      expect(<Object?>[l.status, l.mine, l.categoryKey, l.condition, l.price, l.priceUnit, l.city, l.district, l.deal],
          <Object?>[ChatAboutStatus.sold, true, 'rebar', 'isNew', 2450, 'perUnit', 'الرياض', '', null]);
      expect(l.unit, 'طن', reason: 'the catalogue\'s unit rides with the price');
      expect((got[4].about! as ChatAboutListing).unit, 'رول', reason: 'a unit the seller wrote in their own words is the unit');
      final ChatAboutRequest r = got[2].about! as ChatAboutRequest;
      expect(<Object?>[r.status, r.projectTypeKey, r.trades, r.budgetMin, r.budgetMax, r.isUrgent, r.applicationsCount, r.city, r.district,
            r.quote, r.hire],
          <Object?>[ChatAboutStatus.inProgress, 'renovation', <int>[3, 4], 50000, 80000, true, 5, 'الرياض', 'الملقا', 'pending', 'hired']);
      final ChatAboutSponsoredAd s = got[3].about! as ChatAboutSponsoredAd;
      expect(<Object?>[s.status, s.mine, s.title, s.price, s.priceText, s.city], <Object?>[ChatAboutStatus.paused, true, 'عرض', 10, 'من 10', 'الرياض']);
    });

    test('none: missing, a kind this build does not know, another kind than the chat\'s, on a general chat; a status of another '
        'kind or unknown reads as none; a removed one is its kind with no facts', () async {
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('missing', kind: 'property'),
        _row('boat', kind: 'property', extra: <String, Object?>{'about': <String, Object?>{'kind': 'boat', 'title': 'x', 'status': 'live'}}),
        _row('other-kind', kind: 'property', extra: <String, Object?>{'about': <String, Object?>{'kind': 'listing', 'status': 'live'}}),
        _row('general', extra: <String, Object?>{'about': <String, Object?>{'kind': 'property', 'status': 'live'}}),
        _row('sold-property', kind: 'property', extra: <String, Object?>{'about': <String, Object?>{'kind': 'property', 'status': 'sold'}}),
        _row('odd-status', kind: 'request', extra: <String, Object?>{'about': <String, Object?>{'kind': 'request', 'status': 'Open'}}),
        _row('removed', kind: 'listing', extra: <String, Object?>{'about': <String, Object?>{'kind': 'listing', 'status': 'removed'}}),
      ]);
      expect(got.map((ChatThreadModel t) => t.about == null).toList(), <bool>[true, true, true, true, false, false, false]);
      expect(<ChatAboutStatus>[got[4].about!.status, got[5].about!.status, got[6].about!.status],
          <ChatAboutStatus>[ChatAboutStatus.none, ChatAboutStatus.none, ChatAboutStatus.removed]);
      final ChatAboutListing removed = got[6].about! as ChatAboutListing;
      expect(<Object?>[removed.title, removed.price, removed.status.bare], <Object?>['', null, true]);
    });

    test('an unknown deal state, quote or hire reads as none', () async {
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('p', kind: 'property', extra: <String, Object?>{
          'about': <String, Object?>{'kind': 'property', 'status': 'live', 'deal': <String, Object?>{'state': 'Confirmed', 'mine': true}},
        }),
        _row('r', kind: 'request', extra: <String, Object?>{
          'about': <String, Object?>{'kind': 'request', 'status': 'open', 'quote': 'maybe', 'hire': 'Done'},
        }),
      ]);
      expect((got[0].about! as ChatAboutProperty).deal, isNull);
      expect(<String>[(got[1].about! as ChatAboutRequest).quote, (got[1].about! as ChatAboutRequest).hire], <String>['', '']);
    });
  });

  group('PERSON', () {
    test('on a people chat only; «contractor» only on that word; trades only for a contractor, at most three, named, unknown left out; '
        'no rating at no count', () async {
      Map<String, Object?> person(Object? kind, {Object? rating, List<int> trades = const <int>[]}) => <String, Object?>{
            'kind': kind, 'city': 'الرياض', 'verified': true, 'nafathVerified': false, 'rating': rating,
            'trades': <Object?>[for (int i = 0; i < trades.length; i++) <String, Object?>{'tradeId': trades[i], 'ordinal': i, 'isPrimary': i == 0}],
          };
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('contractor', extra: <String, Object?>{'person': person('contractor', rating: <String, Object?>{'avg': 4.6, 'count': 12}, trades: <int>[3, 99, 4, 5, 6])}),
        _row('Contractor', extra: <String, Object?>{'person': person('Contractor', trades: <int>[3])}),
        _row('customer', kind: 'sponsoredAd', extra: <String, Object?>{'person': person('customer', rating: <String, Object?>{'avg': 5, 'count': 0}, trades: <int>[3])}),
        _row('no-kind', extra: <String, Object?>{'person': person(null)}),
        _row('on-a-property', kind: 'property', extra: <String, Object?>{'person': person('contractor')}),
        _row('older-server'),
      ], trades: () async => _trades);
      final ChatPerson c = got[0].person!;
      expect(<Object?>[c.contractor, c.city, c.verified, c.nafathVerified, c.ratingAvg, c.ratingCount, c.trades],
          <Object?>[true, 'الرياض', true, false, 4.6, 12, <String>['سباكة', 'كهرباء', 'دهانات']]);
      expect(<Object?>[got[1].person!.contractor, got[1].person!.trades], <Object?>[false, <String>[]]);
      expect(<Object?>[got[2].person!.contractor, got[2].person!.ratingAvg, got[2].person!.trades], <Object?>[false, null, <String>[]]);
      expect(got[3].person!.contractor, isFalse);
      expect(<Object?>[got[4].person, got[5].person], <Object?>[null, null]);
    });
  });

  group('NAMES', () {
    test('the catalogues are asked only for a page that names an id; one that fails names nothing, and the page is read', () async {
      int places = 0, trades = 0;
      await _read(<Map<String, Object?>>[_row('g'), _row('p', kind: 'property')],
          places: () async {
            places++;
            return _places;
          },
          trades: () async {
            trades++;
            return _trades;
          });
      expect(<int>[places, trades], <int>[0, 0], reason: 'no id on the page: no catalogue');
      final List<ChatThreadModel> got = await _read(<Map<String, Object?>>[
        _row('p', kind: 'property', extra: <String, Object?>{'about': <String, Object?>{'kind': 'property', 'status': 'live', 'cityId': 11}}),
      ], places: () async => throw const ApiException(503, 'unavailable'));
      expect(<Object?>[got.single.id, (got.single.about! as ChatAboutProperty).city, (got.single.about! as ChatAboutProperty).cityId],
          <Object?>['p', '', 11]);
    });
  });

  group('J8 TABS', () {
    test('the counts by top tab and chip, each capped at 100; a missing or odd number counts 0; the two-tab `closed` row is no tab; none sent, no tabs', () async {
      final List<String> seen = <String>[];
      final ChatUnread unread = ChatUnread.api(_client(
          (http.Request r) => _json(200, <String, Object?>{
                'unread': 130,
                'tabs': <String, Object?>{
                  'open': <String, Object?>{'all': 250, 'property': 2, 'listing': 'many', 'request': 0, 'people': 3},
                  'agreed': <String, Object?>{'all': 6, 'listing': 6},
                  'readOnly': <String, Object?>{'all': 1, 'property': 1},
                  // Both closings, for the two-tab build: never «مغلقة»'s number here.
                  'closed': <String, Object?>{'all': 7, 'property': 1, 'listing': 6},
                },
              }),
          seen));
      await unread.refresh();
      expect(seen, <String>['/api/v1/chats/unread']);
      expect(<String, int>{
        for (final ChatTabState s in ChatTabState.values)
          for (final ChatTabKind k in ChatTabKind.values) '${s.wire}/${k.wire}': unread.countOf(ChatTab(s, k)),
      }, <String, int>{
        'open/all': 100, 'open/property': 2, 'open/request': 0, 'open/listing': 0, 'open/people': 3,
        'agreed/all': 6, 'agreed/property': 0, 'agreed/request': 0, 'agreed/listing': 6, 'agreed/people': 0,
        'readOnly/all': 1, 'readOnly/property': 1, 'readOnly/request': 0, 'readOnly/listing': 0, 'readOnly/people': 0,
      });
      expect(<Object?>[unread.count, unread.label, ChatUnread.labelOf(100), ChatUnread.labelOf(99), ChatUnread.labelOf(0)],
          <Object?>[100, '99+', '99+', '99', null]);
      final ChatUnread older = ChatUnread.api(_client((http.Request r) => _json(200, <String, Object?>{'unread': 4}), <String>[]));
      await older.refresh();
      expect(<Object?>[older.count, older.tabs, older.countOf(ChatTab.openAll)], <Object?>[4, null, 0]);
      unread.clear();
      expect(<Object?>[unread.count, unread.tabs], <Object?>[0, null], reason: 'signed out: nothing carried to the next account');
    });
  });
}
