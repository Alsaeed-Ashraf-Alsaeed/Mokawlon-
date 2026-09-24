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
/// Each rung is filled with its own byte, so a PUT carrying the wrong rung's bytes at the right
/// length is caught — lengths alone let a swapped-rung mutant through (mokawlon-c8).
const int kFullFill = 0x11, kMediumFill = 0x22, kSmallFill = 0x33;

class _Ladder implements PhotoCompressor {
  _Ladder(this.dir, {this.type = 'image/webp', this.fullBytes = 50, this.sized = true, this.animated = false, this.reencoded = true});
  final Directory dir;
  final String type;
  final int fullBytes;
  final bool sized;
  final bool animated;
  /// False when the "full" file is the pick untouched — what the platform hands
  /// back when it could not re-encode.
  final bool reencoded;
  int calls = 0;

  File _file(String name, int n, int fill) => File('${dir.path}/$name')..writeAsBytesSync(Uint8List(n)..fillRange(0, n, fill));

  @override
  Future<LadderedPhoto> ladder(File source, {required String workTag}) async {
    calls++;
    final String ext = type.split('/').last;
    return LadderedPhoto(
      full: CompressedImage(_file('$workTag-full.$ext', fullBytes, kFullFill), ext, type),
      smaller: sized
          ? <ImageVariant, CompressedImage>{
              ImageVariants.medium: CompressedImage(_file('$workTag-m.$ext', 20, kMediumFill), ext, type),
              ImageVariants.small: CompressedImage(_file('$workTag-s.$ext', 7, kSmallFill), ext, type),
            }
          : const <ImageVariant, CompressedImage>{},
      animated: animated,
      reencoded: reencoded,
    );
  }

  @override
  Future<CompressedImage> fullOnly(File source, {required String workTag}) => throw UnimplementedError();
}

class _Rig {
  _Rig(Directory dir, {String type = 'image/webp', int fullBytes = 50, bool sized = true, bool animated = false, bool reencoded = true})
      : ladder = _Ladder(dir, type: type, fullBytes: fullBytes, sized: sized, animated: animated, reencoded: reencoded);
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
    // Each PUT carries ITS rung's bytes — the URL says which rung, the body says which bytes.
    expect(r.puts.length, 3);
    for (final http.Request put in r.puts) {
      final String key = put.url.path;
      final (int n, int fill) = key.endsWith('_m.webp') ? (20, kMediumFill) : key.endsWith('_s.webp') ? (7, kSmallFill) : (50, kFullFill);
      expect(put.bodyBytes, Uint8List(n)..fillRange(0, n, fill), reason: 'the PUT to $key carried another rung\'s bytes');
    }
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

  test('what U1 would refuse is refused first, by its own code, and nothing is sent: an animated GIF, an original the platform could not re-encode — whatever type its extension claims — and a photo past the ceiling', () async {
    for (final _Rig r in <_Rig>[
      _Rig(dir, type: 'image/gif', sized: false, animated: true, reencoded: false),
      _Rig(dir, type: 'image/heic', sized: false, reencoded: false),
      // THE ORIGINAL, under a type U1 would sign: a camera JPEG the platform could not re-encode
      // still carries its coordinates, and the type check alone would have let it go (H4c-1 F1).
      _Rig(dir, type: 'image/jpeg', sized: false, reencoded: false),
      _Rig(dir, type: 'image/png', sized: false, reencoded: false),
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
