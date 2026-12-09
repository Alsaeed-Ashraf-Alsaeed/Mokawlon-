// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عن المنصة» (legal audit issue 14). The owner, 9 December 2026, first-hand: «build it an no need for the street and the
// email the number is +966559020008». The page names the establishment, its unified number, its city and that one
// number, and no street and no email; «حسابي» reaches it for a guest and for a signed-in account. No digits of the number
// are written here: the page's constant is read, and held to the terms and the support sheet, which carry it too.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show MethodCall, MethodChannel, SystemChannels;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show Moderators, conditions;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/operator.dart';
import 'package:real_state/data/privacy_policy.dart' show privacyPolicy;
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/about_platform_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The row's name and the hint under it, as «حسابي» draws them: written out, not read from the page.
const String _row = 'عن المنصة';
const String _rowHint = 'المؤسسة المالكة للمنصة وطريقة التواصل معها';

/// Who is signed in: not a phone number, because nothing here dials or checks one.
const String _myPhone = 'p-me';

Future<void> _frames(WidgetTester tester, [int n = 20]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pumpPage(WidgetTester tester) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => const MaterialApp(
      locale: Locale('ar'),
      home: Directionality(textDirection: TextDirection.rtl, child: AboutPlatformPage()),
    ),
  ));
  await tester.pumpAndSettle();
}

/// Every string the page draws, in the order it draws them.
List<String> _drawn(WidgetTester tester) => <String>[
      for (final Text t in tester.widgetList<Text>(find.byType(Text))) t.data ?? t.textSpan?.toPlainText() ?? '',
    ];

/// Whether the text under [key] is laid out left-to-right (a number inside the right-to-left page).
bool _ltr(WidgetTester tester, String key) =>
    Directionality.of(tester.element(find.byKey(ValueKey<String>(key)))) == TextDirection.ltr;

/// The account as B1 answers it, in the server's words.
Map<String, dynamic> _me() => <String, dynamic>{
      'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': _myPhone, 'name': 'حساب الاختبار', 'role': 'customer',
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false,
      'createdAt': '2026-01-01T00:00:00.000Z',
    };

/// Every request the page sends, answered «not found»: the row and the page read nothing from the server.
ApiClient _client(List<String> heard) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request r) async {
        heard.add('${r.method} ${r.url.path}');
        return http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );

/// «حسابي», as a guest ([guest]) or signed in, every row built (the view is many screens tall).
Future<void> _openProfile(WidgetTester tester, {required bool guest}) async {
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
  isGuestUser = guest;
  userPhone = guest ? null : _myPhone;
  final List<String> heard = <String>[];
  final UsersCubit users = UsersCubit()
    ..meApi = MeApi(_client(heard))
    ..phone = guest ? '' : _myPhone;
  if (!guest) users.currentUserModel = userModelFromMe(_me());
  addTearDown(users.close);
  final NotificationsCubit notifications = NotificationsCubit()..phone = guest ? '' : _myPhone;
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
        child: Scaffold(body: ProfilePage(phone: guest ? '' : _myPhone)),
      ),
    ),
  ));
  await _frames(tester, 30);
}

