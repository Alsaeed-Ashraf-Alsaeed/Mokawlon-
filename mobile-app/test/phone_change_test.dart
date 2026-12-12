// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تغيير رقم الجوال» (legal issue 28-a, batch B; the owner, 12 Dec 2026: «28 -a»): the data law gives a person the right to
// have their data corrected, and the number is how they sign in, so it changes only with a code to each number (the server's
// 0578). Held here: the two requests the app sends and what it reads back; each refusal said in its own words; the page's two
// steps (the new number, then both codes, the button waiting for both); and the row on «الإعدادات», for an account and never
// a guest, whose change leaves this device signed in with the NEW number.
import 'dart:convert';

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
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/session/data_copy.dart';
import 'package:real_state/logic/session/phone_change.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/phone_change_page.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _old = '+966552185791';
const String _new = '+966552185792';
const String _typed = '0552185792';

Map<String, dynamic> _me(String phone) => <String, dynamic>{
      'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': phone, 'name': 'حساب الاختبار', 'role': 'customer',
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false,
      'createdAt': '2026-01-01T00:00:00.000Z',
    };

/// A client for the two doors: [ask] and [confirm] are each a status and a body. [heard] keeps each request's method, path,
/// body and whether it carried the bearer. `GET /me` answers the account with the new number, as it is after a change.
ApiClient _client(
  List<String> heard, {
  (int, Map<String, dynamic>) ask = const (200, <String, dynamic>{'expiresInSeconds': 300, 'newPhone': _new}),
  (int, Map<String, dynamic>)? confirm,
}) =>
    ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2030))),
      client: MockClient((http.Request r) async {
        heard.add('${r.method} ${r.url.path} ${r.body} ${r.headers['authorization'] == 'Bearer acc' ? 'signed' : 'unsigned'}');
        final (int, Map<String, dynamic>) out = switch (r.url.path) {
          '/api/v1/me/phone-change' => ask,
          '/api/v1/me/phone-change/confirm' => confirm ?? (200, _me(_new)),
          '/api/v1/me' => (200, _me(_new)),
          _ => (404, <String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}),
        };
        return http.Response(jsonEncode(out.$2), out.$1, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );

ApiException _refusal(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    ApiException(status, code, extra: extra);

Future<void> _settle(WidgetTester tester, [int frames = 10]) async {
  for (int i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void _phoneFace(WidgetTester tester, {double tall = 2400}) {
  tester.view
    ..physicalSize = Size(1080, tall)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  ScreenUtil.configure(
    data: const MediaQueryData(size: Size(1080 / 2.625, 2400 / 2.625), devicePixelRatio: 2.625),
    designSize: const Size(400, 800),
    minTextAdapt: false,
    splitScreenMode: false,
    fontSizeResolver: FontSizeResolvers.width,
  );
}

void main() {
  group('the door', () {
    test('the two codes: one signed POST with the number as typed; the answer is the number as the server stores it', () async {
      final List<String> heard = <String>[];
      final String stored = await PhoneChange(MeApi(_client(heard))).request(' $_typed ');
      expect(heard, <String>['POST /api/v1/me/phone-change {"newPhone":"$_typed"} signed']);
      expect(stored, _new);
    });

    test('the change: one signed POST with both codes, each by its side; the answer is the account as it now is', () async {
      final List<String> heard = <String>[];
      final UserModel user = await PhoneChange(MeApi(_client(heard))).confirm('111111', '222222');
      expect(heard, <String>['POST /api/v1/me/phone-change/confirm {"oldCode":"111111","newCode":"222222"} signed']);
      expect(user.phone, _new);
    });

    test('each refusal in its own words', () {
      expect(apiMessage(_refusal(409, 'conflict', <String, dynamic>{'reason': 'same_number'})), 'هذا هو رقمك الحالي، اكتب رقمًا آخر');
      expect(apiMessage(_refusal(409, 'conflict', <String, dynamic>{'reason': 'phone_taken'})),
          'هذا الرقم مسجّل في حساب آخر على المنصة، فلا يمكن نقل حسابك إليه');
      expect(apiMessage(_refusal(409, 'conflict', <String, dynamic>{'reason': 'number_changed'})), 'تغيّر رقم حسابك قبل قليل، أعد المحاولة');
      expect(apiMessage(_refusal(400, 'invalid', <String, dynamic>{'field': 'newPhone'})), 'رقم الجوال الجديد غير صحيح، اكتبه مثل 05XXXXXXXX');
      expect(apiMessage(_refusal(400, 'wrong_code', <String, dynamic>{'attemptsRemaining': 3})), 'الكود الذي أدخلته خاطئ، تبقّت لك 3 محاولات');
    });
  });

  group('the page', () {
    /// The page above a home that keeps what it popped.
    Future<List<Object?>> open(WidgetTester tester, PhoneChange change) async {
      _phoneFace(tester);
      final List<Object?> popped = <Object?>[];
      await tester.pumpWidget(MaterialApp(
        home: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () async => popped.add(await Navigator.of(context).push<UserModel>(MaterialPageRoute<UserModel>(
                    builder: (_) => PhoneChangePage(change: change, currentPhone: _old)))),
                child: const Text('افتح'),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('افتح'));
      await _settle(tester);
      return popped;
    }

    testWidgets('the new number first, with what the change does; then both codes, and the button waits for both', (WidgetTester tester) async {
      final List<String> heard = <String>[];
      final List<Object?> popped = await open(tester, PhoneChange(MeApi(_client(heard))));
      expect(find.text(kPhoneChangeWhat), findsOneWidget);
      expect(find.text('رقمك الحالي: \u2066$_old\u2069'), findsOneWidget);
      await tester.enterText(find.byType(TextField), _typed);
      await tester.pump();
      await tester.tap(find.text('إرسال رمزي التأكيد'));
      await _settle(tester);
      expect(heard.single, startsWith('POST /api/v1/me/phone-change '));
      expect(find.textContaining('ورمزًا آخر إلى الرقم الجديد \u2066$_new\u2069'), findsOneWidget, reason: 'where the second code went');
      final Finder fields = find.byType(TextField);
      expect(fields, findsNWidgets(2));
      VoidCallback? change() => tester.widget<AuthPrimaryButton>(find.widgetWithText(AuthPrimaryButton, 'تغيير الرقم')).onPressed;
      expect(change(), isNull, reason: 'no code typed: the button is off');
      await tester.enterText(fields.at(0), '111111');
      await tester.pump();
      expect(change(), isNull, reason: 'one code typed: the button is still off');
      await tester.tap(find.text('تغيير الرقم'));
      await _settle(tester, 3);
      expect(heard, hasLength(1), reason: 'one code typed: the button sends nothing');
      await tester.enterText(fields.at(1), '222222');
      await tester.pump();
      expect(change(), isNotNull, reason: 'both codes typed: the button is on');
      await tester.tap(find.text('تغيير الرقم'));
      await _settle(tester);
      expect(heard.last, 'POST /api/v1/me/phone-change/confirm {"oldCode":"111111","newCode":"222222"} signed');
      expect(popped, hasLength(1));
      expect((popped.single! as UserModel).phone, _new);
    });

    testWidgets('a refusal stays on the page in its own words: the same number, then a wrong pair', (WidgetTester tester) async {
      final List<String> heard = <String>[];
      await open(tester, PhoneChange(MeApi(_client(heard,
          ask: (409, <String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'same_number'}})))));
      await tester.enterText(find.byType(TextField), '0552185791');
      await tester.pump();
      await tester.tap(find.text('إرسال رمزي التأكيد'));
      await _settle(tester);
      expect(find.text('هذا هو رقمك الحالي، اكتب رقمًا آخر'), findsOneWidget);
      expect(find.text('رقم الجوال الجديد'), findsOneWidget, reason: 'still on the first step');

      final List<String> heard2 = <String>[];
      await tester.pumpWidget(const SizedBox());
      await open(tester, PhoneChange(MeApi(_client(heard2,
          confirm: (400, <String, dynamic>{'error': <String, dynamic>{'code': 'wrong_code', 'attemptsRemaining': 4}})))));
      await tester.enterText(find.byType(TextField), _typed);
      await tester.pump();
      await tester.tap(find.text('إرسال رمزي التأكيد'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField).at(0), '111111');
      await tester.enterText(find.byType(TextField).at(1), '999999');
      await tester.pump();
      await tester.tap(find.text('تغيير الرقم'));
      await _settle(tester);
      expect(find.text('الكود الذي أدخلته خاطئ، تبقّت لك 4 محاولات'), findsOneWidget);
      expect(find.text('تغيير الرقم'), findsOneWidget, reason: 'still on the codes');
    });
  });

  group('the row on «الإعدادات»', () {
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{'phone': _old});
      isGuestUser = false;
      userPhone = _old;
      SavedRequests.instance.clearInMemory();
      Ideabooks.instance.clearInMemory();
    });
    tearDown(() {
      isGuestUser = false;
      userPhone = null;
      SavedRequests.instance.clearInMemory();
      Ideabooks.instance.clearInMemory();
    });

    Future<void> open(WidgetTester tester, PhoneChange door,
        {bool guest = false, void Function(NavigatorState navigator, String phone)? startShell}) async {
      isGuestUser = guest;
      _phoneFace(tester, tall: 24000);
      final UsersCubit users = UsersCubit()
        ..meApi = MeApi(_client(<String>[]))
        ..phone = _old
        ..currentUserModel = guest ? null : userModelFromMe(_me(_old));
      addTearDown(users.close);
      final NotificationsCubit notifications = NotificationsCubit()..phone = _old;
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
              textDirection: TextDirection.rtl,
              child: Scaffold(
                  body: ProfilePage(
                      phone: _old,
                      phoneChange: door,
                      dataCopy: DataCopy(MeApi(_client(<String>[]))),
                      startShell: startShell))),
        ),
      ));
      await _settle(tester, 30);
      if (!guest) {
        await tester.tap(find.text(kSettingsTitle));
        await _settle(tester);
      }
    }

    testWidgets('an account sees it above «نسخة من بياناتي»; a change keeps this device signed in with the NEW number', (WidgetTester tester) async {
      // What this device keeps for the account, under the old number: a saved request, a save the server has not taken
      // yet, and two keys that are not this account's (a longer number that starts with the old one, and a guest's list).
      const String saved = '0b3a1c2d-0000-4000-8000-000000000001';
      const String unsent = '0b3a1c2d-0000-4000-8000-000000000002';
      SharedPreferences.setMockInitialValues(<String, Object>{
        'phone': _old,
        'savedRequests.api|$_old': <String>[saved],
        'savedRequests.api|$_old|pending': '{"$unsent":true}',
        'savedRequests.api|${_old}0': <String>[unsent],
        'savedRequests.api': <String>[unsent],
      });
      final List<String> shells = <String>[];
      await open(tester, PhoneChange(MeApi(_client(<String>[]))),
          startShell: (NavigatorState navigator, String phone) => shells.add(phone));
      expect(find.text(kPhoneChangeTitle), findsOneWidget);
      expect(find.text('برمز إلى رقمك الحالي ورمز إلى الرقم الجديد'), findsOneWidget);
      expect(tester.getRect(find.text(kPhoneChangeTitle)).top, lessThan(tester.getRect(find.text(kDataCopyTitle)).top));
      await tester.tap(find.text(kPhoneChangeTitle));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), _typed);
      await tester.pump();
      await tester.tap(find.text('إرسال رمزي التأكيد'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField).at(0), '111111');
      await tester.enterText(find.byType(TextField).at(1), '222222');
      await tester.pump();
      await tester.tap(find.text('تغيير الرقم'));
      await _settle(tester);
      expect(find.text('تم تغيير رقم جوالك'), findsOneWidget);
      expect(userPhone, _new, reason: 'the device\'s signed-in number');
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('phone'), _new, reason: 'and the one a cold start reads');
      expect(prefs.getStringList('savedRequests.api|$_new'), <String>[saved], reason: 'the account\'s list moved to the new number');
      expect(prefs.getString('savedRequests.api|$_new|pending'), '{"$unsent":true}', reason: 'and its unsent save');
      expect(prefs.getStringList('savedRequests.api|$_old'), isNull);
      expect(prefs.getString('savedRequests.api|$_old|pending'), isNull);
      expect(prefs.getStringList('savedRequests.api|${_old}0'), <String>[unsent], reason: 'another number\'s key stays');
      expect(prefs.getStringList('savedRequests.api'), <String>[unsent], reason: 'the guest\'s list stays');
      expect(SavedRequests.instance.contains(saved), isTrue, reason: 'the store reads under the new number');
      expect(shells, <String>[_new], reason: 'the shell starts again on the new number, once');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a guest has no number to change: no row', (WidgetTester tester) async {
      await open(tester, PhoneChange(MeApi(_client(<String>[]))), guest: true);
      expect(find.text('مصادر بيانات الأحياء'), findsOneWidget, reason: 'CONTROL: the guest\'s rows are built to the legal ones');
      expect(find.text(kPhoneChangeTitle), findsNothing);
    });
  });
}
