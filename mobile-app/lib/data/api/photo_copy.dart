// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A photograph the customer holds by its ADDRESS alone, made theirs: fetched and uploaded again as
// their own upload. «اطلب هذا» on an idea carries the idea's photograph into «انشر مشروعك» as a
// reference, by its address — and a new project keeps a photograph only by an upload of the
// customer's own (`createUploadsToApi`), so the publish stopped on «إحدى الصور لم تُرفع بعد». The
// owner chose, 15 Nov 2026 («do a»): the app uploads a copy at publish.
import 'dart:io';

import 'package:http/http.dart' as http;

import 'api_client.dart';
import 'photo_uploads.dart';

/// The most a copy fetches: the original of a photograph the store already holds is far smaller; a
/// body past this is not one of ours, and is not kept in memory to find out.
const int kPhotoCopyMaxBytes = 25 * 1024 * 1024;

/// Fetches [url] and hands the bytes to [upload] as a file, which re-encodes and uploads them as any
/// picked photograph is (`ApiPhotoUploads.uploadPublicImage`). The file lives in a directory of its
/// own, deleted whatever happens. Throws `photo_not_uploaded` when the address cannot be fetched as an
/// image; whatever [upload] throws, it throws.
Future<PickedPhoto> copyPhotoByAddress(
  String url, {
  required Future<PickedPhoto> Function(File file) upload,
  http.Client? client,
  Duration timeout = const Duration(seconds: 30),
}) async {
  const ApiException refused = ApiException(0, 'photo_not_uploaded');
  final Uri? uri = Uri.tryParse(url.trim());
  if (uri == null || (uri.scheme != 'https' && uri.scheme != 'http') || uri.host.isEmpty) throw refused;
  final http.Client fetch = client ?? http.Client();
  final http.Response answer;
  try {
    answer = await fetch.get(uri).timeout(timeout);
  } catch (_) {
    throw refused;
  } finally {
    if (client == null) fetch.close();
  }
  final String type = (answer.headers['content-type'] ?? '').split(';').first.trim().toLowerCase();
  if (answer.statusCode != 200 ||
      answer.bodyBytes.isEmpty ||
      answer.bodyBytes.length > kPhotoCopyMaxBytes ||
      (type.isNotEmpty && !type.startsWith('image/'))) {
    throw refused;
  }
  final String extension = switch (type) {
    'image/png' => 'png',
    'image/webp' => 'webp',
    _ => 'jpg',
  };
  final Directory dir = await Directory.systemTemp.createTemp('mk-photo-copy-');
  try {
    final File file = File('${dir.path}/copy.$extension');
    await file.writeAsBytes(answer.bodyBytes, flush: true);
    return await upload(file);
  } finally {
    try {
      await dir.delete(recursive: true);
    } catch (_) {
      // A temporary directory the system did not let go of is the system's to sweep.
    }
  }
}
