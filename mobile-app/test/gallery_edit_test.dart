// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GALLERY-EDIT, the app's half (server and site half 236497d1 by main2): «تعديل الصور» on a project
// of «أعمالي السابقة» drops a picture, adds more up to ten, reorders them and picks the cover, in the
// site's words; nothing is sent until «حفظ الصور», and then the whole ordered list in one B6 call,
// each picture as its upload or — the migration's, which has none — kept by its address.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/portfolio_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';
import 'package:real_state/ui/widgets/profile/project_photos_editor.dart';

const String _me = '01a0c1d2-0000-7000-8000-00000000cc72';
const String _row = '01a0c1d2-0000-7000-8000-00000000d001';
String _u(String k) => '01a0c1d2-0000-7000-8000-0000000${k.padLeft(5, '0')}';
String _url(String k) => 'https://files.example.invalid/p/$k.webp';
PickedPhoto _p(String k, {bool legacy = false}) => PickedPhoto(url: _url(k), uploadId: legacy ? null : _u(k));

class _Store implements PortfolioStore {
  _Store(this.rows);
  List<PortfolioEntry> rows;
  final List<String> said = <String>[];
  Object? refuse;

  @override
  Future<List<PortfolioEntry>> fetch() async {
    said.add('fetch');
    return rows;
  }

  @override
  Future<void> add({required List<String> uploadIds, required String title, required String note}) async {}
  @override
  Future<void> remove(String id) async {}

  @override
  Future<void> setPhotos(String id, List<PickedPhoto> photos) async {
    said.add('set $id ${photos.map((PickedPhoto p) => p.uploadId ?? 'keep:${p.url}').join(',')}');
    if (refuse != null) throw refuse!;
    rows = <PortfolioEntry>[
      PortfolioEntry(id: id, title: 'فيلا', note: '', imageUrl: photos.first.url, photos: <String>[for (final PickedPhoto p in photos) p.url], gallery: photos),
    ];
  }
}

class _Uploads implements PhotoUploads {
  int n = 0;
  final Set<int> failOn = <int>{};
  final Set<int> noIdOn = <int>{};
  @override
  Future<PickedPhoto> uploadPublicImage(File file) async {
    n++;
    if (failOn.contains(n)) throw Exception('offline');
    if (noIdOn.contains(n)) return PickedPhoto(url: _url('n$n'));
    return _p('n$n');
  }

  @override
  Future<PickedPhoto> uploadEvidence(File file) => throw UnimplementedError();
}

PortfolioEntry _project(List<PickedPhoto> gallery) => PortfolioEntry(
    id: _row, title: 'فيلا', note: '', imageUrl: gallery.first.url, photos: <String>[for (final PickedPhoto p in gallery) p.url], gallery: gallery);

UsersCubit _cubit(_Store store, [_Uploads? uploads]) {
  final UsersCubit cubit = UsersCubit()
    ..portfolioStore = store
    ..photoUploads = uploads ?? _Uploads()
    ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': _me, 'name': 'مقاول', 'phone': '', 'wasCustomer': false});
  addTearDown(cubit.close);
  return cubit;
}

Widget _app(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: child)),
    );

/// A Pixel 6, as the phones the app is walked on.
void _phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The urls of the editor's tiles, in the order drawn.
List<String> _order(WidgetTester tester) => <String>[
      for (int i = 0; i < 10; i++)
        if (find.byKey(ValueKey<String>('edit-photo-$i')).evaluate().isNotEmpty)
          (tester.widget(find.descendant(of: find.byKey(ValueKey<String>('edit-photo-$i')), matching: find.byWidgetPredicate((Widget w) => w.runtimeType.toString() == 'RemoteImage'))) as dynamic).url as String,
    ];

Future<void> _tap(WidgetTester tester, String key) async {
  await tester.ensureVisible(find.byKey(ValueKey<String>(key)));
  await tester.tap(find.byKey(ValueKey<String>(key)));
  await _settle(tester);
}

