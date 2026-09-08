// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../models/complaint.dart';

/// The complaints register's client.
///
/// Modelled on `OtpApi` in `otp_api.dart`, for the reason it exists there:
/// these are Cloud Functions `onRequest` handlers rather than Firestore writes,
/// so the app talks to them over HTTP and the error strings are the server's.
///
/// Why not Firestore writes like the rest of this app: intake has to work for a
/// **guest** — someone harmed by a listing here may have no account and no
/// reason to want one — and it has to return a case number the client did not
/// choose. `firestore.rules` can express neither, which is why `complaints`
/// carries `allow create: if false` and these endpoints are the only door.
///
/// Every case action authenticates the same way: the case number **and** the
/// phone the case was filed under. Case numbers are sequential and the document
/// id is the case number, so the pairing is what stops the register being
/// walkable.

/// What came back from a complaints call.
class ComplaintApiResult {
  const ComplaintApiResult(
    this.success, {
    this.errorCode,
    this.caseNumber,
    this.createdAt,
    this.dueAt,
    this.complaint,
    this.attached = 0,
  });

  final bool success;
  final String? errorCode;

  /// The register's own number, on a successful submit.
  final String? caseNumber;

  /// The registration date, on a successful submit.
  final String? createdAt;

  /// The committed closing date, five business days out.
  final String? dueAt;

  /// The case, on a successful lookup or case action.
  final TrackedComplaint? complaint;

  /// How many documents were stored, on a successful attach.
  final int attached;

  /// Arabic copy for the toasts and inline errors the complaints screen shows.
  ///
  /// The `*_failed` codes fall through to the generic message deliberately:
  /// they mean the server broke, and telling a complainant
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
      case 'invalid_request':
        return 'برجاء إدخال رقم القيد ورقم الجوال';
      case 'not_found':
        return 'لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال. تأكد من رقم '
            'القيد ومن أنك تستخدم نفس الجوال الذي قدمت به الشكوى.';
      case 'case_closed':
        return 'هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.';
      case 'appeal_closed':
        return 'انتهت مهلة التظلم على هذه الشكوى، أو أنها ليست في حالة تقبل '
            'التظلم. يمكنك تقديم شكوى جديدة.';
      case 'no_files':
        return 'برجاء اختيار مستند واحد على الأقل';
      case 'too_many_files':
        return 'تجاوزت الحد المسموح من المرفقات';
      case 'bad_file_type':
        return 'نوع الملف غير مدعوم — استخدم صورة أو ملف PDF';
      case 'file_too_large':
        return 'حجم الملف كبير — الحد الأقصى ٤ ميجابايت للملف';
      case 'ip_daily_limit':
        return 'تجاوزت الحد المسموح اليوم. برجاء المحاولة غداً أو الاتصال بنا.';
      case 'ip_hourly_limit':
        return 'تجاوزت الحد المسموح خلال الساعة. برجاء المحاولة بعد قليل.';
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
  final List<int> bytes;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'name': name,
        'contentType': contentType,
        'data': base64Encode(bytes),
      };
}

class ComplaintsApi {
  /// Region + project of the deployed Cloud Functions. Same deployment as
  /// `OtpApi`; kept as its own constant so neither file reaches into the other.
  static const String _baseUrl =
      'https://us-central1-mokawlon-2c4da.cloudfunctions.net';

  static Future<Map<String, dynamic>?> _post(
      String path, Map<String, dynamic> body) async {
    try {
      final http.Response response = await http
          .post(
            Uri.parse('$_baseUrl/$path'),
            headers: <String, String>{'Content-Type': 'application/json'},
            body: jsonEncode(body),
          )
          // Longer than the OTP client's: an evidence upload carries megabytes
          // over a phone connection, and timing it out at thirty seconds would
          // discard the upload after the bytes had already been sent.
          .timeout(const Duration(seconds: 60));
      return jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      // Offline, a timeout and an unparseable body are one case here: nothing
      // happened, and the user must be told to try again.
      return null;
    }
  }

