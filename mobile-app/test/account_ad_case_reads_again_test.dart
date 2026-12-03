// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THREE MORE PAGES READ AGAIN (owner, 12 Nov 2026: «every push FCM notification should refresh its relevant page», «update any
// page you navigate to it»; AGENTS.md: a page that shows data reads it again when you come back to it and when a push arrives
// while it is on screen). «حسابي» reads the account again (B1), in place, and never over a write answered while the read was
// out; an advert's page reads it again through the owner's read when it is one's own, else through the public one; a
// complaint's case reads again by its id. What is drawn stays until an answer lands, and no answer keeps it.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/my_complaint_case_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_complaint_case_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

/// Who is signed in, in every test here: not a phone number, because nothing here dials or checks one.
const String _myPhone = 'p-me';

/// The verification card's sentence for each status (`VerificationStatusCard`).
const String _pendingSaid = 'استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.';
const String _verifiedSaid = 'يظهر لعملائك أنك مقاول موثق. هذا يزيد فرص اختيارك.';

/// The account as B1 answers it, in the server's words.
Map<String, dynamic> _me({String verification = 'pending', bool available = true, int rated = 0, int? jobs, bool nafath = false, bool fal = false}) =>
    <String, dynamic>{
      'id': 'c-me', 'slug': 'مؤسسة-الاختبار', 'phone': _myPhone, 'name': 'مؤسسة الاختبار', 'role': 'contractor',
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': verification,
      'verifiedAt': verification == 'verified' ? '2026-11-13T09:00:00.000Z' : null,
      'nafathVerified': nafath, 'falVerified': fal, 'createdAt': '2026-01-01T00:00:00.000Z',
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': rated, 'avg': rated == 0 ? null : 4.0},
        'project': <String, dynamic>{'count': rated, 'avg': rated == 0 ? null : 4.0},
        'property': <String, dynamic>{'count': 0, 'avg': null},
        'good': <String, dynamic>{'count': 0, 'avg': null},
      },
      'contractor': <String, dynamic>{
        'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
        'isAvailable': available,
        'hourlyRateText': null,
        if (jobs != null) 'jobsDoneCount': jobs,
      },
    };

ApiClient _client(Future<http.Response> Function(http.Request request, String path) answer) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref',
          refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request r) => answer(r, r.url.path.replaceFirst('/api/v1', ''))),
    );

/// B1 and B2: `GET /me` answers [account] as it stands when the request arrives, and hands it over after [hold] when one
/// is set (a read answered before a write that lands while it travels back); `PATCH /me` answers [edited] at once.
class _Me {
  Map<String, dynamic> account = _me();
  Map<String, dynamic> edited = _me();
  Completer<void>? hold;
  final List<String> heard = <String>[];

  late final ApiClient client = _client((http.Request r, String path) async {
    heard.add('${r.method} $path');
    if (r.method == 'GET' && path == '/me') {
      final String answer = jsonEncode(account);
      if (hold != null) await hold!.future;
      return http.Response(answer, 200, headers: _json);
    }
    if (r.method == 'PATCH' && path == '/me') return http.Response(jsonEncode(edited), 200, headers: _json);
    return http.Response(jsonEncode(<String, dynamic>{'error': 'not_found'}), 404, headers: _json);
  });
}

UsersCubit _users(_Me server, {Map<String, dynamic>? held}) {
  final UsersCubit cubit = UsersCubit()
    ..meApi = MeApi(server.client)
    ..phone = _myPhone;
  if (held != null) cubit.currentUserModel = userModelFromMe(held);
  addTearDown(cubit.close);
  return cubit;
}

/// Turns of the event loop until [done], for a request to reach the fake server.
Future<void> _until(bool Function() done) async {
  for (int i = 0; i < 100 && !done(); i++) {
    await Future<void>.delayed(Duration.zero);
  }
  expect(done(), isTrue, reason: 'never happened');
}

