// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/verification.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'secure_token_store.dart';

/// One request waiting in the moderators' queue, as P4 serves it and the
/// queue draws it: only what is shown, and the submission a verdict names back.
class VerificationRow {
  const VerificationRow({
    required this.accountId,
    required this.submissions,
    required this.name,
    required this.phone,
    required this.document,
    required this.documentNumber,
    required this.numberMalformed,
    required this.documentOrdinal,
    required this.documentMatches,
    required this.scanMismatch,
    required this.scanNote,
  });

  /// P4's row. The name is the contractor's as they asked, or the account's
  /// when that is blank — as the site's queue names it.
  factory VerificationRow.fromJson(Map<String, dynamic> m) {
    String text(String k) => m[k] is String ? m[k] as String : '';
    final String asked = text('contractorName').trim();
    final bool scanned = m['documentScanned'] == true;
    final Object? matches = m['documentMatches'];
    return VerificationRow(
      accountId: text('accountId'),
      submissions: m['submissions'] is num ? (m['submissions'] as num).toInt() : 1,
      name: asked.isNotEmpty ? asked : text('accountName').trim(),
      phone: text('contractorPhone'),
      document: VerificationDocument.values.where((VerificationDocument d) => d.name == m['document']).firstOrNull,
      documentNumber: text('documentNumber'),
      numberMalformed: m['numberWellFormed'] == false,
      documentOrdinal: m['documentOrdinal'] is num ? (m['documentOrdinal'] as num).toInt() : null,
      documentMatches: matches is bool ? matches : null,
      scanMismatch: scanned && matches == false,
      scanNote: text('documentScanNote'),
    );
  }

  final String accountId;

  /// The submission this row shows; P5 refuses a verdict on one replaced since.
  final int submissions;
  final String name;
  final String phone;

  /// Null for a kind this build does not know: the row is still decided.
  final VerificationDocument? document;
  final String documentNumber;

  /// The number does not have its document's shape (0110's number_well_formed).
  final bool numberMalformed;
  final int? documentOrdinal;

  /// The scan's verdict: true matched, false did not, null not read.
  final bool? documentMatches;
  final bool scanMismatch;

  /// The view's own sentence on the scan, «لم يُفحص المستند بعد» where none has read it (0286).
  final String scanNote;

  /// P6's address for the document — a signed read, opened through the
  /// moderator's own session — or null where the request points at none.
  String? get documentAddress =>
      documentOrdinal == null ? null : '/api/v1/admin/verification/$accountId/document/$documentOrdinal';
}

/// One page of the queue, oldest first, and where the next begins (null: the end).
class VerificationQueuePage {
  const VerificationQueuePage(this.rows, this.nextCursor);
  final List<VerificationRow> rows;
  final String? nextCursor;
}

/// The moderators' side of verification over the API (P4, P5; batch 46b,
/// 0284), behind the `elevated` guard: a sign-in not stepped up is refused
/// 403 `forbidden`, reason `not_elevated`. P6, the document, is a signed read
/// ([ApiClient.signedReadShapes]), drawn through `PrivateImage`.
class VerificationQueueApi {
  VerificationQueueApi(this._client);

  factory VerificationQueueApi.fromEnvironment() => VerificationQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// A page of the queue.
  static const int pageSize = 20;

  /// P5's note: its route's cap, and its column's.
  static const int noteMax = 500;

  /// P4: the requests waiting, oldest first.
  Future<VerificationQueuePage> pending({String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson('/admin/verification',
        query: <String, Object?>{'status': 'pending', 'limit': '$pageSize', 'cursor': cursor}, auth: true);
    final List<VerificationRow> rows = json['items'] is List
        ? <VerificationRow>[
            for (final Object? item in json['items'] as List)
              if (item is Map) VerificationRow.fromJson(Map<String, dynamic>.from(item)),
          ]
        : <VerificationRow>[];
    final Object? next = json['nextCursor'];
    return VerificationQueuePage(rows, next is String && next.isNotEmpty ? next : null);
  }

  /// P5: the verdict on the submission [row] showed, with the note the
  /// contractor reads — trimmed, cut between characters, none when empty.
  /// Refused by name: 404 `not_found` (no request), 409 `conflict` with reason
  /// `replaced` (a newer submission) or `routed` (this moderator is related to
  /// the contractor), 403 `forbidden` (no longer stepped up).
  Future<void> decide(VerificationRow row, {required bool approve, String note = ''}) async {
    final String cut = cutText(note.trim(), noteMax);
    await _client.postJson('/admin/verification/${row.accountId}/decision', <String, dynamic>{
      'status': approve ? 'verified' : 'rejected',
      'submissions': row.submissions,
      'note': cut.isEmpty ? null : cut,
    }, auth: true);
  }
}
