// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أعمالي السابقة» on the API (owner, 3 Nov: the portfolio moves to the API). The contractor's own
// list is GET /me/portfolio, hidden rows included; a project is added by B4 from ONE uploaded
// picture, by its upload id and never an address, with the title and the description and nothing
// else of the account; B5 removes it by the row's id, and a row already gone is not an error. The
// page reads the list on every visit, removes after a confirmation, and «حسابي» counts the
// projects only once they have been read, for the account they were read for.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/portfolio_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';

const String _row1 = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _row2 = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _upload = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _me = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _other = '01a0c1d2-0000-7000-8000-0000000000e2';

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref',
    refreshValidUntil: DateTime.utc(2099));

PortfolioApi _api(List<http.Request> seen, http.Response Function(http.Request) answer) => PortfolioApi(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        seen.add(req);
        return answer(req);
      }),
    ));

http.Response _json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});

PortfolioEntry _entry(String id, String title, {bool hidden = false}) =>
    PortfolioEntry(id: id, title: title, note: 'وصف $title', imageUrl: '', isHidden: hidden);

/// A store that keeps the rows, records what reaches it, and can refuse a read or a write.
class _Store implements PortfolioStore {
  _Store(this.rows);
  final List<PortfolioEntry> rows;
  final List<String> said = <String>[];
  Object? refuseRead;
  Object? refuseWrite;

  @override
  Future<List<PortfolioEntry>> fetch() async {
    said.add('fetch');
    if (refuseRead != null) throw refuseRead!;
    return List<PortfolioEntry>.of(rows);
  }

  @override
  Future<void> add({required List<String> uploadIds, required String title, required String note}) async {
    said.add('add ${uploadIds.join(',')} $title');
    if (refuseWrite != null) throw refuseWrite!;
    rows.add(_entry(_row2, title));
  }

  @override
  Future<void> remove(String id) async {
    said.add('remove $id');
    if (refuseWrite != null) throw refuseWrite!;
    rows.removeWhere((PortfolioEntry p) => p.id == id);
  }
  final List<String> setCalls = <String>[];
  @override
  Future<void> setPhotos(String id, List<PickedPhoto> photos) async {
    setCalls.add('set $id ${photos.map((PickedPhoto p) => p.uploadId ?? 'keep:${p.url}').join(',')}');
    if (refuseWrite != null) throw refuseWrite!;
  }
}

UsersCubit _cubit(_Store store, {String account = _me}) {
  final UsersCubit cubit = UsersCubit()
    ..portfolioStore = store
    ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': account, 'name': 'مقاول', 'phone': '', 'wasCustomer': false});
  addTearDown(cubit.close);
  return cubit;
}

Future<void> _pumpPage(WidgetTester tester, UsersCubit cubit) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: ProfileProjectsPage(cubit: cubit)),
    ),
  ));
  await tester.pump();
  await tester.pump();
}

