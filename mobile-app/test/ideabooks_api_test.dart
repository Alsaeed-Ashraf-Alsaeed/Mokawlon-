// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The دفاتر أفكار over HTTP (N1–N4), driven by a MockClient: which books a sync asks N2 for, how a
// book held here under its Firestore-era id is matched to its migrated copy, what N3 is sent for a
// saved photograph (every text, '' included, cut to its column), and what is never sent at all.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/ideabooks_api.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/idea_model.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160052';

const String _b1 = '01a0c1d2-0000-7000-8000-0000000000b1';
const String _b2 = '01a0c1d2-0000-7000-8000-0000000000b2';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc72';
const String _p1 = '01a0c1d2-0000-7000-8000-0000000000f1';

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: _json);
http.Response _no(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);

Map<String, dynamic> _head(String id, String updatedAt, {Object? legacyKey, bool says = true}) => <String, dynamic>{
      'id': id, 'title': 'كتاب $id', 'updatedAt': updatedAt, 'photos': 1, 'coverUrl': null,
      if (says) 'legacyKey': legacyKey,
    };

Map<String, dynamic> _book(String id, String updatedAt) => <String, dynamic>{
      'id': id, 'title': 'مطبخي', 'updatedAt': updatedAt,
      'photos': <Map<String, dynamic>>[
        <String, dynamic>{
          'ordinal': 2, 'imageUrl': 'https://files.example.invalid/ideas/2.webp', 'title': 'ثاني', 'note': '', 'photoNote': '',
          'contractorId': null, 'contractorName': '', 'contractorImageUrl': '', 'contractorLocation': '', 'contractorVerified': false,
          'trades': <String>[], 'portfolioId': null, 'stillPublished': false, 'savedAt': '2026-10-02T09:00:00.000Z',
        },
        <String, dynamic>{
          'ordinal': 1, 'imageUrl': 'https://files.example.invalid/ideas/1.webp', 'title': 'مجلس', 'note': 'رخام أفتح',
          'photoNote': 'تشطيب كامل', 'contractorId': _c1, 'contractorName': 'مؤسسة الاختبار',
          'contractorImageUrl': 'https://files.example.invalid/avatars/c1.webp', 'contractorLocation': 'الخرج', 'contractorVerified': true,
          'trades': <String>['سباكة', ''], 'portfolioId': _p1, 'stillPublished': true, 'savedAt': '2026-10-03T09:00:00.000Z',
        },
      ],
    };

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  IdeabooksApi api() => IdeabooksApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async {
          requests.add(req);
          return handler(req);
        }),
      ));
  List<String> get asked => requests.map((http.Request r) => '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}').toList();
}

IdeaItem _saved({
  String imageUrl = 'https://files.example.invalid/ideas/1.webp',
  String title = 'مجلس',
  String photoNote = '',
  String note = '',
  String contractorId = '',
  String portfolioId = '',
  String contractorImageUrl = '',
  String contractorName = 'مؤسسة الاختبار',
}) =>
    IdeaItem(
      photo: IdeaPhoto(
        imageUrl: imageUrl, title: title, note: photoNote, contractorPhone: _phone, contractorName: contractorName,
        contractorImageUrl: contractorImageUrl, contractorLocation: 'الخرج', contractorVerified: true,
        trades: const <String>['سباكة'], contractorId: contractorId, portfolioId: portfolioId,
      ),
      note: note,
      savedAt: '2026-10-25 10:00:00.000',
    );

