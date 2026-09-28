// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A milestone's evidence photograph on an API build (E-3b-1): a PRIVATE upload — U1's
// `stage_evidence`, one size, U2 naming no address — so it comes back as an upload id, and the
// picker draws the phone's own file. The original never goes, as for a public image; a Firebase
// build keeps what it has always done; the cubit's evidence seam routes by the build's store.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/uploads_api.dart';
import 'package:real_state/data/images/photo_ladder.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _id = '01a0c1d2-0000-7000-8000-00000000ab01';

/// The full size the test decides, written to a real file; [asIs] hands back the pick itself —
/// what the platform does when it cannot re-encode.
class _Full implements PhotoCompressor {
  _Full(this.dir, {this.type = 'image/webp', this.bytes = 40, this.asIs = false});
  final Directory dir;
  final String type;
  final int bytes;
  final bool asIs;
  int calls = 0;
  @override
  Future<CompressedImage> fullOnly(File source, {required String workTag}) async {
    calls++;
    final String ext = type.split('/').last;
    if (asIs) return CompressedImage(source, ext, type);
    return CompressedImage(File('${dir.path}/$workTag-full.$ext')..writeAsBytesSync(Uint8List(bytes)..fillRange(0, bytes, 0x5a)), ext, type);
  }

  @override
  Future<LadderedPhoto> ladder(File source, {required String workTag}) => throw UnimplementedError('evidence is one size');
}

class _Rig {
  _Rig(Directory dir, {String type = 'image/webp', int bytes = 40, bool asIs = false, Map<String, dynamic>? done, String? signRefusal})
      : full = _Full(dir, type: type, bytes: bytes, asIs: asIs),
        _done = done ?? <String, dynamic>{'done': true, 'url': null},
        _signRefusal = signRefusal;
  final _Full full;
  final Map<String, dynamic> _done;
  final String? _signRefusal;
  final List<http.Request> api = <http.Request>[];
  final List<http.Request> puts = <http.Request>[];

  late final UploadsApi uploadsApi = UploadsApi(
    ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        api.add(req);
        if (req.url.path.endsWith('/uploads/sign')) {
          if (_signRefusal != null) {
            return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': _signRefusal}}), 429, headers: _json);
          }
          final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(jsonEncode(<String, dynamic>{
            'id': _id,
            'upload': <String, dynamic>{'url': 'https://store.test/private/evidence/$_id?sig=x', 'headers': <String, dynamic>{'content-type': body['contentType']}},
          }), 200, headers: _json);
        }
        return http.Response(jsonEncode(_done), 200, headers: _json);
      }),
    ),
    store: MockClient((http.Request req) async {
      puts.add(req);
      return http.Response('', 200);
    }),
  );
  late final ApiPhotoUploads uploads = ApiPhotoUploads(uploadsApi, compressor: full);
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

class _Storage extends Storage {
  @override
  Future<String> uploadImage(File file, String name) async => 'https://firebasestorage.test/o/images%2Fe.webp';
}

class _Uploads implements PhotoUploads {
  final List<String> calls = <String>[];
  @override
  Future<PickedPhoto> uploadPublicImage(File file) async {
    calls.add('public');
    return const PickedPhoto(url: 'https://x/p.webp');
  }

  @override
  Future<PickedPhoto> uploadEvidence(File file) async {
    calls.add('evidence');
    return PickedPhoto(url: '', uploadId: _id, preview: file.path);
  }
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late Directory dir;
  setUp(() => dir = Directory.systemTemp.createTempSync('evidence_uploads_test'));
  tearDown(() => dir.deleteSync(recursive: true));
  File picked() => File('${dir.path}/picked.jpg')..writeAsBytesSync(Uint8List(100));

  test('THE PRIVATE KIND, one size: U1 asked for stage_evidence with the bytes and no sizes, one PUT with exactly those bytes and no bearer, U2 completed — an upload id and no address', () async {
    final _Rig r = _Rig(dir);
    final File pick = picked();
    final PickedPhoto p = await r.uploads.uploadEvidence(pick);
    expect(<Object?>[p.uploadId, p.url, p.preview], <Object?>[_id, '', pick.path]);
    expect(jsonDecode(r.api.first.body), <String, dynamic>{'kind': 'stage_evidence', 'contentType': 'image/webp', 'bytes': 40});
    expect(r.api.first.headers['authorization'], 'Bearer acc');
    expect(r.api.last.url.path, '/api/v1/uploads/$_id/complete');
    final http.Request put = r.puts.single;
    expect(<Object?>[put.url.path, put.bodyBytes, put.headers['authorization']],
        <Object?>['/private/evidence/$_id', Uint8List(40)..fillRange(0, 40, 0x5a), null]);
    expect(r.full.calls, 1);
  });

