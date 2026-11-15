// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «اطلب هذا»: an idea's photograph, held by its address, is uploaded again as the customer's own at
// publish (the owner, 15 Nov 2026: «do a»). The copy fetches the address and hands the bytes to the
// same upload a picked photograph takes.
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/photo_copy.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

/// The cubit's store of public pictures: records which door each file came through.
class _Uploads implements PhotoUploads {
  final List<String> doors = <String>[];
  List<int>? bytes;

  @override
  Future<PickedPhoto> uploadPublicImage(File file) async {
    doors.add('public');
    bytes = await file.readAsBytes();
    return const PickedPhoto(url: 'https://store.example/u/9.jpg', uploadId: 'u-9');
  }

  @override
  Future<PickedPhoto> uploadEvidence(File file) async {
    doors.add('evidence');
    return const PickedPhoto(url: '', uploadId: 'private');
  }
}

void main() {
  final Uint8List bytes = Uint8List.fromList(List<int>.generate(300, (int i) => i % 256));

  test('the bytes fetched are the bytes uploaded, in a file named for their type, deleted after', () async {
    File? seen;
    List<int>? got;
    final PickedPhoto copy = await copyPhotoByAddress(
      'https://store.example/ideas/abc.webp',
      client: MockClient((http.Request r) async {
        expect(r.url.toString(), 'https://store.example/ideas/abc.webp');
        return http.Response.bytes(bytes, 200, headers: <String, String>{'content-type': 'image/png; x=1'});
      }),
      upload: (File f) async {
        seen = f;
        got = await f.readAsBytes();
        return const PickedPhoto(url: 'https://store.example/u/1.png', uploadId: 'u-1');
      },
    );
    expect(copy.uploadId, 'u-1');
    expect(got, bytes);
    expect(seen!.path, endsWith('.png'));
    expect(seen!.existsSync(), isFalse, reason: 'the copy was left on the phone');
    expect(seen!.parent.existsSync(), isFalse);
  });

  test('an address that is not an image, or not there, uploads nothing and says photo_not_uploaded', () async {
    int uploads = 0;
    Future<PickedPhoto> upload(File f) async {
      uploads++;
      return const PickedPhoto(url: 'u', uploadId: 'u');
    }

    final Map<String, http.Response> answers = <String, http.Response>{
      // An image's bytes and type, so only the status refuses it.
      '404': http.Response.bytes(bytes, 404, headers: <String, String>{'content-type': 'image/jpeg'}),
      'html': http.Response('<html></html>', 200, headers: <String, String>{'content-type': 'text/html'}),
      'empty': http.Response.bytes(<int>[], 200, headers: <String, String>{'content-type': 'image/jpeg'}),
    };
    for (final MapEntry<String, http.Response> a in answers.entries) {
      await expectLater(
          copyPhotoByAddress('https://store.example/${a.key}',
              client: MockClient((_) async => a.value), upload: upload),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'photo_not_uploaded')),
          reason: a.key);
    }
    await expectLater(
        copyPhotoByAddress('https://store.example/x',
            client: MockClient((_) async => throw const SocketException('down')), upload: upload),
        throwsA(isA<ApiException>()));
    for (final String bad in <String>['', 'file:///etc/hosts', 'not a url']) {
      await expectLater(
          copyPhotoByAddress(bad, client: MockClient((_) async => http.Response.bytes(bytes, 200)), upload: upload),
          throwsA(isA<ApiException>()),
          reason: bad);
    }
    expect(uploads, 0);
  });

  test('THE CUBIT\'S copy goes through the PUBLIC door a picked photograph takes, never the private one', () async {
    final _Uploads uploads = _Uploads();
    final UsersCubit cubit = UsersCubit()
      ..photoUploads = uploads
      ..photoFetch = MockClient((_) async => http.Response.bytes(bytes, 200, headers: <String, String>{'content-type': 'image/jpeg'}));
    addTearDown(cubit.close);
    final PickedPhoto copy = await cubit.copyPublicPhoto('https://store.example/ideas/abc.jpg');
    expect(<Object?>[copy.uploadId, uploads.doors, uploads.bytes], <Object?>['u-9', <String>['public'], bytes]);
  });
}
