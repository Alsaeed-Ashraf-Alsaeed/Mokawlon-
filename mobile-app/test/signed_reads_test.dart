// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A milestone's evidence photograph on the API (E-3a). E1 gives the API's own address for it; a
// party's signed read answers 302 to a short-lived signed address on the store. The redirect is
// READ, never followed — the store's address carries its own authority and is fetched without the
// bearer — and the bearer only ever goes to this API: an address a response named is never sent
// it. The read shares the client's one exchange, so a lapsed token refreshes as every read does.
// A resolution is kept inside the signature's life and not past it; a picture from Firebase is
// used as it is. The strip draws a private photograph from the API's own address
// (`PrivateImage`): signed only when the picture loads, fetched from the store with no bearer,
// and cached under the account and that address — so a page left open fetches nothing again.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cached_network_image/cached_network_image.dart';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/images/private_image.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/project_plan/plan_widgets.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

const String _photo = '/api/v1/requests/01a0c1d2-0000-7000-8000-00000000ee95/plan/stages/01a0c1d2-0000-7000-8000-00000000aa95/photos/1';

/// The same milestone's photograph number [n], as E1 writes it.
String _photoN(int n) => _photo.replaceFirst(RegExp(r'/photos/1$'), '/photos/$n');
const String _signed = 'https://files.mokawlon.test/evidence/x.webp?X-Amz-Signature=abc';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

/// A 1x1 PNG, so a picture really decodes and lands in the image cache.
final Uint8List _png = Uint8List.fromList(<int>[
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
]);

