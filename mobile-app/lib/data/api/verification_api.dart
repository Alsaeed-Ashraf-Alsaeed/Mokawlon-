// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import '../models/verification.dart';
import 'api_client.dart';
import 'photo_uploads.dart';
import 'secure_token_store.dart';
import 'uploads_api.dart';

/// A contractor's own request as P1 and P2 answer it: where it stands, and the
/// sentence the platform chose to tell them. The rest of the view (what was
/// submitted and when) is not drawn anywhere in the app, so it is not read.
class MyVerification {
  const MyVerification({required this.status, required this.note});

  factory MyVerification.fromJson(Map<String, dynamic> m) =>
      MyVerification(status: verificationStatusFrom(m['status']), note: m['note'] is String ? m['note'] as String : '');

  final VerificationStatus status;
  final String note;
}

/// The contractor's side of verification over the API (P1, P2; batch 46a,
/// 0283). The document goes up first, as a private `verification_doc` upload
/// (U1 → the PUT → U2), and P1 then files the ask naming it — P1 takes no ask
/// without one, so on this build the photograph is required, as the site's
/// form has always required it. P2 is read for the note alone: B1 says the
/// status and not the note, and the profile's card draws the note only on a
/// rejection, where it says what to fix.
class VerificationApi {
  VerificationApi(this._client, this._photos);

  factory VerificationApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return VerificationApi(client, ApiPhotoUploads(UploadsApi(client)));
  }

  final ApiClient _client;
  final ApiPhotoUploads _photos;

  /// The document's photograph, private and one size: the upload id P1 names.
  Future<String> uploadDocument(File photo) => _photos.uploadVerificationDocument(photo);

  /// P1. Ask, or ask again after a rejection; the answer is where the request
  /// now stands — pending with its note, or refused at once for a malformed
  /// number. Refused by name: 403 `forbidden` (reason `not_a_contractor`), 409
  /// `conflict` (reasons `nothing_uploaded`, `duplicate_document`,
  /// `too_many_documents`, `already_verified`).
  Future<MyVerification> submit({
    required VerificationDocument document,
    required String documentNumber,
    required String uploadId,
  }) async =>
      MyVerification.fromJson(await _client.sendJson('PUT', '/me/verification', <String, dynamic>{
        'document': document.name,
        'documentNumber': documentNumber,
        'uploadId': uploadId,
      }, auth: true));

  /// P2. The request, or null when there is none — never asked, or withdrawn.
  Future<MyVerification?> mine() async {
    try {
      return MyVerification.fromJson(await _client.getJson('/me/verification', auth: true));
    } on ApiException catch (e) {
      if (e.status == 404 && e.code == 'not_found') return null;
      rethrow;
    }
  }
}