  /// Files a complaint and returns its case number.
  ///
  /// The phone is sent as held; the server normalises it — and composes the
  /// Saudi dial code, which this form has no country picker for — so that one
  /// function decides what a valid number is.
  static Future<ComplaintApiResult> submit({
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
    final Map<String, dynamic>? payload =
        await _post('submitComplaint', <String, dynamic>{
      'name': name,
      'phone': phone,
      'email': email,
      'nationalId': nationalId,
      'category': category.key,
      'subject': subject,
      'details': details,
      'againstPhone': againstPhone,
      'reference': reference,
      'source': 'app',
    });

    if (payload == null) {
      return const ComplaintApiResult(false, errorCode: 'network');
    }
    if (payload['success'] == true) {
      return ComplaintApiResult(
        true,
        caseNumber: payload['caseNumber'] as String?,
        createdAt: payload['createdAt'] as String?,
        dueAt: payload['dueAt'] as String?,
      );
    }
    return ComplaintApiResult(false, errorCode: payload['error'] as String?);
  }

  /// The shared shape of every case action: case number + phone in, the
  /// updated case out.
  static Future<ComplaintApiResult> _caseAction(
      String path, Map<String, dynamic> body) async {
    final Map<String, dynamic>? payload = await _post(path, body);
    if (payload == null) {
      return const ComplaintApiResult(false, errorCode: 'network');
    }
    if (payload['success'] == true) {
      final Object? raw = payload['complaint'];
      if (raw is Map<String, dynamic>) {
        return ComplaintApiResult(true,
            complaint: TrackedComplaint.fromJson(raw));
      }
      return const ComplaintApiResult(false, errorCode: 'lookup_failed');
    }
    return ComplaintApiResult(false, errorCode: payload['error'] as String?);
  }

  /// Reads a case back. Both halves are required — see the header.
  static Future<ComplaintApiResult> track({
    required String caseNumber,
    required String phone,
  }) =>
      _caseAction('trackComplaint',
          <String, dynamic>{'caseNumber': caseNumber, 'phone': phone});

  /// Answers a request for clarification, and restarts the processing clock.
  static Future<ComplaintApiResult> respond({
    required String caseNumber,
    required String phone,
    required String message,
  }) =>
      _caseAction('respondToComplaint', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'message': message,
      });

  /// Files a تظلم on the same case number.
  static Future<ComplaintApiResult> appeal({
    required String caseNumber,
    required String phone,
    required String reason,
  }) =>
      _caseAction('appealComplaint', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'reason': reason,
      });

  /// Closes the case at the complainant's own request. Recorded, not deleted.
  static Future<ComplaintApiResult> withdraw({
    required String caseNumber,
    required String phone,
    required String reason,
  }) =>
      _caseAction('withdrawComplaint', <String, dynamic>{
        'caseNumber': caseNumber,
        'phone': phone,
        'reason': reason,
      });

  /// Attaches documents to a registered case.
  ///
  /// Two-phase rather than part of the form, because the file is stored under
  /// the case number and that does not exist until the complaint is registered
  /// — which also means a complaint is never lost because an upload failed.
  static Future<ComplaintApiResult> attach({
    required String caseNumber,
    required String phone,
    required List<ComplaintEvidence> files,
  }) async {
    final Map<String, dynamic>? payload =
        await _post('attachComplaintEvidence', <String, dynamic>{
      'caseNumber': caseNumber,
      'phone': phone,
      'files': files.map((ComplaintEvidence f) => f.toJson()).toList(),
    });

    if (payload == null) {
      return const ComplaintApiResult(false, errorCode: 'network');
    }
    if (payload['success'] == true) {
      return ComplaintApiResult(true,
          attached: (payload['attached'] as num?)?.toInt() ?? 0);
    }
    return ComplaintApiResult(false, errorCode: payload['error'] as String?);
  }
}
