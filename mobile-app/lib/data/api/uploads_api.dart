// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'api_client.dart';

/// A photo the store has, checked: the id the write routes take, and the
/// address it is served at.
class UploadedPhoto {
  const UploadedPhoto({required this.id, required this.url});
  final String id;
  final String url;
}

/// U1 → the PUTs → U2 (0230, 0295). The bytes never pass through the API: it
/// signs a PUT per size for keys the DATABASE chose, the client sends each
/// size straight to the store, and U2 reports what the store actually has.
///
/// A photo goes up WITH its two smaller sizes when the caller has them — the
/// ladder `image_variants.dart` compresses — and then its address carries the
/// `t2_` marker and every list can fetch the smallest rung that fills its box.
class UploadsApi {
  UploadsApi(this._client, {http.Client? store, this.timeout = const Duration(seconds: 60)})
      : _store = store ?? http.Client();

  final ApiClient _client;
  final http.Client _store;
  final Duration timeout;

  /// A public image: [full], and — together or not at all — [medium] and
  /// [small], all in [contentType].
  Future<UploadedPhoto> uploadPhoto({
    required String contentType,
    required Uint8List full,
    Uint8List? medium,
    Uint8List? small,
  }) async {
    if ((medium == null) != (small == null)) {
      throw ArgumentError('the two smaller sizes go together, or not at all');
    }
    final bool sized = medium != null && small != null;
    final Map<String, dynamic> signed = await _labelled(() => _client.postJson('/uploads/sign', <String, dynamic>{
          'kind': 'public_image',
          'contentType': contentType,
          'bytes': full.length,
          if (sized) 'rungs': <String, dynamic>{'medium': medium.length, 'small': small.length},
        }, auth: true));
    final String id = signed['id'] is String ? signed['id'] as String : '';
    if (id.isEmpty) throw const ApiException(0, 'upload_failed');
    final Map<String, dynamic>? rungs = signed['rungs'] is Map ? Map<String, dynamic>.from(signed['rungs'] as Map) : null;
    if (sized && (rungs == null || rungs['medium'] is! Map || rungs['small'] is! Map)) {
      throw const ApiException(0, 'upload_failed');
    }
    await Future.wait(<Future<void>>[
      _put(signed['upload'], contentType, full),
      if (sized) _put(rungs!['medium'], contentType, medium),
      if (sized) _put(rungs!['small'], contentType, small),
    ]);
    final Map<String, dynamic> done =
        await _labelled(() => _client.postJson('/uploads/$id/complete', const <String, dynamic>{}, auth: true));
    final Object? url = done['url'];
    if (done['done'] != true || url is! String || url.isEmpty) throw const ApiException(0, 'upload_failed');
    return UploadedPhoto(id: id, url: url);
  }

  /// A milestone's evidence photograph (E-3b): the private `stage_evidence` kind,
  /// one size — a private object is served only where it was signed, and fetched
  /// whole. U2 answers no address for it; the upload id is what E5 attaches.
  Future<String> uploadEvidence({required String contentType, required Uint8List bytes}) =>
      _private('stage_evidence', contentType, bytes);

  /// A contractor's verification document (V1): the private `verification_doc`
  /// kind, as [uploadEvidence] — the upload id is what P1 names.
  Future<String> uploadVerificationDocument({required String contentType, required Uint8List bytes}) =>
      _private('verification_doc', contentType, bytes);

  /// A chat photograph (J-3, 0363): the private `chat_image` kind, one size, as [uploadEvidence] —
  /// the upload id is what J5 takes, and each party reads it back through the message's own signed
  /// address.
  Future<String> uploadChatImage({required String contentType, required Uint8List bytes}) =>
      _private('chat_image', contentType, bytes);

  Future<String> _private(String kind, String contentType, Uint8List bytes) async {
    final Map<String, dynamic> signed = await _labelled(() => _client.postJson('/uploads/sign', <String, dynamic>{
          'kind': kind,
          'contentType': contentType,
          'bytes': bytes.length,
        }, auth: true));
    final String id = signed['id'] is String ? signed['id'] as String : '';
    if (id.isEmpty) throw const ApiException(0, 'upload_failed');
    await _put(signed['upload'], contentType, bytes);
    final Map<String, dynamic> done =
        await _labelled(() => _client.postJson('/uploads/$id/complete', const <String, dynamic>{}, auth: true));
    if (done['done'] != true) throw const ApiException(0, 'upload_failed');
    return id;
  }

  Future<void> _put(Object? signedPut, String contentType, Uint8List bytes) =>
      putSignedUpload(_store, signedPut, contentType, bytes, timeout: timeout);

  /// The two answers whose code means something else elsewhere: `daily_limit`
  /// is also the sign-in code's cap, whose sentence speaks of codes, not photos.
  static Future<T> _labelled<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on ApiException catch (e) {
      if (e.code == 'daily_limit') throw ApiException(e.status, 'upload_daily_limit', extra: e.extra);
      rethrow;
    }
  }
}

/// One signed PUT, straight to the store, as U1 and Q6a sign it. The signature
/// fixed the type and the size; the store's answer is not the API's envelope,
/// so any refusal is `upload_failed` and anything unreachable is `network`.
Future<void> putSignedUpload(http.Client store, Object? signedPut, String contentType, Uint8List bytes,
    {required Duration timeout}) async {
  if (signedPut is! Map || signedPut['url'] is! String) throw const ApiException(0, 'upload_failed');
  final Uri? url = Uri.tryParse(signedPut['url'] as String);
  if (url == null || !url.hasScheme) throw const ApiException(0, 'upload_failed');
  final Map<String, String> headers = <String, String>{};
  final Object? signedHeaders = signedPut['headers'];
  if (signedHeaders is Map) {
    signedHeaders.forEach((Object? k, Object? v) => headers['$k'.toLowerCase()] = '$v');
  }
  headers.putIfAbsent('content-type', () => contentType);
  http.Response response;
  try {
    response = await store.put(url, headers: headers, body: bytes).timeout(timeout);
  } catch (_) {
    throw const ApiException(0, 'network');
  }
  if (response.statusCode < 200 || response.statusCode >= 300) throw const ApiException(0, 'upload_failed');
}