void main() {
  group('THE WIRE', () {
    test('the owner\'s list reads each picture with the upload behind it; the migration\'s has none; an entry with no address is left out', () {
      final PortfolioEntry e = PortfolioEntry.fromJson(<String, dynamic>{
        'id': _row, 'title': 'فيلا',
        'gallery': <Object>[
          <String, dynamic>{'uploadId': _u('a'), 'url': _url('a')},
          <String, dynamic>{'uploadId': null, 'url': _url('old')},
          <String, dynamic>{'uploadId': _u('x'), 'url': ''},
          'junk',
        ],
      })!;
      expect(<Object?>[for (final PickedPhoto p in e.gallery) '${p.uploadId}|${p.url}'], <String>['${_u('a')}|${_url('a')}', 'null|${_url('old')}']);
    });

    test('B6 is one PUT under the bearer, the pictures in order: each as its upload, the migration\'s kept by its address', () async {
      final List<http.Request> seen = <http.Request>[];
      final PortfolioApi api = PortfolioApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(accountId: _me, accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          seen.add(req);
          return http.Response(jsonEncode(<String, dynamic>{'photos': 2}), 200, headers: <String, String>{'content-type': 'application/json'});
        }),
      ));
      await api.setPhotos(_row, <PickedPhoto>[_p('b'), _p('old', legacy: true)]);
      expect(<Object?>[seen.single.method, seen.single.url.path, seen.single.headers['authorization']], <Object?>['PUT', '/api/v1/me/portfolio/$_row/photos', 'Bearer acc']);
      expect(jsonDecode(seen.single.body), <String, dynamic>{
        'photos': <Object>[<String, dynamic>{'uploadId': _u('b')}, <String, dynamic>{'keep': _url('old')}],
      });
    });

    test('the cover and the moves: the one tapped first, the rest in their order; a move past either end changes nothing', () {
      expect(asCover(<String>['a', 'b', 'c'], 2), <String>['c', 'a', 'b']);
      expect(moved(<String>['a', 'b', 'c'], 0, 1), <String>['b', 'a', 'c']);
      expect(moved(<String>['a', 'b', 'c'], 2, -1), <String>['a', 'c', 'b']);
      expect(moved(<String>['a', 'b', 'c'], 0, -1), <String>['a', 'b', 'c']);
      expect(moved(<String>['a', 'b', 'c'], 2, 1), <String>['a', 'b', 'c']);
    });

    test('no picture at all is never sent: a project keeps one, and «حذف» removes the whole of it', () async {
      final _Store store = _Store(<PortfolioEntry>[]);
      await expectLater(_cubit(store).setProjectPhotos(_project(<PickedPhoto>[_p('a')]), const <PickedPhoto>[]), throwsStateError);
      expect(store.said, isEmpty);
    });

    test('the site\'s words, word for word', () {
      expect(kEditPhotosCopy, <String, String>{
        'open': 'تعديل الصور', 'cover': 'الغلاف', 'makeCover': 'اجعلها الغلاف', 'earlier': 'تقديم', 'later': 'تأخير', 'remove': 'إزالة',
        'add': 'إضافة صور', 'uploading': 'جارٍ الرفع…', 'save': 'حفظ الصور', 'saving': 'جارٍ الحفظ…', 'cancel': 'إلغاء', 'saved': 'تم حفظ صور المشروع',
        'lastOne': 'يبقى للمشروع صورة واحدة على الأقل، ولحذفه كله استخدم «حذف»',
        'tooMany': 'يمكنك إرفاق 10 صور كحد أقصى للمشروع الواحد',
        'uploadFailure': 'تعذر رفع الصورة، برجاء المحاولة مرة أخرى',
      });
    });
  });

  group('«تعديل الصور»', () {
    testWidgets('from the card: the cover marked, then a cover picked, a move, a removal — and only «حفظ الصور» sends, the whole list once, then the list is read again', (WidgetTester tester) async {
      _phone(tester);
      final _Store store = _Store(<PortfolioEntry>[_project(<PickedPhoto>[_p('a'), _p('b'), _p('old', legacy: true)])]);
      await tester.pumpWidget(_app(ProfileProjectsPage(cubit: _cubit(store))));
      await _settle(tester);
      await _tap(tester, 'edit-photos-$_row');
      expect(find.text('تعديل الصور'), findsOneWidget);
      expect(_order(tester), <String>[_url('a'), _url('b'), _url('old')]);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('edit-photo-0')), matching: find.text('الغلاف')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('make-cover-1')), findsNothing, reason: 'the cover is the cover already');

      await _tap(tester, 'make-cover-3');
      expect(_order(tester), <String>[_url('old'), _url('a'), _url('b')]);
      await _tap(tester, 'later-2');
      expect(_order(tester), <String>[_url('old'), _url('b'), _url('a')]);
      await _tap(tester, 'remove-2');
      expect(_order(tester), <String>[_url('old'), _url('a')]);
      expect(store.said, <String>['fetch'], reason: 'nothing is sent before «حفظ الصور»');

      await _tap(tester, 'edit-photos-save');
      expect(store.said, <String>['fetch', 'set $_row keep:${_url('old')},${_u('a')}', 'fetch']);
      expect(find.text('تعديل الصور'), findsNothing, reason: 'the editor closes on a save');
      expect(find.text('تم حفظ صور المشروع'), findsOneWidget);
      expect(find.text('صورتان'), findsOneWidget, reason: 'the card draws the list read after');
      await tester.pump(const Duration(seconds: 6)); // the toast's own timer
    });

    testWidgets('the last picture stays, said in the site\'s words; «إلغاء» sends nothing', (WidgetTester tester) async {
      _phone(tester);
      final _Store store = _Store(<PortfolioEntry>[_project(<PickedPhoto>[_p('a')])]);
      await tester.pumpWidget(_app(ProfileProjectsPage(cubit: _cubit(store))));
      await _settle(tester);
      await _tap(tester, 'edit-photos-$_row');
      await _tap(tester, 'remove-1');
      expect(_order(tester), <String>[_url('a')]);
      expect(find.text(kEditPhotosCopy['lastOne']!), findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(store.said, <String>['fetch']);
    });

    testWidgets('a refusal keeps the editor open and says it in the conflict\'s words', (WidgetTester tester) async {
      _phone(tester);
      final _Store store = _Store(<PortfolioEntry>[_project(<PickedPhoto>[_p('a'), _p('b')])])
        ..refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'photo_gone', 'field': 'photos'});
      await tester.pumpWidget(_app(ProfileProjectsPage(cubit: _cubit(store))));
      await _settle(tester);
      await _tap(tester, 'edit-photos-$_row');
      await _tap(tester, 'edit-photos-save');
      expect(find.text('تعديل الصور'), findsOneWidget);
      expect(find.text(apiMessage(store.refuse! as ApiException)), findsOneWidget);
      expect(apiMessage(store.refuse! as ApiException), 'إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ');
      await tester.pump(const Duration(seconds: 6)); // the toast's own timer
    });

    testWidgets('an upload that answers no upload id is not added: B6 could only send it as an address this project never held', (WidgetTester tester) async {
      _phone(tester);
      final _Uploads uploads = _Uploads()..noIdOn.add(1);
      await tester.pumpWidget(_app(Scaffold(body: ProjectPhotosEditor(
        cubit: _cubit(_Store(<PortfolioEntry>[]), uploads),
        project: _project(<PickedPhoto>[_p('a')]),
        pickFiles: () async => <XFile>[XFile('/nowhere/0.jpg'), XFile('/nowhere/1.jpg')],
      ))));
      await _settle(tester);
      await _tap(tester, 'edit-photos-add');
      expect(_order(tester), <String>[_url('a'), _url('n2')]);
      expect(find.text(kEditPhotosCopy['uploadFailure']!), findsOneWidget);
    });

    testWidgets('adding: up to ten, the rest refused in the site\'s words; a failed upload is said and adds nothing', (WidgetTester tester) async {
      _phone(tester);
      final _Uploads uploads = _Uploads()..failOn.add(2);
      final _Store store = _Store(<PortfolioEntry>[]);
      final UsersCubit cubit = _cubit(store, uploads);
      final PortfolioEntry project = _project(<PickedPhoto>[for (int i = 0; i < 7; i++) _p('$i')]);
      await tester.pumpWidget(_app(Scaffold(body: ProjectPhotosEditor(
        cubit: cubit,
        project: project,
        pickFiles: () async => <XFile>[for (int i = 0; i < 5; i++) XFile('/nowhere/$i.jpg')],
      ))));
      await _settle(tester);
      await _tap(tester, 'edit-photos-add');
      expect(uploads.n, 3, reason: 'three slots were left');
      expect(_order(tester).length, 9, reason: 'the second upload failed');
      expect(find.text(kEditPhotosCopy['uploadFailure']!), findsOneWidget);
      await _tap(tester, 'edit-photos-add');
      expect(uploads.n, 4);
      expect(_order(tester).length, 10);
      expect(find.text(kEditPhotosCopy['tooMany']!), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('edit-photos-add')), findsNothing, reason: 'ten is the most');
      expect(store.said, isEmpty);
    });
  });
}
