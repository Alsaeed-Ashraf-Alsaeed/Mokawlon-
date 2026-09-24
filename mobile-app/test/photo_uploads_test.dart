// A picked public image in an API build (H4c): the ladder's bytes through U1 → the PUTs → U2,
// the upload id back beside the address — and what U1 would refuse, refused before a byte goes.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/uploads_api.dart';
import 'package:real_state/data/images/image_variants.dart';
import 'package:real_state/data/images/photo_ladder.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';

const String _id = '01a0c1d2-0000-7000-8000-000000000009';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

/// A ladder the test decides, written to real files so the uploader reads real bytes.
class _Ladder implements PhotoCompressor {
  _Ladder(this.dir, {this.type = 'image/webp', this.fullBytes = 50, this.sized = true, this.animated = false});
  final Directory dir;
  final String type;
  final int fullBytes;
  final bool sized;
  final bool animated;
  int calls = 0;

  File _file(String name, int n) => File('${dir.path}/$name')..writeAsBytesSync(Uint8List(n));

  @override
  Future<LadderedPhoto> ladder(File source, {required String workTag}) async {
    calls++;
    final String ext = type.split('/').last;
    return LadderedPhoto(
      full: CompressedImage(_file('$workTag-full.$ext', fullBytes), ext, type),
      smaller: sized
          ? <ImageVariant, CompressedImage>{
              ImageVariants.medium: CompressedImage(_file('$workTag-m.$ext', 20), ext, type),
              ImageVariants.small: CompressedImage(_file('$workTag-s.$ext', 7), ext, type),
            }
          : const <ImageVariant, CompressedImage>{},
      animated: animated,
    );
  }

  @override
  Future<CompressedImage> fullOnly(File source, {required String workTag}) => throw UnimplementedError();
}

class _Rig {
  _Rig(Directory dir, {String type = 'image/webp', int fullBytes = 50, bool sized = true, bool animated = false})
      : ladder = _Ladder(dir, type: type, fullBytes: fullBytes, sized: sized, animated: animated);
  final _Ladder ladder;
  final List<http.Request> api = <http.Request>[];
  final List<http.Request> puts = <http.Request>[];

  late final ApiPhotoUploads uploads = ApiPhotoUploads(
    UploadsApi(
      ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async {
          api.add(req);
          if (req.url.path.endsWith('/uploads/sign')) {
            final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
            Map<String, dynamic> put(String key) =>
                <String, dynamic>{'url': 'https://store.test/$key?sig=x', 'headers': <String, dynamic>{'content-type': body['contentType']}};
            return http.Response(jsonEncode(<String, dynamic>{
              'id': _id, 'upload': put('incoming/u/$_id.webp'),
              if (body['rungs'] != null) 'rungs': <String, dynamic>{'medium': put('incoming/u/${_id}_m.webp'), 'small': put('incoming/u/${_id}_s.webp')},
            }), 200, headers: _json);
          }
          return http.Response(jsonEncode(<String, dynamic>{'done': true, 'url': 'https://files.mokawlon.com/public/images/t2_$_id.webp'}), 200, headers: _json);
        }),
      ),
      store: MockClient((http.Request req) async { puts.add(req); return http.Response('', 200); }),
    ),
    compressor: ladder,
  );
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  late Directory dir;
  setUp(() => dir = Directory.systemTemp.createTempSync('photo_uploads_test'));
  tearDown(() => dir.deleteSync(recursive: true));
  File picked() => File('${dir.path}/picked.jpg')..writeAsBytesSync(Uint8List(100));

  test('the whole ladder: U1 asked for the photo and its two sizes in the ladder\'s type, the three PUTs carry exactly the ladder\'s bytes, and the upload id comes back beside the address', () async {
    final _Rig r = _Rig(dir);
    final PickedPhoto p = await r.uploads.uploadPublicImage(picked());
    expect(p.uploadId, _id);
    expect(p.url, 'https://files.mokawlon.com/public/images/t2_$_id.webp');
    expect(jsonDecode(r.api.first.body), <String, dynamic>{
      'kind': 'public_image', 'contentType': 'image/webp', 'bytes': 50, 'rungs': <String, dynamic>{'medium': 20, 'small': 7}});
    expect(<int>[for (final http.Request put in r.puts) put.bodyBytes.length]..sort(), <int>[7, 20, 50]);
    expect(r.ladder.calls, 1, reason: 'compressed once, not per store call');
  });

  test('a ladder that did not complete sends the full size alone, and asks for no sizes', () async {
    final _Rig r = _Rig(dir, sized: false, type: 'image/jpeg');
    await r.uploads.uploadPublicImage(picked());
    final Map<String, dynamic> sign = jsonDecode(r.api.first.body) as Map<String, dynamic>;
    expect(sign.containsKey('rungs'), isFalse);
    expect(sign['contentType'], 'image/jpeg');
    expect(r.puts.length, 1);
  });

  test('what U1 would refuse is refused first, by its own code, and nothing is sent: an animated GIF, an original the platform could not re-encode, a photo past the ceiling', () async {
    for (final _Rig r in <_Rig>[
      _Rig(dir, type: 'image/gif', sized: false, animated: true),
      _Rig(dir, type: 'image/heic', sized: false),
    ]) {
      await expectLater(r.uploads.uploadPublicImage(picked()), _code('unsupported_type'));
      expect(r.api, isEmpty);
      expect(r.puts, isEmpty);
    }
    final _Rig big = _Rig(dir, fullBytes: kApiPhotoMaxBytes + 1);
    await expectLater(big.uploads.uploadPublicImage(picked()), _code('upload_too_large'));
    expect(big.api, isEmpty);
    // The ceiling itself is allowed: U1's own bound is inclusive.
    final _Rig edge = _Rig(dir, fullBytes: kApiPhotoMaxBytes);
    expect((await edge.uploads.uploadPublicImage(picked())).uploadId, _id);
  });

  test('the types the uploader lets through are the ones U1 signs for a public image', () {
    expect(kApiPhotoTypes, <String>{'image/webp', 'image/jpeg', 'image/png'});
  });

  test('a Firebase build answers the address alone — no upload id to send', () async {
    final PickedPhoto p = await FirebasePhotoUploads(_Storage()).uploadPublicImage(picked());
    expect(p.url, 'https://firebasestorage.test/o/images%2Fx.webp');
    expect(p.uploadId, isNull);
  });
}

class _Storage extends Storage {
  @override
  Future<String> uploadImage(File file, String name) async => 'https://firebasestorage.test/o/images%2Fx.webp';
}
