// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderator step-up on an API build (V2): the six digits go to A7, which elevates THIS sign-in
// for twelve hours and says until when; a 409 already_elevated is a success; each refusal is the
// site's sentence for its code. B1's `isModerator` sets the elevation at every profile load, both
// ways, and the gate follows the session — so a queue that clears it brings the code back.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/logic/moderation/moderator_elevator.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/moderator_elevation.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

class _Api {
  _Api(this.answer, {bool signedIn = true})
      : tokens = signedIn
            ? MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027)))
            : MemoryTokenStore();
  http.Response Function(http.Request req) answer;
  final MemoryTokenStore tokens;
  final List<http.Request> heard = <http.Request>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: tokens,
    client: MockClient((http.Request req) async {
      heard.add(req);
      return answer(req);
    }),
  );
}

class _Elevator implements ModeratorElevator {
  _Elevator(this.answer);
  final String? Function(String code) answer;
  final List<String> codes = <String>[];
  @override
  Future<String?> elevate(String code) async {
    codes.add(code);
    return answer(code);
  }
}

final DateTime _now = DateTime.utc(2026, 11, 1, 12);

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('A7, through ApiElevator', () {
    test('STEPPED UP: a signed POST of the code, and the session elevated until A7\'s modUntil', () async {
      final _Api api = _Api((_) => http.Response(jsonEncode(<String, dynamic>{'modUntil': '2099-01-01T00:00:00.000Z'}), 200, headers: _json));
      expect(await ApiElevator(api.client).elevate('123456'), isNull);
      final http.Request req = api.heard.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization'], jsonDecode(req.body)],
          <Object?>['POST', '/api/v1/auth/elevate', 'Bearer acc', <String, dynamic>{'code': '123456'}]);
      expect(ModeratorSession.instance.isElevated, isTrue);
    });

    test('A modUntil already past leaves the session NOT elevated — the time is the server\'s, not a guess', () async {
      final _Api api = _Api((_) => http.Response(jsonEncode(<String, dynamic>{'modUntil': '2000-01-01T00:00:00.000Z'}), 200, headers: _json));
      expect(await ApiElevator(api.client).elevate('123456'), isNull);
      expect(ModeratorSession.instance.isElevated, isFalse);
    });

    test('ALREADY ELEVATED (409) is a success, held for A7\'s twelve hours from now', () async {
      final _Api api = _Api((_) => _refusal(409, 'conflict', 'already_elevated'));
      final DateTime now = DateTime.now();
      expect(await ApiElevator(api.client, clock: () => now).elevate('123456'), isNull);
      expect(ModeratorSession.instance.isElevated, isTrue);
      final _Api late = _Api((_) => _refusal(409, 'conflict', 'already_elevated'));
      expect(await ApiElevator(late.client, clock: () => _now.subtract(const Duration(hours: 13))).elevate('123456'), isNull);
      expect(ModeratorSession.instance.isElevated, isFalse, reason: 'twelve hours from the clock it was given, not forever');
    });

    test('EACH REFUSAL is the site\'s sentence for its code, and nothing is elevated', () async {
      final Map<String, http.Response Function(http.Request)> answers = <String, http.Response Function(http.Request)>{
        kElevateWrongCode: (_) => _refusal(403, 'wrong_code'),
        kElevateNotEnrolled: (_) => _refusal(412, 'not_enrolled'),
        kElevateTooMany: (_) => _refusal(429, 'too_many_attempts'),
        kElevateSessionOver: (_) => _refusal(401, 'session_revoked'),
        kElevateFailed: (_) => _refusal(503, 'elevation_unavailable'),
      };
      for (final MapEntry<String, http.Response Function(http.Request)> a in answers.entries) {
        expect(await ApiElevator(_Api(a.value).client).elevate('123456'), a.key);
        expect(ModeratorSession.instance.isElevated, isFalse, reason: a.key);
      }
      expect(await ApiElevator(_Api((_) => _refusal(503, 'not_configured')).client).elevate('123456'), kElevateFailed);
      expect(await ApiElevator(_Api((_) => _refusal(403, 'forbidden')).client).elevate('123456'), kElevateFailed);
      expect(await ApiElevator(_Api((_) => throw http.ClientException('offline')).client).elevate('123456'), kElevateFailed);
      // No session on this phone: the client refuses before sending, in the sign-in's words.
      final _Api out = _Api((_) => http.Response('{}', 200, headers: _json), signedIn: false);
      expect(await ApiElevator(out.client).elevate('123456'), kElevateSessionOver);
      expect(out.heard, isEmpty);
    });

    test('THE SENTENCES ARE THE SITE\'S, word for word (webapp/src/lib/models/elevate.ts\'s ELEVATE_COPY)', () {
      final String site = File('../webapp/src/lib/models/elevate.ts').readAsStringSync();
      String copy(String key) => RegExp('$key: "([^"]*)"').firstMatch(site)!.group(1)!;
      expect(<String>[kElevateWrongCode, kElevateNotEnrolled, kElevateSessionOver, kElevateTooMany, kElevateFailed],
          <String>[copy('wrongCode'), copy('notEnrolledApi'), copy('sessionOver'), copy('tooMany'), copy('failed')]);
      expect(ApiElevator.sessionOver, <String>{'token_expired', 'token_invalid', 'unauthenticated', 'session_revoked'});
    });
  });

  group('the gate', () {
    Future<void> pump(WidgetTester tester, ModeratorElevator elevator) async {
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: ModeratorGate(elevator: elevator, child: const Scaffold(body: Text('الصفحة خلف البوابة'))),
        ),
      ));
      await tester.pumpAndSettle();
    }

    testWidgets('A REFUSAL is said under the field and the hub stays behind the gate; A SUCCESS draws the hub', (WidgetTester tester) async {
      String? next = kElevateWrongCode;
      final _Elevator elevator = _Elevator((_) {
        if (next == null) ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
        return next;
      });
      await pump(tester, elevator);
      expect(find.text('التحقق بخطوتين'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.tap(find.text('تأكيد'));
      await tester.pumpAndSettle();
      expect(<Object>[elevator.codes, find.text(kElevateWrongCode).evaluate().length, find.text('الصفحة خلف البوابة').evaluate().length],
          <Object>[<String>['123456'], 1, 0]);
      next = null;
      await tester.enterText(find.byType(TextField), '654321');
      await tester.pump();
      await tester.tap(find.text('تأكيد'));
      await tester.pumpAndSettle();
      expect(find.text('الصفحة خلف البوابة'), findsOneWidget);
      expect(find.text('التحقق بخطوتين'), findsNothing);
    });

    testWidgets('AN ELEVATION CLEARED while the hub is shown brings the gate back, its field empty', (WidgetTester tester) async {
      final _Elevator elevator = _Elevator((_) {
        ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
        return null;
      });
      await pump(tester, elevator);
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pump();
      await tester.tap(find.text('تأكيد'));
      await tester.pumpAndSettle();
      expect(find.text('الصفحة خلف البوابة'), findsOneWidget);
      ModeratorSession.instance.clear();
      await tester.pumpAndSettle();
      expect(find.text('التحقق بخطوتين'), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '');
    });
  });

  group('a lapsed hold asks the profile again, once (0403: the server may no longer ask for the code)', () {
    int reads = 0;
    setUp(() => reads = 0);

    Future<void> pumpGate(WidgetTester tester, Future<void> Function()? reread, {UsersCubit? users}) async {
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final Widget gate = ModeratorGate(
        elevator: _Elevator((_) => null),
        reread: reread,
        child: const Scaffold(body: Text('الصفحة خلف البوابة')),
      );
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) =>
            MaterialApp(home: users == null ? gate : BlocProvider<UsersCubit>.value(value: users, child: gate)),
      ));
      await tester.pumpAndSettle();
    }

    List<Object> seen(WidgetTester tester) => <Object>[
          reads,
          find.text('الصفحة خلف البوابة').evaluate().length,
          find.text('التحقق بخطوتين').evaluate().length,
        ];

    testWidgets('A LISTED ACCOUNT whose hold lapsed is read once; when the server now says yes the hub is drawn, no code typed',
        (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpGate(tester, () async {
        reads++;
        ModeratorSession.instance.standing(listed: true, elevated: true);
      });
      expect(seen(tester), <Object>[1, 1, 0]);
    });

    testWidgets('WHERE THE CODE IS STILL REQUIRED the read says no again: the form stays, and there was exactly one read',
        (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpGate(tester, () async {
        reads++;
        ModeratorSession.instance.standing(listed: true, elevated: false);
      });
      await tester.pump(const Duration(seconds: 1));
      expect(seen(tester), <Object>[1, 0, 1]);
    });

    testWidgets('A READ THAT MOVES THE HOLD WITHOUT MAKING IT LIVE does not start another read — no loop', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      int stamp = 1000;
      await pumpGate(tester, () async {
        reads++;
        // a hold that changes on every read and is always in the past; the cap only keeps a broken gate from hanging the run
        if (reads < 6) ModeratorSession.instance.elevatedUntilForTest = DateTime.fromMillisecondsSinceEpoch(stamp++ * 1000);
      });
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
      expect(seen(tester), <Object>[1, 0, 1]);
    });

    testWidgets('AN ACCOUNT NOT ON THE LIST is never read: there is nothing to step up to', (WidgetTester tester) async {
      await pumpGate(tester, () async => reads++);
      expect(seen(tester), <Object>[0, 0, 1]);
    });

    testWidgets('A QUEUE THAT CLEARS THE HOLD while the hub is shown asks again, once; a hold that was live again re-arms it',
        (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await pumpGate(tester, () async => reads++);
      expect(seen(tester), <Object>[0, 1, 0]);
      ModeratorSession.instance.clear();
      await tester.pumpAndSettle();
      expect(seen(tester), <Object>[1, 0, 1]);
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await tester.pumpAndSettle();
      expect(seen(tester), <Object>[1, 1, 0]);
      ModeratorSession.instance.clear();
      await tester.pumpAndSettle();
      expect(seen(tester), <Object>[2, 0, 1], reason: 'a second lapse is a second read');
    });

    testWidgets('A READ THAT FAILS leaves the form as it was', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpGate(tester, () async {
        reads++;
        throw StateError('offline');
      });
      expect(seen(tester), <Object>[1, 0, 1]);
    });

    testWidgets('THE APP\'S OWN READ is the profile load: GET /me once through the UsersCubit above the gate, and its isModerator opens the hub',
        (WidgetTester tester) async {
      final _Api api = _Api((_) => http.Response(
          jsonEncode(<String, dynamic>{
            'id': 'a', 'phone': '+966552160050', 'name': 'مشرف', 'role': 'customer', 'isModerator': true, 'isListedModerator': true,
          }), 200,
          headers: _json));
      isGuestUser = false;
      final UsersCubit cubit = UsersCubit()..meApi = MeApi(api.client);
      addTearDown(cubit.close);
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpGate(tester, null, users: cubit);
      expect(api.heard.map((http.Request r) => '${r.method} ${r.url.path}').toList(), <String>['GET /api/v1/me']);
      expect(<Object>[find.text('الصفحة خلف البوابة').evaluate().length, find.text('التحقق بخطوتين').evaluate().length], <Object>[1, 0]);
    });

    testWidgets('NO CUBIT ABOVE THE GATE and no read given: nothing is thrown and the form stays', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await pumpGate(tester, null);
      expect(seen(tester), <Object>[0, 0, 1]);
    });
  });

  group('B1 at the profile\'s load', () {
    Future<void> load(bool isModerator, {bool? listed}) async {
      final _Api api = _Api((_) => http.Response(
          jsonEncode(<String, dynamic>{
            'id': 'a', 'phone': '+966552160050', 'name': 'مشرف', 'role': 'customer', 'isModerator': isModerator,
            'isListedModerator': listed ?? isModerator,
          }), 200,
          headers: _json));
      isGuestUser = false;
      final UsersCubit cubit = UsersCubit()..meApi = MeApi(api.client);
      addTearDown(cubit.close);
      await cubit.getCurrentUserData('+966552160050');
      expect(api.heard.map((http.Request r) => r.url.path), <String>['/api/v1/me']);
    }

    test('a sign-in the server holds stepped up is elevated — the gate does not ask again', () async {
      await load(true);
      expect(ModeratorSession.instance.isElevated, isTrue);
    });

    test('one it no longer holds is cleared, whatever this phone had', () async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 5)));
      await load(false);
      expect(ModeratorSession.instance.isElevated, isFalse);
    });

    test('THE LIST (V4): a listed moderator not stepped up is listed and not elevated — the tab drawn, the gate asked; one '
        'taken off the list is neither, at the next load', () async {
      await load(false, listed: true);
      expect(<bool>[ModeratorSession.instance.isListed, ModeratorSession.instance.isElevated], <bool>[true, false]);
      await load(true);
      expect(<bool>[ModeratorSession.instance.isListed, ModeratorSession.instance.isElevated], <bool>[true, true]);
      await load(false, listed: false);
      expect(<bool>[ModeratorSession.instance.isListed, ModeratorSession.instance.isElevated], <bool>[false, false]);
    });

    test('A SIGN-OUT forgets both; a lapsed step-up forgets the elevation alone — the tab stays, and the gate asks', () async {
      await load(true);
      ModeratorSession.instance.clear();
      expect(<bool>[ModeratorSession.instance.isListed, ModeratorSession.instance.isElevated], <bool>[true, false]);
      ModeratorSession.instance.forget();
      expect(<bool>[ModeratorSession.instance.isListed, ModeratorSession.instance.isElevated], <bool>[false, false]);
    });
  });
}