  test('THE ORIGINAL NEVER GOES — a pick the platform could not re-encode, whatever its type claims — nor a type U1 does not sign, nor a photo past the ceiling; nothing is sent', () async {
    for (final _Rig r in <_Rig>[_Rig(dir, type: 'image/jpeg', asIs: true), _Rig(dir, type: 'image/heic')]) {
      await expectLater(r.uploads.uploadEvidence(picked()), _code('unsupported_type'));
      expect(<Object>[r.api, r.puts], <Object>[<http.Request>[], <http.Request>[]]);
    }
    final _Rig big = _Rig(dir, bytes: kApiPhotoMaxBytes + 1);
    await expectLater(big.uploads.uploadEvidence(picked()), _code('upload_too_large'));
    expect(big.api, isEmpty);
    final _Rig edge = _Rig(dir, bytes: kApiPhotoMaxBytes);
    expect((await edge.uploads.uploadEvidence(picked())).uploadId, _id, reason: 'the ceiling itself is allowed');
  });

  test('AN UPLOAD NOT COMPLETED is a failure; U1\'s day cap is the upload\'s own sentence, not the sign-in code\'s', () async {
    await expectLater(_Rig(dir, done: <String, dynamic>{'done': false}).uploads.uploadEvidence(picked()), _code('upload_failed'));
    await expectLater(_Rig(dir, signRefusal: 'daily_limit').uploads.uploadEvidence(picked()), _code('upload_daily_limit'));
  });

  test('A FIREBASE BUILD keeps what it has always done: evidence is a public image, by address', () async {
    final PickedPhoto p = await FirebasePhotoUploads(_Storage()).uploadEvidence(picked());
    expect(<Object?>[p.url, p.uploadId, p.preview], <Object?>['https://firebasestorage.test/o/images%2Fe.webp', null, null]);
  });

  test('THE CUBIT\'S EVIDENCE SEAM goes to the build\'s store as evidence — never the public uploader', () async {
    final _Uploads uploads = _Uploads();
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())..photoUploads = uploads;
    final PickedPhoto p = await cubit.uploadStagePhoto(picked());
    expect(<Object?>[uploads.calls, p.uploadId], <Object?>[<String>['evidence'], _id]);
  });

  group('the picker, drawing a photo nobody else can fetch', () {
    Future<void> pump(WidgetTester tester, List<PickedPhoto> photos) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Scaffold(
              body: SitePhotoPicker(upload: (File f) async => const PickedPhoto(url: ''), photos: photos, onChanged: (_) {}),
            ),
          ),
        ));

    testWidgets('A PRIVATE UPLOAD is drawn from the phone\'s own file, and opens no viewer that could not fetch it', (WidgetTester tester) async {
      final File pick = picked();
      await pump(tester, <PickedPhoto>[PickedPhoto(url: '', uploadId: _id, preview: pick.path)]);
      final Image image = tester.widget<Image>(find.byType(Image).first);
      expect(image.image, isA<FileImage>());
      expect((image.image as FileImage).file.path, pick.path);
      expect(find.byType(RemoteImage), findsNothing);
      await tester.tap(find.byType(Image).first);
      // As many frames as the control needs to find the viewer it opens — fewer, and "no viewer"
      // would be true of an opened one still on its way in.
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(SitePhotoViewer), findsNothing);
    });

    testWidgets('THE CONTROL — a photo with an address is fetched by it, and opens the viewer', (WidgetTester tester) async {
      await pump(tester, const <PickedPhoto>[PickedPhoto(url: 'https://x/1.webp')]);
      expect(find.byType(RemoteImage), findsOneWidget);
      await tester.tap(find.byType(RemoteImage));
      // Fixed pumps: the image's shimmer never settles.
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(SitePhotoViewer), findsOneWidget);
    });
  });
}