void main() {
  group('THE WIRE', () {
    test("GET /me/portfolio under the bearer: each row by its id, hidden ones kept and marked; a row with no id is not drawn", () async {
      final List<http.Request> seen = <http.Request>[];
      final List<PortfolioEntry> read = await _api(seen, (_) => _json(<String, dynamic>{
            'items': <Object>[
              <String, dynamic>{'id': _row1, 'title': 'فيلا', 'note': 'تشطيب', 'imageUrl': 'https://files.example.invalid/a.webp', 'isHidden': false, 'addedAt': '2026-11-03T10:00:00.000Z'},
              <String, dynamic>{'id': _row2, 'title': 'مسبح', 'note': '', 'imageUrl': '', 'isHidden': true, 'addedAt': '2026-11-03T10:00:00.000Z'},
              <String, dynamic>{'title': 'بلا معرف'},
            ],
          })).fetch();
      expect(<String>[seen.single.method, seen.single.url.path, '${seen.single.headers['authorization']}'],
          <String>['GET', '/api/v1/me/portfolio', 'Bearer acc']);
      expect(read.map((PortfolioEntry p) => '${p.id} ${p.title} ${p.isHidden}'),
          <String>['$_row1 فيلا false', '$_row2 مسبح true']);
      expect(read.first.imageUrl, 'https://files.example.invalid/a.webp');
    });

    test('B4 sends the upload ids, the title and the description — no address, no trade, no city: the server copies those from the account', () async {
      final List<http.Request> seen = <http.Request>[];
      await _api(seen, (_) => _json(<String, dynamic>{'added': 1})).add(uploadIds: <String>[_upload], title: 'فيلا', note: 'تشطيب كامل');
      expect(<String>[seen.single.method, seen.single.url.path], <String>['POST', '/api/v1/me/portfolio']);
      expect(jsonDecode(seen.single.body), <String, dynamic>{
        'uploadIds': <String>[_upload],
        'title': 'فيلا',
        'note': 'تشطيب كامل',
      });
    });

    test('B4 sends every picture of one project in ONE call, in the order picked (the owner, 6 Nov 2026)', () async {
      final List<http.Request> seen = <http.Request>[];
      const List<String> three = <String>['01a1b123-0000-7000-8000-00000000000c', '01a1b123-0000-7000-8000-00000000000a', '01a1b123-0000-7000-8000-00000000000b'];
      await _api(seen, (_) => _json(<String, dynamic>{'added': 3})).add(uploadIds: three, title: 'فيلا', note: 'تشطيب كامل');
      expect(seen, hasLength(1));
      expect((jsonDecode(seen.single.body) as Map<String, dynamic>)['uploadIds'], three);
    });

    test("one project's pictures are capped at B4's own ceiling, ten", () {
      expect(kMaxPortfolioPhotos, 10);
      expect(File('../backend/api/src/me-routes.ts').readAsStringSync(),
          contains("type: 'array', minItems: 1, maxItems: 10, uniqueItems: true,"));
    });

    test("B5 removes by the row's id; a row already gone (404) is what was asked for; any other refusal is thrown", () async {
      final List<http.Request> seen = <http.Request>[];
      await _api(seen, (_) => http.Response('', 204)).remove(_row1);
      expect(<String>[seen.single.method, seen.single.url.path], <String>['DELETE', '/api/v1/me/portfolio/$_row1']);

      await _api(<http.Request>[], (_) => _json(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}, 404)).remove(_row1);

      await expectLater(
          _api(<http.Request>[], (_) => _json(<String, dynamic>{'error': <String, dynamic>{'code': 'internal'}}, 500)).remove(_row1),
          throwsA(isA<ApiException>()));
    });

    test('the three routes are the ones the API declares', () {
      final String routes = File('../backend/api/src/me-routes.ts').readAsStringSync();
      for (final String route in <String>[
        "app.get('/api/v1/me/portfolio'",
        "app.post('/api/v1/me/portfolio'",
        "app.delete('/api/v1/me/portfolio/:id'",
      ]) {
        expect(routes, contains(route));
      }
    });

    test("B4's refusals read as their own sentences: the two hundredth project, and a picture already in the portfolio", () {
      expect(apiMessage(const ApiException(422, 'too_many_projects')), 'بلغت الحد الأقصى لعدد المشاريع في أعمالك السابقة');
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_used'})), 'هذه الصورة مضافة مسبقاً إلى أعمالك');
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_used'})), isNot(kApiGenericMessage));
    });
  });

  group('THE CUBIT', () {
    test('a project is added by the upload id, then the list is read again — B5 needs the new row\'s id', () async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا')]);
      final UsersCubit cubit = _cubit(store);
      await cubit.addProject(photos: const <PickedPhoto>[PickedPhoto(url: 'https://files.example.invalid/n.webp', uploadId: _upload)], title: 'مسبح', note: 'وصف');
      expect(store.said, <String>['add $_upload مسبح', 'fetch']);
      expect(cubit.myPortfolio!.map((PortfolioEntry p) => p.id), <String>[_row1, _row2]);
    });

    test('a picture with no upload id (an address alone) is never sent', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store);
      await expectLater(
          cubit.addProject(photos: const <PickedPhoto>[PickedPhoto.fromUrl('https://files.example.invalid/x.webp')], title: 'مسبح', note: 'وصف'),
          throwsStateError);
      expect(store.said, isEmpty);
    });

    test('several pictures go as one project, in the order picked, then the list is read again', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store);
      await cubit.addProject(photos: const <PickedPhoto>[
        PickedPhoto(url: 'u2', uploadId: 'up-2'),
        PickedPhoto(url: 'u1', uploadId: 'up-1'),
        PickedPhoto(url: 'u3', uploadId: 'up-3'),
      ], title: 'مسبح', note: 'وصف');
      expect(store.said, <String>['add up-2,up-1,up-3 مسبح', 'fetch']);
    });

    test('one picture without an upload id among several stops the whole project: nothing is sent', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store);
      await expectLater(
          cubit.addProject(photos: const <PickedPhoto>[
            PickedPhoto(url: 'u1', uploadId: 'up-1'),
            PickedPhoto.fromUrl('https://files.example.invalid/x.webp'),
          ], title: 'مسبح', note: 'وصف'),
          throwsStateError);
      expect(store.said, isEmpty);
    });

    test('no pictures at all is never sent', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store);
      await expectLater(cubit.addProject(photos: const <PickedPhoto>[], title: 'مسبح', note: 'وصف'), throwsStateError);
      expect(store.said, isEmpty);
    });

    test('a refused add is thrown for the sheet to say, and the list is not read', () async {
      final _Store store = _Store(<PortfolioEntry>[])..refuseWrite = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_used'});
      final UsersCubit cubit = _cubit(store);
      await expectLater(
          cubit.addProject(photos: const <PickedPhoto>[PickedPhoto(url: 'u', uploadId: _upload)], title: 'مسبح', note: 'وصف'), throwsA(isA<ApiException>()));
      expect(store.said, <String>['add $_upload مسبح']);
      expect(cubit.myPortfolio, isNull);
    });

    test('an add that landed is not reported failed because the read after it failed; the count is unknown until the next read', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store);
      await cubit.loadMyPortfolio();
      expect(cubit.myPortfolio, isEmpty);
      store.refuseRead = const ApiException(0, 'network');
      await cubit.addProject(photos: const <PickedPhoto>[PickedPhoto(url: 'u', uploadId: _upload)], title: 'مسبح', note: 'وصف');
      expect(cubit.myPortfolio, isNull, reason: 'a zero would be wrong now');
    });

    test('a project is removed by its id, then the list is read again', () async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا'), _entry(_row2, 'مسبح')]);
      final UsersCubit cubit = _cubit(store);
      await cubit.removeProject(_entry(_row1, 'فيلا'));
      expect(store.said, <String>['remove $_row1', 'fetch']);
      expect(cubit.myPortfolio!.map((PortfolioEntry p) => p.id), <String>[_row2]);
    });

    test("the count read for one account is no other account's", () async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا')]);
      final UsersCubit cubit = _cubit(store);
      expect(cubit.myPortfolio, isNull, reason: 'nothing read yet');
      await cubit.loadMyPortfolio();
      expect(cubit.myPortfolio, hasLength(1));
      cubit.currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': _other, 'name': 'آخر', 'phone': '', 'wasCustomer': false});
      expect(cubit.myPortfolio, isNull);
    });
  });

  group('«أعمالي السابقة»', () {
    testWidgets('draws the projects the API read, a hidden one marked as such', (WidgetTester tester) async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا'), _entry(_row2, 'مسبح', hidden: true)]);
      await _pumpPage(tester, _cubit(store));
      expect(store.said, <String>['fetch']);
      expect(<int>[
        find.text('فيلا').evaluate().length,
        find.text('مسبح').evaluate().length,
        find.text('مخفي عن الزوار').evaluate().length,
      ], <int>[1, 1, 1]);
    });

    testWidgets('a removal asks first: «إلغاء» sends nothing; «حذف» removes it, and the page draws the list read after', (WidgetTester tester) async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا'), _entry(_row2, 'مسبح')]);
      await _pumpPage(tester, _cubit(store));

      await tester.tap(find.byTooltip('حذف المشروع').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      expect(store.said, <String>['fetch']);

      await tester.tap(find.byTooltip('حذف المشروع').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('حذف'));
      await tester.pump();
      await tester.pump();
      expect(store.said, <String>['fetch', 'remove $_row1', 'fetch']);
      expect(<int>[find.text('فيلا').evaluate().length, find.text('مسبح').evaluate().length], <int>[0, 1]);
      expect(find.text('تم حذف المشروع'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('a removal refused keeps the project and says why', (WidgetTester tester) async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا')]);
      await _pumpPage(tester, _cubit(store));
      store.refuseWrite = const ApiException(0, 'network');
      await tester.tap(find.byTooltip('حذف المشروع'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('حذف'));
      await tester.pump();
      await tester.pump();
      expect(find.text('فيلا'), findsOneWidget);
      expect(find.text(kApiMessages['network']!), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('a list that could not be read says so, and «إعادة المحاولة» reads it again', (WidgetTester tester) async {
      final _Store store = _Store(<PortfolioEntry>[_entry(_row1, 'فيلا')])..refuseRead = const ApiException(0, 'network');
      await _pumpPage(tester, _cubit(store));
      expect(find.text(kApiMessages['network']!), findsOneWidget);
      expect(find.text('لم تضف أي مشروع بعد'), findsNothing, reason: 'a failed read is not an empty portfolio');

      store.refuseRead = null;
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pump();
      await tester.pump();
      expect(store.said, <String>['fetch', 'fetch']);
      expect(find.text('فيلا'), findsOneWidget);
    });

    testWidgets('an empty portfolio says so', (WidgetTester tester) async {
      await _pumpPage(tester, _cubit(_Store(<PortfolioEntry>[])));
      expect(find.text('لم تضف أي مشروع بعد'), findsOneWidget);
    });
  });
}