/// The row is drawn once, its hint under it, and a tap on it opens the page.
Future<void> _rowOpensThePage(WidgetTester tester) async {
  expect(find.text(_row), findsOneWidget);
  expect(find.text(_rowHint), findsOneWidget);
  expect(tester.getRect(find.text(_rowHint)).top, greaterThanOrEqualTo(tester.getRect(find.text(_row)).bottom),
      reason: 'the hint is under the row\'s name');
  expect(find.byType(AboutPlatformPage), findsNothing, reason: 'CONTROL: the page is not open before the tap');
  await tester.tap(find.text(_row));
  await _frames(tester, 10);
  expect(find.byType(AboutPlatformPage), findsOneWidget);
  expect(find.byKey(const ValueKey<String>('aboutOperatorName')), findsOneWidget);
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedRequests.instance.clearInMemory();
    Ideabooks.instance.clearInMemory();
  });
  tearDown(() {
    isGuestUser = false;
    userPhone = null;
    SavedRequests.instance.clearInMemory();
    Ideabooks.instance.clearInMemory();
  });

  group('the page', () {
    testWidgets('NAMES WHO RUNS THE PLATFORM: the establishment, its unified number, its city and the one number',
        (WidgetTester tester) async {
      await _pumpPage(tester);
      expect(find.text(_row), findsOneWidget, reason: 'the page\'s title');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('aboutOperatorName'))).data, 'مؤسسة فوز المدنية');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('aboutUnifiedNumber'))).data, operatorUnifiedNumber);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('aboutCity'))).data, 'المدينة المنورة، المملكة العربية السعودية');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('aboutPhone'))).data, operatorPhone);
      expect(find.text('اسم المنشأة'), findsOneWidget);
      expect(find.text('الرقم الوطني الموحد'), findsOneWidget);
      expect(find.text('المقر'), findsOneWidget);
      expect(find.text('الهاتف وواتساب'), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('aboutIntro'))).data,
          'منصة مقاولون تملكها وتديرها مؤسسة فوز المدنية، منشأة سعودية مسجلة لدى وزارة التجارة. '
          'هذه بياناتها وطريقة التواصل معها.');
    });

    testWidgets('NO STREET AND NO EMAIL (the owner, 9 Dec): nothing drawn is an address line or a mail address',
        (WidgetTester tester) async {
      await _pumpPage(tester);
      final List<String> drawn = _drawn(tester);
      expect(drawn, contains(operatorPhone), reason: 'CONTROL: the scan reads the page\'s own strings');
      for (final String s in drawn) {
        expect(s.contains('@'), isFalse, reason: 'no email: «$s»');
        // Whole words: «طريقة التواصل» is not a road.
        for (final String street in <String>['شارع ', 'طريق ', 'ص.ب', 'صندوق بريد', 'الرمز البريدي', 'حي ']) {
          expect(s.contains(street), isFalse, reason: 'no street: «$s»');
        }
      }
    });

    testWidgets('THE NUMBERS READ LEFT TO RIGHT inside the right-to-left page; the words do not', (WidgetTester tester) async {
      await _pumpPage(tester);
      expect(_ltr(tester, 'aboutPhone'), isTrue);
      expect(_ltr(tester, 'aboutUnifiedNumber'), isTrue);
      expect(_ltr(tester, 'aboutOperatorName'), isFalse, reason: 'CONTROL: the page itself is right to left');
      expect(_ltr(tester, 'aboutCity'), isFalse);
    });

    testWidgets('THE NUMBER CAN BE MESSAGED, CALLED AND COPIED: each action opens what it says, with this number',
        (WidgetTester tester) async {
      final List<String> launched = <String>[];
      const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
        if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
        return true;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
      final List<Object?> copied = <Object?>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall c) async {
        if (c.method == 'Clipboard.setData') copied.add((c.arguments as Map<Object?, Object?>)['text']);
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      await _pumpPage(tester);

      await tester.tap(find.byKey(const ValueKey<String>('aboutPhoneWhatsApp')));
      await _frames(tester, 3);
      expect(launched, hasLength(1));
      final Uri chat = Uri.parse(launched.single);
      expect(chat.scheme, 'whatsapp');
      expect(chat.queryParameters['phone'], operatorPhone);
      expect(chat.queryParameters['text'], AboutPlatformPage.whatsAppMessage);

      await tester.tap(find.byKey(const ValueKey<String>('aboutPhoneCall')));
      await _frames(tester, 3);
      expect(launched, hasLength(2));
      expect(launched.last, 'tel:$operatorPhone');

      await tester.tap(find.byKey(const ValueKey<String>('aboutPhoneCopy')));
      await _frames(tester, 3);
      expect(copied, <Object?>[operatorPhone]);
      expect(find.text('تم نسخ الرقم'), findsOneWidget, reason: 'the copy is said');
      await tester.pump(const Duration(seconds: 6)); // the toast's own timer
      expect(launched, hasLength(2), reason: 'copying opens nothing');
    });
  });

  group('the page says what the legal texts and the support sheet say', () {
    test('THE TERMS name the same establishment, number and city, and give the same phone in its local form', () {
      expect(operatorPhone.startsWith('+966'), isTrue, reason: 'a Saudi number, in the international form');
      expect(conditions, contains('تملكها وتديرها $operatorName (الرقم الوطني الموحد $operatorUnifiedNumber)'));
      expect(conditions, contains('مقرها الرئيسي $operatorCity'));
      expect(conditions, contains('على الرقم 0${operatorPhone.substring(4)}'));
    });

    test('THE PRIVACY POLICY names the same establishment and number', () {
      expect(privacyPolicy, contains('$operatorName (الرقم الوطني الموحد $operatorUnifiedNumber)'));
    });

    test('THE SUPPORT SHEET lists the same number', () {
      expect(Moderators.phones, contains(operatorPhone));
    });
  });

  group('«حسابي» reaches it', () {
    testWidgets('A GUEST: the row sits among the legal rows of «حسابي» itself, and opens the page', (WidgetTester tester) async {
      await _openProfile(tester, guest: true);
      expect(find.text('الشروط والأحكام'), findsOneWidget, reason: 'CONTROL: the guest\'s account rows are built on «حسابي»');
      final double terms = tester.getRect(find.text('الشروط والأحكام')).top;
      expect(tester.getRect(find.text(_row)).top, greaterThan(terms), reason: 'beside the two legal documents, after them');
      await _rowOpensThePage(tester);
    });

    testWidgets('SIGNED IN: the row is on «الإعدادات», beside the legal rows, and opens the page', (WidgetTester tester) async {
      await _openProfile(tester, guest: false);
      expect(find.text(_row), findsNothing, reason: 'signed in, the legal rows are behind «الإعدادات»');
      await tester.tap(find.text('الإعدادات'));
      await _frames(tester, 10);
      expect(find.text('الشروط والأحكام'), findsOneWidget, reason: 'CONTROL: the settings page is open');
      final double terms = tester.getRect(find.text('الشروط والأحكام')).top;
      expect(tester.getRect(find.text(_row)).top, greaterThan(terms));
      await _rowOpensThePage(tester);
    });
  });
}