class _Server {
  _Server(this.answer, {Tokens? tokens})
      : store = MemoryTokenStore(tokens ??
            Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027)));
  final http.Response Function(http.Request req) answer;
  final MemoryTokenStore store;
  final List<http.Request> requests = <http.Request>[];

  /// What the store is asked for, and how it answers: a signed address's bytes.
  final List<http.Request> downloads = <http.Request>[];
  FutureOr<http.Response> Function(http.Request req) storeAnswer =
      (_) => http.Response.bytes(_png, 200, headers: <String, String>{'content-type': 'image/png'});
  late final MockClient storeClient = MockClient((http.Request req) async {
    downloads.add(req);
    return storeAnswer(req);
  });

  /// The deadline is passed only when a test gives one, so every other test runs under the one
  /// production uses — the constructor's own (finder, E-3a fix 3's LOW D).
  SignedReads reads({DateTime Function()? clock, Duration? stall}) => stall == null
      ? SignedReads(client, clock: clock, store: storeClient)
      : SignedReads(client, clock: clock, stall: stall, store: storeClient);

  /// The signed reads asked of the API — its photo route, not a refresh.
  int get signings => requests.where((http.Request r) => r.url.path.contains('/photos/')).length;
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

    test('ONLY A SIGNED READ\'S SHAPE GETS THE BEARER: dot segments plain, percent-encoded or double-encoded, a backslash, a `./`, another route of this API, a seventh photograph — each refused before anything is sent (finder, E-3a LOW 1 and the fix\'s NOTE B)', () async {
      final _Server s = _Server((_) => _redirect());
      for (final String crafted in <String>[
        '/api/v1/../../admin', '/api/v1/%2e%2e/%2e%2e/admin', '/api/v1/%2E%2E/x', '/api/v1/\\..\\..\\admin', '/api/v1/./x', '/api/v1/a/../b',
        '/api/v1/%252e%252e/admin', '$_photo/../../../../me', '/api/v1/me', _photoN(7), _photoN(0), '${_photo}0', '$_photo?x=1',
      ]) {
        await expectLater(s.client.location(crafted), throwsA(isA<ArgumentError>()), reason: crafted);
        expect(SignedReads.isPrivate(crafted), isFalse, reason: '$crafted is not one of the API\'s private addresses');
      }
      expect(s.requests, isEmpty);
      expect(await s.client.location(_photo), _signed, reason: 'CONTROL: the address E1 gives still goes');
    });

    test('A VERIFICATION DOCUMENT (P6, V3) is a signed read for its ordinals 1–50 alone — not the request it belongs to, its verdict, another ordinal, or an account that is no id', () async {
      const String doc = '/api/v1/admin/verification/01a0c1d2-0000-7000-8000-00000000cd01/document';
      for (final int n in <int>[1, 9, 10, 19, 49, 50]) {
        expect(SignedReads.isPrivate('$doc/$n'), isTrue, reason: '$n');
      }
      final _Server s = _Server((_) => _redirect());
      for (final String crafted in <String>[
        '$doc/0', '$doc/51', '$doc/05', '$doc/100', '$doc/-1', '$doc/1/x', '$doc/1?x=1', '$doc/', doc,
        '/api/v1/admin/verification/01a0c1d2-0000-7000-8000-00000000cd01',
        '/api/v1/admin/verification/01a0c1d2-0000-7000-8000-00000000cd01/decision',
        '/api/v1/admin/verification/me/document/1', '/api/v1/admin/verification/../../me/document/1',
        '/api/v1/admin/complaints/01a0c1d2-0000-7000-8000-00000000cd01/evidence/1',
      ]) {
        await expectLater(s.client.location(crafted), throwsA(isA<ArgumentError>()), reason: crafted);
      }
      expect(s.requests, isEmpty);
      expect(await s.client.location('$doc/50'), _signed, reason: 'CONTROL: P6\'s own address goes');
    });

    test('A COMPLAINT\'S FILE (Q8\'s file door) is a signed read for a case number in the route\'s own pattern and its ordinals 1–5 alone — not the case, its decision, another ordinal, or a number in another shape', () async {
      const String file = '/api/v1/admin/complaints/MK-2026-000123/evidence';
      for (final String ok in <String>['$file/1', '$file/5', '/api/v1/admin/complaints/mk-2026-000123-AB12/evidence/3']) {
        expect(SignedReads.isPrivate(ok), isTrue, reason: ok);
      }
      final _Server s = _Server((_) => _redirect());
      for (final String crafted in <String>[
        '$file/0', '$file/6', '$file/05', '$file/1/x', '$file/1?x=1', '$file/', file,
        '/api/v1/admin/complaints/MK-2026-000123', '/api/v1/admin/complaints/MK-2026-000123/decision',
        '/api/v1/admin/complaints/MK-2026-00012/evidence/1', '/api/v1/admin/complaints/MK-2026-000123-AB1/evidence/1',
        '/api/v1/admin/complaints/M1-2026-000123/evidence/1', '/api/v1/admin/complaints/../../me/evidence/1',
        '/api/v1/admin/complaints/MK-2026-000123/../../../me/evidence/1', '/api/v1/complaints/MK-2026-000123/evidence/1',
      ]) {
        await expectLater(s.client.location(crafted), throwsA(isA<ArgumentError>()), reason: crafted);
      }
      expect(s.requests, isEmpty);
      expect(await s.client.location('$file/5'), _signed, reason: 'CONTROL: the file door\'s own address goes');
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

    test('KEPT PER ACCOUNT: an address one account resolved is asked again under another, and none is handed out once signed out (finder, E-3a note 4)', () async {
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = SignedReads(s.client);
      expect(await reads.resolve(_photo), '$_signed&n=1');
      await s.store.write(Tokens(accountId: 'b', accessToken: 'acc-b', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref-b',
          refreshValidUntil: DateTime.utc(2027)));
      expect(await reads.resolve(_photo), '$_signed&n=2', reason: 'another account asks for its own');
      expect(s.requests.last.headers['authorization'], 'Bearer acc-b');
      await s.store.clear();
      await expectLater(reads.resolve(_photo), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'unauthenticated')),
          reason: 'signed out: nothing kept is handed out, and nothing is sent');
      expect(s.requests, hasLength(2));
    });

    test('FETCH: a private picture\'s bytes come from where the API pointed, asked with NO bearer; a store that refuses is an error naming the API\'s address, never the signed one', () async {
      final _Server s = _Server((_) => _redirect());
      final SignedReads reads = s.reads();
      expect(await reads.fetch(_photo), _png);
      final http.Request get = s.downloads.single;
      expect(<Object?>[get.method, get.url.toString(), get.headers['authorization']], <Object?>['GET', _signed, null]);
      s.storeAnswer = (_) => http.Response('denied', 403);
      await expectLater(reads.fetch(_photoN(2)), throwsA(isA<StateError>().having((StateError e) => e.message, 'message',
          allOf(contains(_photoN(2)), contains('403'), isNot(contains('X-Amz-Signature'))))));
    });

    test('A STORE THAT GOES SILENT fails the fetch at the stall — before it answers, and partway through the picture — naming no address (finder, E-3a fix 2\'s LOW)', () async {
      final _Server s = _Server((_) => _redirect());
      const Duration stall = Duration(milliseconds: 50);
      final SignedReads silent = SignedReads(s.client, stall: stall, store: MockClient((_) => Completer<http.Response>().future));
      await expectLater(silent.fetch(_photo), throwsA(isA<TimeoutException>().having((TimeoutException e) => '$e', 'what it says', isNot(contains('X-Amz')))));
      final StreamController<List<int>> trickle = StreamController<List<int>>()..add(_png.sublist(0, 10));
      final SignedReads partway = SignedReads(s.client, stall: stall,
          store: MockClient.streaming((_, __) async => http.StreamedResponse(trickle.stream, 200)));
      await expectLater(partway.fetch(_photoN(2)), throwsA(isA<TimeoutException>()));
      await trickle.close();
      expect(await s.reads(stall: stall).fetch(_photo), _png, reason: 'CONTROL: a store that answers inside the stall is fetched');
    });

    test('THE ACCOUNT a picture is cached under: the one reads would carry now, and none once signed out', () async {
      final _Server s = _Server((_) => _redirect());
      final SignedReads reads = s.reads();
      expect(await reads.accountId(), 'a');
      await s.store.clear();
      expect(await reads.accountId(), '');
    });

    test('WHICH ADDRESSES ARE PRIVATE: the API\'s own paths, and nothing else', () {
      expect(<bool>[SignedReads.isPrivate(_photo), SignedReads.isPrivate(_photoN(6)), SignedReads.isPrivate(_signed),
          SignedReads.isPrivate('https://mokawlon.test/api/v1/x'), SignedReads.isPrivate('/api/v1/me')], <bool>[true, true, false, false, false]);
    });
  });

  group('the stage tile — a private photograph is signed when it loads, once', () {
    setUp(() => PaintingBinding.instance.imageCache
      ..clear()
      ..clearLiveImages());

    final String second = _photoN(2);
    const String legacy = 'https://files.mokawlon.test/public/images/b.webp';

    List<String> shown(WidgetTester tester) =>
        <String>[for (final RemoteImage image in tester.widgetList<RemoteImage>(find.byType(RemoteImage))) image.url];
    List<ImageProvider<Object>> providers(WidgetTester tester) => <ImageProvider<Object>>[
          for (final Image image in tester.widgetList<Image>(find.byType(Image)))
            image.image is ResizeImage ? (image.image as ResizeImage).imageProvider : image.image,
        ];
    // Off stage too: a third thumbnail lies past the strip's width, built in its cache extent.
    int decoded(WidgetTester tester) =>
        tester.widgetList<RawImage>(find.byType(RawImage, skipOffstage: false)).where((RawImage r) => r.image != null).length;

    Widget tile(List<String> photos, SignedReads reads) => ScreenUtilInit(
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
        );

    /// Lets every picture really load — the account read, the signing, the store's bytes and the
    /// decode run outside the fake clock — then draws what loaded.
    Future<void> settle(WidgetTester tester) async {
      for (int i = 0; i < 3; i++) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
        await tester.pump();
      }
    }

    Future<void> draw(WidgetTester tester, Widget w) async {
      await tester.pumpWidget(w);
      await settle(tester);
    }

    testWidgets('AN API MILESTONE\'S EVIDENCE reaches the strip as the record holds it — the API\'s own address, drawn by PrivateImage, never a signed one; a Firebase picture beside it as it is', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      final SignedReads reads = s.reads();
      await tester.pumpWidget(tile(<String>[_photo, legacy], reads));
      expect(shown(tester), <String>[_photo, legacy]);
      final List<ImageProvider<Object>> p = providers(tester);
      expect(p[0], isA<PrivateImage>().having((PrivateImage i) => i.address, 'address', _photo));
      expect(identical((p[0] as PrivateImage).reads, reads), isTrue, reason: 'the tile\'s resolver, not the app\'s');
      expect(p[1], isA<CachedNetworkImageProvider>());
    });

    testWidgets('DRAWN ONCE, NEVER FETCHED AGAIN: the page left open twenty minutes and drawn again — no new signing, no new download, and no picture blanked while it is drawn (finder, E-3a fix LOW A)', (WidgetTester tester) async {
      DateTime now = DateTime.utc(2026, 10, 2, 12);
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = s.reads(clock: () => now);
      await draw(tester, tile(<String>[_photo, second], reads));
      expect(<int>[s.signings, s.downloads.length, decoded(tester)], <int>[2, 2, 2]);
      now = now.add(const Duration(minutes: 20));
      await tester.pump(const Duration(minutes: 20));
      expect(<int>[s.signings, s.downloads.length, decoded(tester)], <int>[2, 2, 2], reason: 'left open: nothing runs on a clock');
      final List<ImageProvider<Object>> before = <ImageProvider<Object>>[for (final Image i in tester.widgetList<Image>(find.byType(Image))) i.image];
      await tester.pumpWidget(tile(<String>[_photo, second], reads));
      expect(decoded(tester), 2, reason: 'drawn again at once, from memory — not blanked to be fetched');
      // An Image resolves its picture again only when handed a provider not EQUAL to the last.
      // A rebuilt tile makes new providers; each must equal the one it replaces, or every rebuild
      // resolves again, and blanks the picture while the account is read from the keystore.
      final List<ImageProvider<Object>> after = <ImageProvider<Object>>[for (final Image i in tester.widgetList<Image>(find.byType(Image))) i.image];
      expect(after, before);
      expect(identical(after.first, before.first), isFalse, reason: 'CONTROL: the rebuild really made new providers');
      await settle(tester);
      expect(<int>[s.signings, s.downloads.length, decoded(tester)], <int>[2, 2, 2]);
    });

    testWidgets('A PICTURE THAT FIRST LOADS LATE is signed then, never handed a lapsed address: the full-screen viewer opened after five minutes (finder, E-3a LOW 2)', (WidgetTester tester) async {
      DateTime now = DateTime.utc(2026, 10, 2, 12);
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = s.reads(clock: () => now);
      await draw(tester, tile(<String>[_photo], reads));
      expect(s.downloads.map((http.Request r) => r.url.toString()).toList(), <String>['$_signed&n=1']);
      now = now.add(const Duration(minutes: 5));
      await tester.tap(find.byType(RemoteImage).first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      await settle(tester);
      expect(find.byType(SitePhotoViewer), findsOneWidget);
      expect(s.downloads.map((http.Request r) => r.url.toString()).toList(), <String>['$_signed&n=1', '$_signed&n=2'],
          reason: 'the viewer\'s full size is a new load, signed when it happens — not the four-minute-old address');
    });

    testWidgets('ONE THE API REFUSES draws the placeholder — the count is the record\'s, and the store is never asked', (WidgetTester tester) async {
      final _Server s = _Server((_) => _refusal(404, 'not_found'));
      await draw(tester, tile(<String>[_photo, second], s.reads()));
      expect(shown(tester), <String>[_photo, second]);
      expect(find.byIcon(Icons.image_not_supported_outlined), findsNWidgets(2));
      expect(s.downloads, isEmpty);
    });

    testWidgets('A MILESTONE THAT GAINS A PHOTOGRAPH: the new one is signed and fetched, the ones already drawn are not', (WidgetTester tester) async {
      // Two then three, so every thumbnail keeps its size: one photograph alone fills the card,
      // and a picture drawn at a new size is decoded from a new download.
      final String third = _photoN(3);
      int n = 0;
      final _Server s = _Server((_) => _redirect('$_signed&n=${++n}'));
      final SignedReads reads = s.reads();
      await draw(tester, tile(<String>[_photo, second], reads));
      expect(<int>[s.signings, s.downloads.length], <int>[2, 2]);
      await draw(tester, tile(<String>[_photo, second, third], reads));
      expect(<int>[s.signings, s.downloads.length, decoded(tester)], <int>[3, 3, 3]);
      expect(s.requests.last.url.path, third);
    });

    testWidgets('PER ACCOUNT, in the image cache too: another account\'s page loads the picture again with its own token; signed out, it is the placeholder and nothing is sent (finder, E-3a note 4)', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      final SignedReads reads = s.reads();
      await draw(tester, tile(<String>[_photo], reads));
      expect(<int>[s.signings, s.downloads.length], <int>[1, 1]);
      await s.store.write(Tokens(accountId: 'b', accessToken: 'acc-b', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref-b',
          refreshValidUntil: DateTime.utc(2027)));
      await tester.pumpWidget(const SizedBox.shrink());
      await draw(tester, tile(<String>[_photo], reads));
      expect(<Object?>[s.signings, s.downloads.length, s.requests.last.headers['authorization']], <Object?>[2, 2, 'Bearer acc-b'],
          reason: 'what account a drew is not drawn for account b');
      await s.store.clear();
      await tester.pumpWidget(const SizedBox.shrink());
      await draw(tester, tile(<String>[_photo], reads));
      expect(<int>[s.signings, s.downloads.length], <int>[2, 2], reason: 'signed out: nothing is sent');
      expect(find.byIcon(Icons.image_not_supported_outlined), findsOneWidget, reason: 'and nothing kept is drawn');
    });

    testWidgets('A STALLED FETCH IS NOT EVERY LATER DRAW\'S: the store goes silent, the picture fails at the stall and draws the placeholder, and the page drawn again asks the store again (finder, E-3a fix 2\'s LOW)', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      s.storeAnswer = (_) => Completer<http.Response>().future;
      final SignedReads reads = s.reads();
      await tester.pumpWidget(tile(<String>[_photo], reads));
      for (int i = 0; i < 5; i++) {
        await tester.pump();
      }
      expect(s.downloads, hasLength(1), reason: 'the store was asked, and is silent');
      await tester.pump(const Duration(seconds: 21));
      await tester.pump();
      expect(find.byIcon(Icons.image_not_supported_outlined), findsOneWidget, reason: 'given up at the stall: the placeholder, not a skeleton for the session');
      s.storeAnswer = (_) => http.Response.bytes(_png, 200, headers: <String, String>{'content-type': 'image/png'});
      await tester.pumpWidget(const SizedBox.shrink());
      await draw(tester, tile(<String>[_photo], reads));
      expect(<int>[s.downloads.length, decoded(tester)], <int>[2, 1], reason: 'the failed load left the cache: the next draw asked again, and drew');
    });

    testWidgets('…AND DRAWN WITHOUT A WRAPPER: a PrivateImage whose load failed takes itself out of the cache, so an Image drawn straight from it asks again (finder, E-3a fix 3\'s LOW E)', (WidgetTester tester) async {
      // RemoteImage wraps a picture in a ResizeImage only for a finite box, and a ResizeImage evicts
      // its own failed key. Drawn straight, the provider must do it itself.
      final _Server s = _Server((_) => _redirect());
      s.storeAnswer = (_) => Completer<http.Response>().future;
      final SignedReads reads = s.reads();
      // An errorBuilder, as RemoteImage has: without one the failure is reported as the test's own.
      Widget bare() => MaterialApp(home: Image(image: PrivateImage(_photo, reads: reads), errorBuilder: (_, __, ___) => const SizedBox.shrink()));
      await tester.pumpWidget(bare());
      for (int i = 0; i < 5; i++) {
        await tester.pump();
      }
      expect(s.downloads, hasLength(1), reason: 'the store was asked, and is silent');
      await tester.pump(const Duration(seconds: 21));
      await tester.pump();
      s.storeAnswer = (_) => http.Response.bytes(_png, 200, headers: <String, String>{'content-type': 'image/png'});
      await tester.pumpWidget(const SizedBox.shrink());
      await draw(tester, bare());
      expect(s.downloads, hasLength(2), reason: 'the failed load stayed in the cache: the next draw got the old error and never asked');
    });

    testWidgets('…WHATEVER MADE IT FAIL: a store that answers 200 with something that is not a picture (a captive portal\'s page) fails the load, and the next draw asks again (finder, E-3a fix 4\'s LOW F)', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      s.storeAnswer = (_) => http.Response('<html>log in to the Wi-Fi</html>', 200, headers: <String, String>{'content-type': 'text/html'});
      final SignedReads reads = s.reads();
      Widget bare() => MaterialApp(home: Image(image: PrivateImage(_photo, reads: reads), errorBuilder: (_, __, ___) => const SizedBox.shrink()));
      await draw(tester, bare());
      expect(s.downloads, hasLength(1), reason: 'the store was asked, and answered a page that is not a picture');
      s.storeAnswer = (_) => http.Response.bytes(_png, 200, headers: <String, String>{'content-type': 'image/png'});
      await tester.pumpWidget(const SizedBox.shrink());
      await draw(tester, bare());
      expect(s.downloads, hasLength(2), reason: 'a load that failed for a reason other than the stall stayed in the cache');
    });

    testWidgets('THE CONTROL — a Firestore milestone\'s photographs are drawn as they are, and nothing is asked', (WidgetTester tester) async {
      final _Server s = _Server((_) => _redirect());
      await tester.pumpWidget(tile(<String>['https://x/1.webp', 'https://x/2.webp'], s.reads()));
      expect(shown(tester), <String>['https://x/1.webp', 'https://x/2.webp']);
      expect(providers(tester).every((ImageProvider<Object> p) => p is CachedNetworkImageProvider), isTrue);
      expect(<int>[s.signings, s.downloads.length], <int>[0, 0]);
    });
  });

  group('a signed store address is never kept on disk (finder, E-3a LOW 3)', () {
    const String sigV4 = 'https://files.mokawlon.test/stages/a/e.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Date=20261001T120000Z'
        '&X-Amz-Expires=300&X-Amz-SignedHeaders=host&X-Amz-Signature=abc';
    const String public = 'https://files.mokawlon.test/public/images/b.webp';

    test('WHICH ADDRESSES ARE SIGNED: a SigV4 store address, as the API signs one; not a public picture, not the API\'s own path', () {
      expect(<bool>[isSignedAddress(sigV4), isSignedAddress(public), isSignedAddress(_photo)], <bool>[true, false, false]);
    });

    testWidgets('A SIGNED ADDRESS IS FETCHED INTO MEMORY ONLY; a public picture goes through the disk cache (the control)', (WidgetTester tester) async {
      Future<ImageProvider<Object>> provider(String url) async {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(MaterialApp(home: Center(child: RemoteImage(url: url, width: 120, height: 90))));
        final ImageProvider<Object> p = tester.widgetList<Image>(find.byType(Image)).first.image;
        return p is ResizeImage ? p.imageProvider : p;
      }
      expect(await provider(sigV4), isA<NetworkImage>());
      expect(await provider(public), isA<CachedNetworkImageProvider>());
    });
  });
}
