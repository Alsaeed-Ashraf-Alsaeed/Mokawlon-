// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../models/complaint.dart';
import 'api_client.dart';
import 'uploads_api.dart' show putSignedUpload;

// The complaints register's client, the complainant's side: Q1 file, Q2 track,
// Q3 respond, Q4 appeal, Q5 withdraw, Q6 evidence (backend/api/src/complaint-routes.ts).
//
// Unsigned on purpose: intake has to work for a **guest** — someone harmed by a
// listing here may have no account and no reason to want one — and the case
// number is the register's, never the client's.
//
// Every case action authenticates the same way: the case number **and** the
// phone the case was filed under. The routes answer one 404 for every miss, so
// the pairing is what stops the register being walkable, and every one of them
// spends the address's meter (429 `rate_limited`).

/// What came back from a complaints call.
class ComplaintApiResult {
  const ComplaintApiResult(
    this.success, {
    this.errorCode,
    this.caseNumber,
    this.createdAt,
    this.dueAt,
    this.complaint,
  });

  /// A refusal, by the code [message] words. The API's codes are kept as they
  /// are, but for the few whose sentence depends on the route that sent them:
  /// a 503 `not_configured` for the national id (Q1) is not the evidence
  /// store's (Q6), a 409 `conflict` from Q6b means the file never arrived, and a 409
  /// `case_closed` from Q6a is the evidence door's: it refuses a closed case only when it was
  /// withdrawn or its appeal window has run out (0278's `complaint_takes_evidence`, the exact
  /// complement of an appealable closed case), so the register's sentence for Q3 and Q5, which
  /// offers the appeal, would be false there every time (rev11's F on the site's SITE-INTAKE-c,
  /// relayed by main2).
  factory ComplaintApiResult.refused(ApiException e, {bool evidence = false}) {
    String code = e.code;
    if (e.code == 'not_configured' && e.reason == 'national_id') {
      code = 'national_id_unavailable';
    } else if (evidence && (e.code == 'not_configured' || e.code == 'store_unavailable')) {
      code = 'evidence_unavailable';
    } else if (evidence && e.code == 'conflict') {
      code = 'upload_failed';
    } else if (evidence && e.code == 'case_closed') {
      code = 'evidence_closed';
    }
    return ComplaintApiResult(false, errorCode: code);
  }

  final bool success;
  final String? errorCode;

  /// The register's own number, on a successful submit.
  final String? caseNumber;

  /// The registration date, on a successful submit (Q1's `registeredAt`).
  final String? createdAt;

  /// The committed closing date, five business days out.
  final String? dueAt;

  /// The case, on a successful lookup, case action or attachment.
  final TrackedComplaint? complaint;

  /// Arabic copy for the toasts and inline errors the complaints screen shows.
  ///
  /// A code the server sends for a broken server — a 400 `bad_request` the
  /// form's own checks should have stopped, a 503 the database answered — falls
  /// through to the generic message deliberately: telling a complainant
  /// "خطأ في قاعدة البيانات" invites them to fix something that is ours.
  String get message {
    switch (errorCode) {
      case 'invalid_name':
        return 'برجاء إدخال الاسم كاملاً';
      case 'invalid_phone':
        return 'رقم الجوال غير صحيح';
      case 'invalid_email':
        return 'البريد الإلكتروني غير صحيح';
      case 'invalid_national_id':
        return 'رقم الهوية غير صحيح — عشرة أرقام تبدأ بـ 1 أو 2';
      case 'national_id_unavailable':
        return 'تعذر تسجيل رقم الهوية حالياً. يمكنك تقديم الشكوى بدونه، أو المحاولة لاحقاً.';
      case 'invalid_category':
        return 'برجاء اختيار نوع الشكوى';
      case 'invalid_subject':
        return 'برجاء كتابة موضوع الشكوى';
      case 'invalid_details':
        return 'برجاء شرح الشكوى بتفصيل أوضح';
      case 'invalid_message':
        return 'برجاء كتابة ردك';
      case 'invalid_reason':
        return 'برجاء توضيح سبب التظلم في جملة على الأقل';
      case 'not_found':
        return 'لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال. تأكد من رقم '
            'القيد ومن أنك تستخدم نفس الجوال الذي قدمت به الشكوى.';
      case 'case_closed':
        return 'هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.';
      case 'evidence_closed':
        return 'هذه الشكوى مغلقة ولم تعد تقبل مستندات.';
      case 'appeal_closed':
        return 'انتهت مهلة التظلم على هذه الشكوى، أو أنها ليست في حالة تقبل '
            'التظلم. يمكنك تقديم شكوى جديدة.';
      case 'too_many_files':
        return 'تجاوزت الحد المسموح من المرفقات';
      case 'unsupported_type':
        return 'نوع الملف غير مدعوم — استخدم صورة أو ملف PDF';
      case 'upload_failed':
        return 'تعذر رفع المستند. برجاء المحاولة مرة أخرى.';
      case 'evidence_unavailable':
        return 'تعذر رفع المرفقات حالياً. شكواك مقيدة، ويمكنك إرفاق المستند لاحقاً من متابعة الشكوى.';
      case 'rate_limited':
        return 'تجاوزت الحد المسموح من الطلبات. برجاء المحاولة لاحقاً أو الاتصال بنا.';
      case 'network':
        return 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';
      default:
        return 'تعذر إتمام الطلب، برجاء المحاولة مرة أخرى';
    }
  }
}

/// One document on its way to a case.
class ComplaintEvidence {
  const ComplaintEvidence({
    required this.name,
    required this.contentType,
    required this.bytes,
  });

  final String name;
  final String contentType;
  final Uint8List bytes;
}

