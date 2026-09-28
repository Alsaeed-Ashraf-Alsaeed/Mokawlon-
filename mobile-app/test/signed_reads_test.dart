// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A milestone's evidence photograph on the API (E-3a). E1 gives the API's own address for it; a
// party's signed read answers 302 to a short-lived signed address on the store. The redirect is
// READ, never followed — the store's address carries its own authority and is fetched without the
// bearer — and the bearer only ever goes to this API: an address a response named is never sent
// it. The read shares the client's one exchange, so a lapsed token refreshes as every read does.
// A resolution is kept inside the signature's life and not past it; a picture from Firebase is
// used as it is.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/project_plan/plan_widgets.dart';

const String _photo = '/api/v1/requests/01a0c1d2-0000-7000-8000-00000000ee95/plan/stages/01a0c1d2-0000-7000-8000-00000000aa95/photos/1';
const String _signed = 'https://files.mokawlon.test/evidence/x.webp?X-Amz-Signature=abc';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

class _Server {
  _Server(this.answer, {Tokens? tokens})
      : store = MemoryTokenStore(tokens ??
            Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027)));
  final http.Response Function(http.Request req) answer;
  final MemoryTokenStore store;
  final List<http.Request> requests = <http.Request>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    client: MockClient((http.Request req) async {
      requests.add(req);
      return answer(req);
    }),
  );
}

http.Response _redirect([String to = _signed]) => http.Response('', 302, headers: <String, String>{'location': to});
http.Response _refusal(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);

