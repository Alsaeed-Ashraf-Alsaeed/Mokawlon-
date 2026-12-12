// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';
import 'dart:typed_data';

import 'package:share_plus/share_plus.dart';

import '../../data/api/api_client.dart';
import '../../data/api/me_api.dart';
import '../../data/api/secure_token_store.dart';

/// Hands a file to the person: the system's share sheet, from which they save it
/// or send it where they like. A seam, so a test sees what would be handed over.
typedef DataCopySharer = Future<void> Function(Uint8List bytes, String fileName);

/// «نسخة من بياناتي» (legal issue 28-a, 0577): the data law gives a person the
/// right to a copy of their own data. The server builds the copy and records the
/// request; this asks for it, writes it as one readable file, and hands the file
/// over. Nothing is kept on the phone.
class DataCopy {
  const DataCopy(this._me, {DataCopySharer? share}) : _share = share ?? _shareSheet;

  /// The build's API, signed with the stored session.
  factory DataCopy.fromEnvironment() =>
      DataCopy(MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())));

  final MeApi _me;
  final DataCopySharer _share;

  /// Asks for the copy and hands it over. Throws the API's refusal as it came
  /// (`too_soon` inside ten minutes of the last copy), for the page to say.
  Future<void> take({DateTime? now}) async {
    final Map<String, dynamic> copy = await _me.dataCopy();
    await _share(dataCopyBytes(copy), dataCopyFileName(now ?? DateTime.now()));
  }
}

/// `mokawlon-data-2026-12-12.json`: the platform's name and the day, so two
/// copies taken on two days never share a name.
String dataCopyFileName(DateTime at) {
  String two(int n) => n.toString().padLeft(2, '0');
  return 'mokawlon-data-${at.year}-${two(at.month)}-${two(at.day)}.json';
}

/// The copy as UTF-8 JSON, indented, Arabic written as Arabic rather than
/// escaped: a file a person can open and read.
Uint8List dataCopyBytes(Map<String, dynamic> copy) =>
    utf8.encode(const JsonEncoder.withIndent('  ').convert(copy));

Future<void> _shareSheet(Uint8List bytes, String fileName) async {
  await SharePlus.instance.share(ShareParams(
    files: <XFile>[XFile.fromData(bytes, mimeType: 'application/json')],
    fileNameOverrides: <String>[fileName],
    title: 'نسخة من بياناتي',
  ));
}