void main() {
  group('PULL (N1, then N2 only where needed)', () {
    test('a book this device does not have, or holds older, is fetched; one it holds as new or newer is not', () async {
      final _Server s = _Server((http.Request r) {
        if (r.url.path.endsWith('/me/ideabooks')) {
          return _ok(<String, dynamic>{'items': <Map<String, dynamic>>[
            _head(_b1, '2026-10-25T08:00:00.000Z'), // newer than this device's 07:00Z copy
            _head(_b2, '2026-10-25T08:00:00.000Z'), // this device's copy is the same edit
            _head('01a0c1d2-0000-7000-8000-0000000000b3', '2026-10-25T08:00:00.000Z'), // not here at all
          ]});
        }
        return _ok(_book(r.url.pathSegments.last, '2026-10-25T08:00:00.000Z'));
      });
      final IdeabooksPull pull = await s.api().pull(_phone, <String, String>{
        _b1: '2026-10-25T07:00:00.000Z',
        _b2: '2026-10-25T08:00:00.000Z',
      });
      expect(s.asked, <String>[
        'GET /me/ideabooks',
        'GET /me/ideabooks/$_b1',
        'GET /me/ideabooks/01a0c1d2-0000-7000-8000-0000000000b3',
      ]);
      expect(pull.books.map((Ideabook b) => b.id), <String>[_b1, '01a0c1d2-0000-7000-8000-0000000000b3']);
      expect(s.requests.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
    });

    test('A BOOK HELD UNDER ITS FIRESTORE-ERA ID is matched to its migrated copy by legacyKey, and compared as that book', () async {
      final _Server s = _Server((http.Request r) => r.url.path.endsWith('/me/ideabooks')
          ? _ok(<String, dynamic>{'items': <Map<String, dynamic>>[
              _head(_b1, '2026-10-25T08:00:00.000Z', legacyKey: 'lx3k9a1'),
              _head(_b2, '2026-10-25T08:00:00.000Z', legacyKey: 'someone-elses-old-id'),
            ]})
          : _ok(_book(r.url.pathSegments.last, '2026-10-25T08:00:00.000Z')));
      final IdeabooksPull pull = await s.api().pull(_phone, <String, String>{
        'lx3k9a1': '2026-10-25 23:00:00.000', // edited here after the migration: newer, so not fetched
        _b2: '2026-10-25T08:00:00.000Z',
      });
      expect(pull.migrated, <String, String>{'lx3k9a1': _b1});
      expect(s.asked, <String>['GET /me/ideabooks'], reason: 'the migrated copy is compared with the book it is, not fetched as new');
      expect(pull.mayMint, isTrue);
    });

    test('A SERVER THAT DOES NOT SAY which old id a book came from may not have new ids minted against it', () async {
      final _Server s = _Server((http.Request r) => r.url.path.endsWith('/me/ideabooks')
          ? _ok(<String, dynamic>{'items': <Map<String, dynamic>>[
              _head(_b1, '2026-10-25T08:00:00.000Z', legacyKey: null),
              _head(_b2, '2026-10-25T08:00:00.000Z', says: false),
            ]})
          : _ok(_book(r.url.pathSegments.last, '2026-10-25T08:00:00.000Z')));
      final IdeabooksPull pull = await s.api().pull(_phone, <String, String>{_b1: '2026-10-25T08:00:00.000Z', _b2: '2026-10-25T08:00:00.000Z'});
      expect(pull.mayMint, isFalse);
      // The control: an empty shelf has nothing a minted id could duplicate.
      final IdeabooksPull none = await _Server((_) => _ok(<String, dynamic>{'items': <dynamic>[]})).api().pull(_phone, const <String, String>{});
      expect(none.mayMint, isTrue);
    });

    test('a book deleted between N1 and N2 is skipped, not an error', () async {
      final _Server s = _Server((http.Request r) => r.url.path.endsWith('/me/ideabooks')
          ? _ok(<String, dynamic>{'items': <Map<String, dynamic>>[_head(_b1, '2026-10-25T08:00:00.000Z')]})
          : _no(404, 'not_found'));
      final IdeabooksPull pull = await s.api().pull(_phone, const <String, String>{});
      expect(pull.books, isEmpty);
    });
  });

  group('N2 → a book', () {
    test("photos in the book's own order, the saver's note apart from the photograph's, the account as the address", () {
      final Ideabook book = ideabookFromApi(_book(_b1, '2026-10-25T08:00:00.000Z'))!;
      expect(book.items.map((IdeaItem i) => i.photo.title), <String>['مجلس', 'ثاني']);
      final IdeaItem first = book.items.first;
      expect(first.note, 'رخام أفتح');
      expect(first.photo.note, 'تشطيب كامل');
      expect(first.photo.contractorAddress, _c1);
      expect(first.photo.contractorPhone, '');
      expect(first.photo.portfolioId, _p1);
      expect(first.photo.trades, <String>['سباكة']);
      expect(first.savedAt, '2026-10-03T09:00:00.000Z');
      expect(book.createdAt, '', reason: 'N2 does not serve it; the store keeps its own copy\'s');
      expect(ideabookFromApi(<String, dynamic>{'id': 'lx3k9a1', 'photos': <dynamic>[]}), isNull);
    });
  });

  group('SAVE (N3)', () {
    test('each text cut to its column; the row names the maker, not the client', () async {
      final _Server s = _Server((http.Request r) => _ok(_book(_b1, '2026-10-26T09:00:00.000Z')));
      final Ideabook book = Ideabook(id: _b1, title: 'مطبخي', createdAt: '', updatedAt: '2026-10-26 10:00:00.000', items: <IdeaItem>[
        _saved(title: 'ع' * 200, portfolioId: _p1, contractorId: _c1, contractorImageUrl: 'http://10.0.2.2/a.webp'),
        _saved(imageUrl: 'https://files.example.invalid/ideas/9.webp', contractorId: _c1, note: 'أفتح', photoNote: 'ن' * 2100,
            contractorName: ''),
      ]);
      final String? stamped = await s.api().save(ownerPhone: _phone, book: book);
      expect(stamped, '2026-10-26T09:00:00.000Z');
      expect(s.asked, <String>['PUT /me/ideabooks/$_b1']);
      final Map<String, dynamic> body = jsonDecode(s.requests.single.body) as Map<String, dynamic>;
      final List<dynamic> items = body['items'] as List<dynamic>;
      final Map<String, dynamic> a = items[0] as Map<String, dynamic>;
      final Map<String, dynamic> b = items[1] as Map<String, dynamic>;
      expect((a['title'] as String).length, 120, reason: 'a portfolio title may be 200; N3 takes 120 for the whole book or nothing');
      expect(a['portfolioId'], _p1);
      expect(a['contractorId'], isNull, reason: 'N3 takes the maker from the portfolio row (W-4d)');
      expect(a['contractorImageUrl'], isNull, reason: 'N3 takes https:// or nothing; a null keeps the one it has');
      expect(b['contractorId'], _c1);
      expect(b['portfolioId'], isNull);
      expect(b['note'], 'أفتح');
      expect((b['photoNote'] as String).length, 2000);
      // Postgres counts code points: an emoji is one, and it is not cut in half.
      final Map<String, dynamic> emoji = ideabookDraftOf(_saved(title: '${'ع' * 119}😀😀'))!;
      expect((emoji['title'] as String).runes.length, 120);
      expect((emoji['title'] as String).endsWith('😀'), isTrue);
      for (final Map<String, dynamic> item in <Map<String, dynamic>>[a, b]) {
        expect(item.keys.toSet(), <String>{'imageUrl', 'title', 'note', 'photoNote', 'contractorId', 'contractorName',
          'contractorImageUrl', 'contractorLocation', 'contractorVerified', 'trades', 'portfolioId'});
      }
    });

    test("KEEP OR CLEAR: the saver's note, which a person here clears, goes as it is; a copied text this device never had goes as null", () {
      // To N3 a null keeps what a kept photograph has, and '' clears it (0336).
      final Map<String, dynamic> cleared = ideabookDraftOf(_saved(note: '', photoNote: 'تشطيب كامل'))!;
      expect(cleared['note'], '', reason: 'a note the saver emptied must be emptied on the server too');
      expect(cleared['photoNote'], 'تشطيب كامل');
      final Map<String, dynamic> unknown = ideabookDraftOf(_saved(note: 'أفتح', contractorName: ' ', photoNote: ''))!;
      expect(unknown['note'], 'أفتح');
      expect(unknown['contractorName'], isNull, reason: 'sent as "", it would wipe the name the server kept');
      expect(unknown['photoNote'], isNull);
      final Map<String, dynamic> noTrades = ideabookDraftOf(IdeaItem(photo: const IdeaPhoto(imageUrl: 'https://files.example.invalid/x.webp',
          title: '', note: '', contractorPhone: '', contractorName: '', contractorImageUrl: '', contractorLocation: '')))!;
      expect(noTrades['trades'], isNull, reason: '[] clears');
      expect(noTrades['contractorLocation'], isNull);
      expect(noTrades['title'], isNull);
    });

    test('ONE PICTURE TWICE in a book is sent once — N3 refuses the whole book for it', () async {
      final _Server s = _Server((_) => _ok(_book(_b1, '2026-10-26T09:00:00.000Z')));
      await s.api().save(ownerPhone: _phone, book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[
        _saved(note: 'الأحدث'), _saved(imageUrl: 'https://files.example.invalid/ideas/2.webp'), _saved(note: 'الأقدم'),
      ]));
      final List<dynamic> items = (jsonDecode(s.requests.single.body) as Map<String, dynamic>)['items'] as List<dynamic>;
      expect(items.map((dynamic i) => (i as Map<String, dynamic>)['imageUrl']),
          <String>['https://files.example.invalid/ideas/1.webp', 'https://files.example.invalid/ideas/2.webp']);
      expect((items.first as Map<String, dynamic>)['note'], 'الأحدث', reason: 'the first is the newer save');
    });

    test('NOTHING IS SENT for a book still under its Firestore-era id, or holding a picture N3 would refuse', () async {
      final _Server s = _Server((_) => _ok(_book(_b1, '2026-10-26T09:00:00.000Z')));
      expect(await s.api().save(ownerPhone: _phone, book: Ideabook(id: 'lx3k9a1', title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[_saved()])), isNull);
      expect(await s.api().save(ownerPhone: _phone,
          book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[_saved(), _saved(imageUrl: 'http://10.0.2.2/x.webp')])), isNull);
      expect(s.requests, isEmpty);
      // The control: the same book with the good picture alone is sent.
      await s.api().save(ownerPhone: _phone, book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[_saved()]));
      expect(s.asked, <String>['PUT /me/ideabooks/$_b1']);
    });

    test("WHAT N3'S SCHEMA REFUSES IS NEVER SENT — refused, the book would cost a request at every launch", () async {
      final _Server s = _Server((_) => _ok(_book(_b1, '2026-10-26T09:00:00.000Z')));
      // An address of exactly [length] characters.
      String at(int length) => 'https://files.example.invalid/${'a' * (length - 30)}';
      expect(at(800).length, 800);
      Ideabook book(List<IdeaItem> items, {String title = 'x'}) =>
          Ideabook(id: _b1, title: title, createdAt: '', updatedAt: '', items: items);
      Future<Map<String, dynamic>?> sent(Ideabook b) async {
        final int before = s.requests.length;
        await s.api().save(ownerPhone: _phone, book: b);
        return s.requests.length == before ? null : jsonDecode(s.requests.last.body) as Map<String, dynamic>;
      }

      // A picture over 800, or nothing after https://, is refused for the whole book: not sent.
      expect(await sent(book(<IdeaItem>[_saved(imageUrl: at(801))])), isNull);
      expect(await sent(book(<IdeaItem>[_saved(imageUrl: 'https://')])), isNull);
      expect(await sent(book(<IdeaItem>[_saved(imageUrl: at(800))])), isNotNull);
      // A contractor's picture over 800 goes as null (kept where the server has one), 800 as it is.
      final Map<String, dynamic> long = (await sent(book(<IdeaItem>[_saved(contractorImageUrl: at(801))])))!;
      expect(((long['items'] as List<dynamic>).single as Map<String, dynamic>)['contractorImageUrl'], isNull);
      final Map<String, dynamic> fits = (await sent(book(<IdeaItem>[_saved(contractorImageUrl: at(800))])))!;
      expect(((fits['items'] as List<dynamic>).single as Map<String, dynamic>)['contractorImageUrl'], at(800));
      // Sixty photographs at most, counted after a repeated picture is dropped.
      List<IdeaItem> photos(int n) =>
          List<IdeaItem>.generate(n, (int i) => _saved(imageUrl: 'https://files.example.invalid/ideas/$i.webp'));
      expect(await sent(book(photos(61))), isNull);
      expect(((await sent(book(photos(60))))!['items'] as List<dynamic>).length, 60);
      expect(((await sent(book(<IdeaItem>[...photos(60), _saved(imageUrl: 'https://files.example.invalid/ideas/0.webp')])))!['items']
          as List<dynamic>).length, 60);
      // The title: 1–60 code points.
      expect((await sent(book(<IdeaItem>[_saved()], title: 'ع' * 61)))!['title'], 'ع' * 60);
      expect((await sent(book(<IdeaItem>[_saved()], title: '${'ع' * 59}😀😀')))!['title'], '${'ع' * 59}😀');
      expect((await sent(book(<IdeaItem>[_saved()], title: ' ')))!['title'], 'أفكاري');
      expect((await sent(book(<IdeaItem>[_saved()], title: 'مطبخي')))!['title'], 'مطبخي');
    });

    test('A LINK THAT IS GONE (W-4e names it) is left out of the photographs that carry it, and the book sent again', () async {
      const String p2 = '01a0c1d2-0000-7000-8000-0000000000f2';
      const String c2 = '01a0c1d2-0000-7000-8000-00000000cc73';
      http.Response gone(String link, String id) => http.Response(
          jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'unknown_subject', link: id}}), 409,
          headers: _json);
      http.Response Function(http.Request) answering(List<http.Response> answers) {
        int n = 0;
        return (_) => answers[n++];
      }
      Ideabook book() => Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[
            _saved(portfolioId: _p1),
            _saved(imageUrl: 'https://files.example.invalid/ideas/2.webp', portfolioId: p2),
            _saved(imageUrl: 'https://files.example.invalid/ideas/3.webp', contractorId: _c1),
            _saved(imageUrl: 'https://files.example.invalid/ideas/4.webp', contractorId: c2),
          ]);
      List<Object?> links(http.Request r, String link) =>
          ((jsonDecode(r.body) as Map<String, dynamic>)['items'] as List<dynamic>).map((dynamic i) => (i as Map<String, dynamic>)[link]).toList();
      const String stamp = '2026-10-26T09:00:00.000Z';

      // One row gone: that photograph alone loses its link; the others keep theirs, the copy still goes.
      final _Server one = _Server(answering(<http.Response>[gone('portfolioId', _p1), _ok(_book(_b1, stamp))]));
      expect(await one.api().save(ownerPhone: _phone, book: book()), stamp);
      expect(one.asked, <String>['PUT /me/ideabooks/$_b1', 'PUT /me/ideabooks/$_b1']);
      expect(links(one.requests.last, 'portfolioId'), <Object?>[null, p2, null, null]);
      expect(links(one.requests.last, 'contractorId'), <Object?>[null, null, _c1, c2]);
      expect(((jsonDecode(one.requests.last.body) as Map<String, dynamic>)['items'] as List<dynamic>).first['contractorName'], 'مؤسسة الاختبار');

      // Two rows and an account gone, named one refusal at a time: one retry each, then saved.
      final _Server three = _Server(answering(<http.Response>[
        gone('portfolioId', p2), gone('contractorId', c2), gone('portfolioId', _p1), _ok(_book(_b1, stamp)),
      ]));
      expect(await three.api().save(ownerPhone: _phone, book: book()), stamp);
      expect(three.requests, hasLength(4));
      expect(links(three.requests.last, 'portfolioId'), <Object?>[null, null, null, null]);
      expect(links(three.requests.last, 'contractorId'), <Object?>[null, null, _c1, null]);

      // One work, several pictures: a row or an account gone that several photographs carry is left out of every one of
      // them, so each link gone costs one resend, not one per photograph. Answered from the body, as N3 answers: the
      // first photograph sent that carries a dead link is the one refused.
      const Set<String> dead = <String>{_p1, c2};
      final _Server shared = _Server((http.Request r) {
        for (final dynamic item in (jsonDecode(r.body) as Map<String, dynamic>)['items'] as List<dynamic>) {
          for (final String link in const <String>['portfolioId', 'contractorId']) {
            final Object? id = (item as Map<String, dynamic>)[link];
            if (dead.contains(id)) return gone(link, id! as String);
          }
        }
        return _ok(_book(_b1, stamp));
      });
      expect(
          await shared.api().save(ownerPhone: _phone, book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[
                _saved(portfolioId: _p1),
                _saved(imageUrl: 'https://files.example.invalid/ideas/2.webp', portfolioId: p2),
                _saved(imageUrl: 'https://files.example.invalid/ideas/3.webp', portfolioId: _p1),
                _saved(imageUrl: 'https://files.example.invalid/ideas/4.webp', contractorId: c2),
                _saved(imageUrl: 'https://files.example.invalid/ideas/5.webp', contractorId: c2),
              ])),
          stamp);
      expect(shared.requests, hasLength(3), reason: 'two links gone: the first send, then one resend for each');
      expect(links(shared.requests.last, 'portfolioId'), <Object?>[null, p2, null, null, null]);
      expect(links(shared.requests.last, 'contractorId'), <Object?>[null, null, null, null, null]);

      // A refusal naming nothing these photographs carry, or naming nothing at all, is not answered blind.
      for (final http.Response refusal in <http.Response>[
        gone('portfolioId', '01a0c1d2-0000-7000-8000-0000000000ff'),
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'unknown_subject'}}), 409,
            headers: _json),
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'duplicate_photo'}}), 409,
            headers: _json),
        // Only unknown_subject is answered by leaving a link out, whatever else a refusal carries.
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'duplicate_photo', 'portfolioId': _p1}}),
            409, headers: _json),
      ]) {
        final _Server s = _Server((_) => refusal);
        await expectLater(s.api().save(ownerPhone: _phone, book: book()),
            throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 409)));
        expect(s.requests, hasLength(1));
      }
    });

    test("ANOTHER ACCOUNT'S ID is said as IdeabookIdTaken; any other refusal is the store's to log", () async {
      await expectLater(_Server((_) => _no(404, 'not_found')).api().save(ownerPhone: _phone,
          book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[_saved()])),
          throwsA(isA<IdeabookIdTaken>()));
      await expectLater(_Server((_) => _no(422, 'shelf_full')).api().save(ownerPhone: _phone,
          book: Ideabook(id: _b1, title: 'x', createdAt: '', updatedAt: '', items: <IdeaItem>[_saved()])),
          throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 422)));
    });
  });

  group('DELETE (N4)', () {
    test('an API id is deleted, and a 404 is the same end; a Firestore-era id sends nothing', () async {
      final _Server s = _Server((_) => _no(404, 'not_found'));
      await s.api().delete(ownerPhone: _phone, bookId: _b1);
      await s.api().delete(ownerPhone: _phone, bookId: 'lx3k9a1');
      expect(s.asked, <String>['DELETE /me/ideabooks/$_b1']);
    });
  });

  test('A MINTED ID is the API\'s shape, version 4, and new each time', () {
    final Set<String> ids = <String>{for (int i = 0; i < 200; i++) mintApiId()};
    expect(ids.length, 200);
    for (final String id in ids) {
      expect(isApiId(id), isTrue, reason: id);
      expect(id[14], '4');
      expect('89ab'.contains(id[19]), isTrue, reason: id);
    }
  });
}