/// Frames enough for a route to come and go and the reads after it to land (no pumpAndSettle: a read held open would
/// never settle).
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<GlobalKey<NavigatorState>> _pump(WidgetTester tester, Widget page, {required List<BlocProvider<dynamic>> with_}) async {
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: nav,
      home: with_.isEmpty
          ? Directionality(textDirection: TextDirection.rtl, child: page)
          : MultiBlocProvider(
              providers: with_,
              child: Directionality(textDirection: TextDirection.rtl, child: page),
            ),
    ),
  ));
  await _frames(tester);
  return nav;
}

/// A page opened above, and closed: what the person does when they open something from the page and come back. [heard]
/// is what the fake server or cubit has recorded; a covered page reads nothing.
Future<void> _coverAndReturn(WidgetTester tester, GlobalKey<NavigatorState> nav, List<String> heard) async {
  final int before = heard.length;
  unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('فوق')))));
  await _frames(tester);
  ShownPageNudge.pushHeard();
  await _frames(tester);
  expect(heard.length, before, reason: 'covered, it reads nothing, a push heard included');
  nav.currentState!.pop();
  await _frames(tester);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    isGuestUser = false;
    userPhone = _myPhone;
  });
  tearDown(() {
    isGuestUser = false;
    userPhone = null;
  });

  group('«حسابي»: the account read again (UsersCubit.readMeAgain)', () {
    test('B1 is taken IN PLACE: the same model, now verified, with the ratings and the jobs done B1 carries, and said once', () async {
      final _Me server = _Me()..account = _me(verification: 'verified', rated: 3, jobs: 4);
      final UsersCubit users = _users(server, held: _me());
      final UserModel held = users.currentUserModel!;
      final List<UserStates> said = <UserStates>[];
      final StreamSubscription<UserStates> listening = users.stream.listen(said.add);
      addTearDown(listening.cancel);

      await users.readMeAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.heard, <String>['GET /me']);
      expect(identical(users.currentUserModel, held), isTrue, reason: 'in place: a screen holding the model sees the change');
      expect(held.verificationStatus, VerificationStatus.verified);
      expect(held.ratings!.overall.count, 3);
      expect(held.jobsDoneCount, 4);
      expect(said.whereType<UserDataStates>(), hasLength(1));
    });

    test('BOTH OFFICIAL SEALS FOLLOW B1, in place, each way: a «فال» granted shows, and a «فال» that lapsed goes (a merged account kept the first it read)', () async {
      final _Me server = _Me()..account = _me(verification: 'unverified', fal: true, nafath: true);
      final UsersCubit users = _users(server, held: _me(verification: 'unverified'));
      final UserModel held = users.currentUserModel!;
      expect(<bool>[held.nafathVerified, held.falVerified], <bool>[false, false], reason: 'CONTROL: the account held has neither');
      await users.readMeAgain();
      expect(identical(users.currentUserModel, held), isTrue, reason: 'in place');
      expect(<bool>[held.nafathVerified, held.falVerified], <bool>[true, true], reason: 'granted meanwhile: both are drawn');

      server.account = _me(verification: 'unverified', nafath: true);
      await users.readMeAgain();
      expect(<bool>[held.nafathVerified, held.falVerified], <bool>[true, false], reason: 'the FAL ended meanwhile: its seal goes, the other stays');
    });

    test('A WRITE ANSWERED WHILE THE READ WAS OUT WINS: the read, answered before it, is dropped whole', () async {
      final _Me server = _Me()
        ..account = _me(verification: 'verified')
        ..edited = _me(available: false)
        ..hold = Completer<void>();
      final UsersCubit users = _users(server, held: _me());
      final Future<void> read = users.readMeAgain();
      await _until(() => server.heard.contains('GET /me'));
      expect(await users.setAvailabilityFromCubit(false), isTrue);
      server.hold!.complete();
      await read;
      expect(server.heard, <String>['GET /me', 'PATCH /me']);
      expect(users.currentUserModel!.isAvailable, isFalse, reason: 'the write\'s answer is the newer account');
      expect(users.currentUserModel!.verificationStatus, VerificationStatus.pending, reason: 'dropped whole, not field by field');
    });

    test('a read asked AFTER a write is taken as usual: only a write answered while it was out drops it', () async {
      final _Me server = _Me()
        ..account = _me(verification: 'verified')
        ..edited = _me(available: false);
      final UsersCubit users = _users(server, held: _me());
      expect(await users.setAvailabilityFromCubit(false), isTrue);
      await users.readMeAgain();
      expect(users.currentUserModel!.verificationStatus, VerificationStatus.verified);
    });

    test('a guest reads nothing; with nothing held (the launch\'s read failed) the read is the account\'s first', () async {
      final _Me server = _Me();
      isGuestUser = true;
      await _users(server).readMeAgain();
      expect(server.heard, isEmpty);

      isGuestUser = false;
      final UsersCubit users = _users(server);
      expect(users.currentUserModel, isNull);
      await users.readMeAgain();
      expect(server.heard, <String>['GET /me']);
      expect(users.currentUserModel!.verificationStatus, VerificationStatus.pending);
    });
  });

  group('«حسابي» on screen (ProfilePage)', () {
    Future<(GlobalKey<NavigatorState>, _Me)> open(WidgetTester tester, {Map<String, dynamic>? held}) async {
      // Tall enough that the lazy list builds the verification card, which sits below the first screen.
      tester.view
        ..physicalSize = const Size(1080, 7200)
        ..devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final _Me server = _Me();
      final UsersCubit users = _users(server, held: held ?? _me());
      final NotificationsCubit notifications = NotificationsCubit()..phone = _myPhone;
      addTearDown(notifications.close);
      final GlobalKey<NavigatorState> nav = await _pump(tester, const Scaffold(body: ProfilePage(phone: _myPhone)), with_: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<NotificationsCubit>.value(value: notifications),
      ]);
      expect(server.heard, isEmpty, reason: 'the first read is the shell\'s, at launch');
      if (held == null) expect(find.text(_pendingSaid), findsOneWidget);
      return (nav, server);
    }

    testWidgets('A «فال» GRANTED while it is shown: a push heard turns «توثيق الحساب: غير موثق» into «توثيق الحساب», beside the new seal',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> _, _Me server) = await open(tester, held: _me(verification: 'unverified'));
      expect(find.text('توثيق الحساب: غير موثق'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('profileHeaderFal')), findsNothing);
      server.account = _me(verification: 'unverified', fal: true);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.heard, <String>['GET /me']);
      expect(find.text('توثيق الحساب'), findsOneWidget);
      expect(find.textContaining('غير موثق'), findsNothing);
      expect(find.byKey(const ValueKey<String>('profileHeaderFal')), findsOneWidget);
      expect(find.text('وثّق حسابك'), findsOneWidget, reason: 'the way to ask for the platform\'s check stays');
    });

    testWidgets('a page above it closed: the account is read once, and the verification decided meanwhile is drawn',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> nav, _Me server) = await open(tester);
      server.account = _me(verification: 'verified');
      await _coverAndReturn(tester, nav, server.heard);
      expect(server.heard, <String>['GET /me']);
      expect(find.text(_verifiedSaid), findsOneWidget);
      expect(find.text(_pendingSaid), findsNothing);
    });

    testWidgets('a push heard while it is shown reads it again; until the answer lands the card keeps what it said',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> _, _Me server) = await open(tester);
      server
        ..account = _me(verification: 'verified')
        ..hold = Completer<void>();
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.heard, <String>['GET /me']);
      expect(find.text(_pendingSaid), findsOneWidget, reason: 'nothing is cleared while the read is out');
      server.hold!.complete();
      await _frames(tester);
      expect(find.text(_verifiedSaid), findsOneWidget);
    });
  });

  group('a sponsored advert (SponsoredAdPage)', () {
    SponsoredAd ad(String title, {String publisher = ''}) => SponsoredAd(
        id: 'ad-1', title: title, details: 'خدمات صيانة', publisherPhone: publisher, publisherName: '',
        date: '2026-10-01T10:00:00.000Z', contactPhone: '', status: SponsoredAdStatus.approved,
        expiresAt: '2099-01-01T00:00:00.000Z');

    Future<(GlobalKey<NavigatorState>, _Ads)> open(WidgetTester tester, SponsoredAd shown, {bool owns = false, Widget? reviewBar}) async {
      final _Ads ads = _Ads()..owns = owns;
      addTearDown(ads.close);
      final UsersCubit users = UsersCubit()..phone = _myPhone;
      addTearDown(users.close);
      final ChatCubit chat = ChatCubit();
      addTearDown(chat.close);
      final NotificationsCubit notifications = NotificationsCubit()..phone = _myPhone;
      addTearDown(notifications.close);
      final GlobalKey<NavigatorState> nav =
          await _pump(tester, SponsoredAdPage(ad: shown, reviewBar: reviewBar), with_: <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: ads),
        BlocProvider<ChatCubit>.value(value: chat),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<NotificationsCubit>.value(value: notifications),
      ]);
      expect(ads.calls, isEmpty, reason: 'the first read was the tap\'s');
      return (nav, ads);
    }

    testWidgets('ONE\'S OWN, by the advert: shown again, it is read through the owner\'s read, and its new words drawn',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> nav, _Ads ads) = await open(tester, ad('إعلان قبل', publisher: _myPhone));
      ads.ownRead = ad('إعلان بعد', publisher: _myPhone);
      await _coverAndReturn(tester, nav, ads.calls);
      expect(ads.calls, <String>['mine ad-1']);
      expect(find.text('إعلان بعد'), findsWidgets);
      expect(find.text('إعلان قبل'), findsNothing);
    });

    testWidgets('one\'s own BY THE SERVER\'S WORD (the advert names nobody) is read through the owner\'s read too',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> _, _Ads ads) = await open(tester, ad('إعلان قبل'), owns: true);
      ads.ownRead = ad('إعلان بعد', publisher: _myPhone);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(ads.calls, <String>['mine ad-1']);
      expect(find.text('إعلان بعد'), findsWidgets);
    });

    testWidgets('SOMEONE ELSE\'S: a push heard reads the public advert; an answer of none (gone, no longer live) keeps what is drawn',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> nav, _Ads ads) = await open(tester, ad('إعلان قبل'));
      ads.publicRead = ad('إعلان بعد');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(ads.calls, <String>['live ad-1']);
      expect(find.text('إعلان بعد'), findsWidgets);

      ads.publicRead = null;
      await _coverAndReturn(tester, nav, ads.calls);
      expect(ads.calls, <String>['live ad-1', 'live ad-1']);
      expect(find.text('إعلان بعد'), findsWidgets, reason: 'no answer keeps what is drawn');
    });

    testWidgets('ITS PICTURES CHANGED: the gallery starts afresh at the first, never on a page the new list does not have',
        (WidgetTester tester) async {
      SponsoredAd pictured(int n) =>
          ad('إعلان', publisher: _myPhone)..images = <String>[for (int i = 0; i < n; i++) 'https://files.test/ad-$i.webp'];
      final (GlobalKey<NavigatorState> nav, _Ads ads) = await open(tester, pictured(3));
      tester.widget<PageView>(find.byType(PageView)).controller!.jumpToPage(2);
      await tester.pump();
      expect(find.text('3 / 3'), findsOneWidget);

      ads.ownRead = pictured(2);
      await _coverAndReturn(tester, nav, ads.calls);
      expect(ads.calls, <String>['mine ad-1']);
      expect(find.text('1 / 2'), findsOneWidget);
      expect(find.text('3 / 2'), findsNothing);
    });

    testWidgets('opened from a REVIEW QUEUE it reads nothing: the queue reads its adverts again itself',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> nav, _Ads ads) =
          await open(tester, ad('إعلان قبل'), reviewBar: const SizedBox(key: ValueKey<String>('review'), height: 10));
      ads.publicRead = ad('إعلان بعد');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      await _coverAndReturn(tester, nav, ads.calls);
      expect(ads.calls, isEmpty);
      expect(find.text('إعلان قبل'), findsWidgets);
    });
  });

  group('a complaint\'s case (MyComplaintCasePage)', () {
    Map<String, dynamic> theCase(String status) => <String, dynamic>{
          'complaint': <String, dynamic>{
            'caseNumber': 'C-2026-0042', 'role': 'complainant', 'statusLabel': status,
            'registeredAt': '2026-11-10T07:00:00.000Z', 'dueAt': '2026-11-20T07:00:00.000Z',
          },
        };

    Future<(GlobalKey<NavigatorState>, List<String>, void Function(Map<String, dynamic>?))> open(WidgetTester tester, {String id = 'k-1'}) async {
      final List<String> heard = <String>[];
      Map<String, dynamic>? answer = theCase('قيد المعالجة');
      MyComplaintCaseApi.shared = MyComplaintCaseApi(_client((http.Request r, String path) async {
        heard.add('${r.method} $path');
        if (answer == null) return http.Response(jsonEncode(<String, dynamic>{'error': 'internal'}), 500, headers: _json);
        return http.Response(jsonEncode(answer), 200, headers: _json);
      }));
      addTearDown(() => MyComplaintCaseApi.shared = null);
      final GlobalKey<NavigatorState> nav = await _pump(
          tester,
          MyComplaintCasePage(complaint: MyComplaintCase.fromJson(theCase('قيد المعالجة')['complaint'])!, caseId: id, phone: _myPhone),
          with_: const <BlocProvider<dynamic>>[]);
      expect(heard, isEmpty, reason: 'the first read was the notice\'s tap');
      expect(find.text('قيد المعالجة'), findsOneWidget);
      return (nav, heard, (Map<String, dynamic>? next) => answer = next);
    }

    testWidgets('a push heard while it is shown reads the case again by its id, and its new status is drawn',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> _, List<String> heard, void Function(Map<String, dynamic>?) answer) = await open(tester);
      answer(theCase('مغلقة'));
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(heard, <String>['GET /me/complaints/k-1']);
      expect(find.text('مغلقة'), findsOneWidget);
    });

    testWidgets('shown again it reads again; a failed read keeps what is drawn; a page given no id reads nothing',
        (WidgetTester tester) async {
      final (GlobalKey<NavigatorState> nav, List<String> heard, void Function(Map<String, dynamic>?) answer) = await open(tester);
      answer(null);
      await _coverAndReturn(tester, nav, heard);
      expect(heard, <String>['GET /me/complaints/k-1']);
      expect(find.text('قيد المعالجة'), findsOneWidget);

      final (GlobalKey<NavigatorState> nav2, List<String> heard2, void Function(Map<String, dynamic>?) _) = await open(tester, id: '');
      await _coverAndReturn(tester, nav2, heard2);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(heard2, isEmpty);
    });
  });
}

/// The advert's two reads as the page sees them, recorded; nothing asks the network.
class _Ads extends SponsoredCubit {
  final List<String> calls = <String>[];
  SponsoredAd? ownRead;
  SponsoredAd? publicRead;
  bool owns = false;

  @override
  Future<SponsoredAd?> mineDetail(String id) async {
    calls.add('mine $id');
    return ownRead;
  }

  @override
  Future<SponsoredAd?> loadById(String id) async {
    calls.add('live $id');
    return publicRead;
  }

  @override
  Future<bool> ownsOnServer(String id) async => owns;

  @override
  Future<void> registerAdView(SponsoredAd ad) async {}
}