class ComplaintsApi {
  ComplaintsApi(this._client, {http.Client? store, this.uploadTimeout = const Duration(seconds: 60)})
      : _store = store ?? http.Client();

  /// The build's API, unsigned: nothing here sends a session.
  factory ComplaintsApi.fromEnvironment() => ComplaintsApi(ApiClient.fromEnvironment());

  final ApiClient _client;

  /// Where Q6a's signed PUT goes: the object store, not the API.
  final http.Client _store;

  /// Longer than a request's: a document carries megabytes over a phone
  /// connection, and timing it out early would discard bytes already sent.
  final Duration uploadTimeout;

  /// How long a PUT may run: [uploadTimeout], or less where the signature
  /// itself dies sooner (`expiresInSeconds`, which Q6a sends) — a PUT past
  /// its signature cannot land, so waiting longer only holds the button.
  Duration _putBound(Object? signedPut) {
    final Object? life = signedPut is Map ? signedPut['expiresInSeconds'] : null;
    if (life is int && life > 0 && Duration(seconds: life) < uploadTimeout) return Duration(seconds: life);
    return uploadTimeout;
  }

  /// An optional field the form left empty is sent as null, never as `''`:
  /// the register reads absent and empty alike only where it says so.
  static String? _orNull(String value) => value.isEmpty ? null : value;

  /// Q1: files a complaint and returns its case number.
  ///
  /// The phone is sent as held; the register normalises it — and composes the
  /// Saudi dial code, which this form has no country picker for — so that one
  /// place decides what a valid number is.
  Future<ComplaintApiResult> submit({
    required String name,
    required String phone,
    required String email,
    required String nationalId,
    required ComplaintCategory category,
    required String subject,
    required String details,
    String againstPhone = '',
    String reference = '',
  }) async {
    try {
      final Map<String, dynamic> out = await _client.postJson('/complaints', <String, dynamic>{
        'name': name,
        'phone': phone,
        'email': _orNull(email),
        'nationalId': _orNull(nationalId),
        'category': category.key,
        'subject': subject,
        'details': details,
        'againstPhone': _orNull(againstPhone),
        'reference': _orNull(reference),
        'source': 'app',
      });
      return ComplaintApiResult(
        true,
        caseNumber: out['caseNumber'] as String?,
        createdAt: out['registeredAt'] as String?,
        dueAt: out['dueAt'] as String?,
      );
    } on ApiException catch (e) {
      return ComplaintApiResult.refused(e);
    }
  }

  /// The shared shape of Q2–Q5: case number + phone in, the case out.
  Future<ComplaintApiResult> _caseAction(String path, Map<String, dynamic> body) async {
    try {
      return _answered(await _client.postJson(path, body));
    } on ApiException catch (e) {
      return ComplaintApiResult.refused(e);
    }
  }

  static ComplaintApiResult _answered(Map<String, dynamic> out) {
    final Object? raw = out['complaint'];
    if (raw is Map<String, dynamic>) return ComplaintApiResult(true, complaint: TrackedComplaint.fromJson(raw));
    return const ComplaintApiResult(false, errorCode: 'bad_answer');
  }

  /// Q2: reads a case back. Both halves are required — see the header.
  Future<ComplaintApiResult> track({
    required String caseNumber,
    required String phone,
  }) =>
      _caseAction('/complaints/track', <String, dynamic>{'caseNumber': caseNumber, 'phone': phone});

  /// Q3: answers a request for clarification, and restarts the processing clock.
  Future<ComplaintApiResult> respond({
    required String caseNumber,
    required String phone,
    required String message,
  }) =>
      _caseAction('/complaints/respond', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'message': message,
      });

  /// Q4: files a تظلم on the same case number.
  Future<ComplaintApiResult> appeal({
    required String caseNumber,
    required String phone,
    required String reason,
  }) =>
      _caseAction('/complaints/appeal', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'reason': reason,
      });

  /// Q5: closes the case at the complainant's own request. Recorded, not deleted.
  Future<ComplaintApiResult> withdraw({
    required String caseNumber,
    required String phone,
    required String reason,
  }) =>
      _caseAction('/complaints/withdraw', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'reason': _orNull(reason),
      });

  /// Q6: attaches one document to a registered case, and answers the case.
  ///
  /// Three steps, and the bytes never pass through the API: Q6a signs a PUT
  /// for exactly this size and type, the document goes straight to the store,
  /// and Q6b asks the store what arrived before the case lists it. A failure
  /// at any step leaves nothing listed; Q6b is not asked when the PUT failed.
  ///
  /// After the case is registered rather than part of the form, because the
  /// file is stored under the case number — which also means a complaint is
  /// never lost because an upload failed.
  Future<ComplaintApiResult> attach({
    required String caseNumber,
    required String phone,
    required ComplaintEvidence evidence,
  }) async {
    try {
      final Map<String, dynamic> signed = await _client.postJson('/complaints/evidence', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'name': _orNull(evidence.name),
        'contentType': evidence.contentType,
        'bytes': evidence.bytes.length,
      });
      final Object? ordinal = signed['ordinal'];
      if (ordinal is! int) return const ComplaintApiResult(false, errorCode: 'bad_answer');
      try {
        await putSignedUpload(_store, signed['upload'], evidence.contentType, evidence.bytes,
            timeout: _putBound(signed['upload']));
      } on ApiException {
        // The store, not the API: Q6a answered a moment ago, so a PUT that
        // fails or never ends is the upload's failure, said as one — never the
        // complainant's own network (rev22, INTAKE F-5).
        return const ComplaintApiResult(false, errorCode: 'upload_failed');
      }
      return _answered(await _client.postJson('/complaints/evidence/complete', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'ordinal': ordinal,
      }));
    } on ApiException catch (e) {
      return ComplaintApiResult.refused(e, evidence: true);
    }
  }
}
