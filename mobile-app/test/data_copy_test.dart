// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «نسخة من بياناتي» (legal issue 28-a, the owner, 12 Dec 2026: «28 -a»): the data law gives a person the right to a copy
// of their own data. The server builds it and records the request (0577); the app asks once, writes one readable file,
// and hands it to the share sheet. Held here: the request it sends, the file it hands over (its name, its JSON, Arabic as
// Arabic), the refusal inside ten minutes said in its own words, and the row on «حسابي», for an account and never a guest.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/session/data_copy.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _myPhone = 'p-me';

/// The copy as the server answers it: a slice, enough to see it carried whole and written as Arabic.
const Map<String, dynamic> _copy = <String, dynamic>{
  'account': <String, dynamic>{'name': 'حساب الاختبار', 'phone': _myPhone},
  'notifications': <Map<String, dynamic>>[<String, dynamic>{'title': 'تمت الموافقة على إعلانك'}],
};

/// A client whose `POST /me/data-copy` answers [status] with [body]; every other request is «not found». [heard] keeps
/// each request's method, path and whether it carried the bearer.
ApiClient _client(List<String> heard, {int status = 200, Map<String, dynamic>? body}) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2030))),
      client: MockClient((http.Request r) async {
        heard.add('${r.method} ${r.url.path} ${r.headers['authorization'] == 'Bearer acc' ? 'signed' : 'unsigned'}');
        final bool mine = r.url.path == '/api/v1/me/data-copy';
        return http.Response(
            jsonEncode(mine ? (body ?? <String, dynamic>{'copy': _copy}) : <String, dynamic>{'error': 'not_found'}),
            mine ? status : 404,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );

/// What the share sheet would have been handed.
class _Handed {
  final List<(Uint8List, String)> files = <(Uint8List, String)>[];
  Future<void> share(Uint8List bytes, String name) async => files.add((bytes, name));
}

const Map<String, dynamic> _tooSoon = <String, dynamic>{
  'error': <String, dynamic>{'code': 'too_soon', 'retryAfterSeconds': 420},
};

void main() {
  group('the door', () {
    test('it asks once, signed, by POST, and hands over ONE file: the copy whole, indented, Arabic as Arabic, named by the day',
        () async {
      final List<String> heard = <String>[];
      final _Handed handed = _Handed();
      await DataCopy(MeApi(_client(heard)), share: handed.share).take(now: DateTime(2026, 3, 7, 23, 59));
      expect(heard, <String>['POST /api/v1/me/data-copy signed']);
      expect(handed.files, hasLength(1));
      final (Uint8List bytes, String name) = handed.files.single;
      expect(name, 'mokawlon-data-2026-03-07.json');
      final String text = utf8.decode(bytes);
      expect(jsonDecode(text), _copy, reason: 'the copy, whole, as the server built it');
      expect(text, contains('حساب الاختبار'), reason: 'Arabic written as Arabic, not escaped');
      expect(text, isNot(contains(r'\u0')), reason: 'no escaped letters');
      expect(text, contains('\n  "account"'), reason: 'indented, so a person can read it');
    });

    test('inside ten minutes of the last copy: the refusal comes back as it came, hands over nothing, and says its sentence',
        () async {
      final _Handed handed = _Handed();
      Object? thrown;
      try {
        await DataCopy(MeApi(_client(<String>[], status: 429, body: _tooSoon)), share: handed.share).take();
      } catch (e) {
        thrown = e;
      }
      expect(thrown, isA<ApiException>());
      final ApiException e = thrown! as ApiException;
      expect(e.code, 'too_soon');
      expect(e.retryAfterSeconds, 420);
      expect(apiMessage(e), kApiMessages['too_soon']);
      expect(handed.files, isEmpty);
    });

    test('a day and a month under ten are written with their zero', () {
      expect(dataCopyFileName(DateTime(2027, 1, 2)), 'mokawlon-data-2027-01-02.json');
      expect(dataCopyFileName(DateTime(2026, 12, 12)), 'mokawlon-data-2026-12-12.json');
    });
  });

  group('the row on «حسابي»', () {
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      isGuestUser = false;
      userPhone = _myPhone;
      SavedRequests.instance.clearInMemory();
      Ideabooks.instance.clearInMemory();
    });
    tearDown(() {
      isGuestUser = false;
      userPhone = null;
      SavedRequests.instance.clearInMemory();
      Ideabooks.instance.clearInMemory();
    });

    /// «حسابي», every row built (the phone's width, many screens tall), with [door] behind «نسخة من بياناتي».
    Future<void> open(WidgetTester tester, DataCopy door, {bool guest = false}) async {
      isGuestUser = guest;
      tester.view
        ..physicalSize = const Size(1080, 24000)
        ..devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      ScreenUtil.configure(
        data: const MediaQueryData(size: Size(1080 / 2.625, 2400 / 2.625), devicePixelRatio: 2.625),
        designSize: const Size(400, 800),
        minTextAdapt: false,
        splitScreenMode: false,
        fontSizeResolver: FontSizeResolvers.width,
      );
      final UsersCubit users = UsersCubit()
        ..meApi = MeApi(_client(<String>[]))
        ..phone = _myPhone
        ..currentUserModel = guest
            ? null
            : userModelFromMe(<String, dynamic>{
                'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': _myPhone, 'name': 'حساب الاختبار', 'role': 'customer',
                'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
                'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false,
                'createdAt': '2026-01-01T00:00:00.000Z',
              });
      addTearDown(users.close);
      final NotificationsCubit notifications = NotificationsCubit()..phone = _myPhone;
      addTearDown(notifications.close);
      final ListingsCubit listings = ListingsCubit();
      addTearDown(listings.close);
      await tester.pumpWidget(MaterialApp(
        home: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<NotificationsCubit>.value(value: notifications),
            BlocProvider<ListingsCubit>.value(value: listings),
          ],
          child: Directionality(
              textDirection: TextDirection.rtl, child: Scaffold(body: ProfilePage(phone: _myPhone, dataCopy: door))),
        ),
      ));
      for (int i = 0; i < 30; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      // An account's deletion and its copy are on «الإعدادات», a page of their own; a guest's rows are on «حسابي» itself.
      if (!guest) {
        await tester.tap(find.text(kSettingsTitle));
        for (int i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }
    }

    testWidgets('an account sees it on «الإعدادات», with its hint, right above «حذف الحساب»; a tap hands over the file once',
        (WidgetTester tester) async {
      final _Handed handed = _Handed();
      await open(tester, DataCopy(MeApi(_client(<String>[])), share: handed.share));
      expect(find.text(kDataCopyTitle), findsOneWidget);
      expect(find.text('ملف بكل بياناتك لدى المنصة تحفظه أو ترسله'), findsOneWidget);
      expect(tester.getRect(find.text(kDataCopyTitle)).top, lessThan(tester.getRect(find.text('حذف الحساب')).top));
      await tester.tap(find.text(kDataCopyTitle));
      for (int i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(handed.files, hasLength(1));
      expect(handed.files.single.$2, startsWith('mokawlon-data-'));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('asked again too soon: the sentence, and nothing handed over', (WidgetTester tester) async {
      final _Handed handed = _Handed();
      await open(tester, DataCopy(MeApi(_client(<String>[], status: 429, body: _tooSoon)), share: handed.share));
      await tester.tap(find.text(kDataCopyTitle));
      for (int i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text(kApiMessages['too_soon']!), findsOneWidget);
      expect(handed.files, isEmpty);
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a guest has no account and no copy: no row', (WidgetTester tester) async {
      await open(tester, DataCopy(MeApi(_client(<String>[])), share: _Handed().share), guest: true);
      expect(find.text('مصادر بيانات الأحياء'), findsOneWidget, reason: 'CONTROL: the guest\'s rows are built to the legal ones');
      expect(find.text(kDataCopyTitle), findsNothing);
    });
  });
}