void main() {
  group('ApiClient.location — a signed read, the redirect read and not followed', () {
    test('SIGNED, on the API\'s own origin at the path E1 gave, NOT following the redirect: the answer is where it points', () async {
      final _Server s = _Server((_) => _redirect());
      expect(await s.client.location(_photo), _signed);
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.toString(), req.headers['authorization'], req.followRedirects],
          <Object?>['GET', 'https://mokawlon.test$_photo', 'Bearer acc', false]);
    });

    test('THE BEARER GOES ONLY TO THIS API: an absolute address, or a path outside /api/v1/, is refused before anything is sent', () async {
      final _Server s = _Server((_) => _redirect());
      await expectLater(s.client.location(_signed), throwsA(isA<ArgumentError>()));
      await expectLater(s.client.location('https://elsewhere.test/api/v1/x'), throwsA(isA<ArgumentError>()));
      await expectLater(s.client.location('/uploads/x'), throwsA(isA<ArgumentError>()));
      expect(s.requests, isEmpty);
    });

    test('A REFUSAL is the API\'s, by name; a 200 that redirects nowhere is not an address', () async {
      await expectLater(_Server((_) => _refusal(404, 'not_found')).client.location(_photo),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
      await expectLater(_Server((_) => _refusal(503, 'not_configured')).client.location(_photo),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_configured')));
      await expectLater(_Server((_) => http.Response('{}', 200, headers: _json)).client.location(_photo),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'network')));
      await expectLater(_Server((_) => http.Response('', 302)).client.location(_photo),
          throwsA(isA<ApiException>()), reason: 'a redirect with no target is not an address');
      await expectLater(_Server((_) => http.Response('{}', 201, headers: <String, String>{..._json, 'location': _signed})).client.location(_photo),
          throwsA(isA<ApiException>()), reason: 'only a redirect names an address — a Location on anything else is not one');
    });

    test('ONE EXCHANGE: a token the API no longer takes refreshes once, and the read is asked again with the new one', () async {
      int reads = 0;
      final _Server s = _Server((http.Request req) {
        if (req.url.path.endsWith('/auth/refresh')) {
          return http.Response(jsonEncode(<String, dynamic>{'accountId': 'a', 'accessToken': 'acc-new', 'accessExpiresIn': 900,
              'refreshToken': 'ref-new', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'}), 200, headers: _json);
        }
        reads++;
        return reads == 1 ? _refusal(401, 'token_expired') : _redirect();
      });
      expect(await s.client.location(_photo), _signed);
      expect(s.requests.map((http.Request r) => '${r.url.path} ${r.headers['authorization'] ?? ''}').toList(),
          <String>['$_photo Bearer acc', '/api/v1/auth/refresh ', '$_photo Bearer acc-new']);
    });
  });

  group('SignedReads — what the strip is given', () {
    test('A PICTURE FROM FIREBASE is used as it is, and nothing is asked', () async {
      final _Server s = _Server((_) => _redirect());
      const String legacy = 'https://firebasestorage.googleapis.com/v0/b/x/o/images%2Fa.jpg?alt=media';
      expect(await SignedReads(s.client).resolve(legacy), legacy);
      expect(s.requests, isEmpty);
    });

    test('A PRIVATE ADDRESS is resolved, KEPT inside the signature\'s life, and asked again once that has passed', () async {
      DateTime now = DateTime.utc(2026, 9, 28, 10);
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = SignedReads(s.client, clock: () => now);
      expect(await reads.resolve(_photo), '$_signed&n=1');
      now = now.add(const Duration(minutes: 3, seconds: 59));
      expect(await reads.resolve(_photo), '$_signed&n=1', reason: 'still inside the four minutes kept');
      now = now.add(const Duration(seconds: 1));
      expect(await reads.resolve(_photo), '$_signed&n=2', reason: 'at four minutes it is asked again, inside the server\'s five');
      expect(s.requests.length, 2);
    });

    test('ALL OF A MILESTONE\'S PHOTOGRAPHS, in order; one the API refuses is a placeholder, never dropped', () async {
      const String refused = '/api/v1/requests/r/plan/stages/s/photos/2';
      const String legacy = 'https://files.mokawlon.test/public/images/b.webp';
      final _Server s = _Server((http.Request req) => req.url.path == refused ? _refusal(404, 'not_found') : _redirect());
      expect(await SignedReads(s.client).resolveAll(<String>[_photo, refused, legacy]), <String>[_signed, '', legacy]);
    });

    test('WHICH ADDRESSES ARE PRIVATE: the API\'s own paths, and nothing else', () {
      expect(<bool>[SignedReads.isPrivate(_photo), SignedReads.isPrivate(_signed), SignedReads.isPrivate('https://mokawlon.test/api/v1/x')],
          <bool>[true, false, false]);
    });
  });

  group('the stage tile — what the evidence strip is handed', () {
    Future<List<String>> strip(WidgetTester tester, List<String> photos, SignedReads reads) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                child: StageTile(
                  index: 0, isCustomer: true, isContractor: false, busy: false, onAdvance: (_) {}, reads: reads,
                  stage: ProjectStage(id: 's1', title: 'الأساسات', amount: 1000, status: StageStatus.submitted, photos: photos),
                ),
              ),
            ),
          ),
        ),
      ));
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
      return <String>[for (final RemoteImage image in tester.widgetList<RemoteImage>(find.byType(RemoteImage))) image.url];
    }

    testWidgets('AN API MILESTONE\'S EVIDENCE reaches the strip RESOLVED — the signed address, never the API\'s path; a Firebase picture beside it as it is', (WidgetTester tester) async {
      const String legacy = 'https://files.mokawlon.test/public/images/b.webp';
      final _Server s = _Server((_) => _redirect());
      expect(await strip(tester, <String>[_photo, legacy], SignedReads(s.client)), <String>[_signed, legacy]);
      expect(s.requests.length, 1);
    });

    testWidgets('ONE THE API REFUSES stays in the strip as the placeholder — the count is the record\'s', (WidgetTester tester) async {
      final _Server s = _Server((_) => _refusal(404, 'not_found'));
      expect(await strip(tester, <String>[_photo, '${_photo}0'], SignedReads(s.client)), <String>['', '']);
    });

    testWidgets('A MILESTONE THAT GAINS A PHOTOGRAPH is resolved again — the same tile, a longer list', (WidgetTester tester) async {
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = SignedReads(s.client);
      expect(await strip(tester, <String>[_photo], reads), <String>['$_signed&n=1']);
      const String second = '/api/v1/requests/r/plan/stages/s/photos/2';
      expect(await strip(tester, <String>[_photo, second], reads), <String>['$_signed&n=1', '$_signed&n=2'],
          reason: 'the first is still kept; the new one is asked');
    });

    testWidgets('THE CONTROL — a Firestore milestone\'s photographs go straight to the strip, and nothing is asked', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      expect(await strip(tester, <String>['https://x/1.webp', 'https://x/2.webp'], SignedReads(s.client)), <String>['https://x/1.webp', 'https://x/2.webp']);
      expect(s.requests, isEmpty);
    });
  });
}
