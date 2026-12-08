// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
    this.own = false,
    this.anotherModerator = false,
    this.decidedAt,
    this.lastRemovalAt,
    this.lastRemovalReason,
  });

  /// P4's row. The name is the contractor's as they asked, or the account's
  /// when that is blank — as the site's queue names it.
  factory VerificationRow.fromJson(Map<String, dynamic> m) {
    String text(String k) => m[k] is String ? m[k] as String : '';
    final String asked = text('contractorName').trim();
    final bool scanned = m['documentScanned'] == true;
    final Object? matches = m['documentMatches'];
    // pwR5-A5c: the latest removal of this account's badge (0531), on a waiting row only; a missing or malformed field is none (an older server).
    final Object? removal = m['lastRemoval'];
    final DateTime? removedAt = removal is Map && removal['at'] is String ? DateTime.tryParse(removal['at'] as String) : null;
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
      // Literal true only (0524): a missing field is an older server, which never said it, and the buttons stay.
      own: m['own'] == true,
      // Literal true only, and only the server's word (0524): a missing, null or any other value is «none», and the card promises nothing.
      anotherModerator: m['anotherModerator'] == true,
      // When the request was decided, which on the verified tab is when the badge was given (0531). Null where the server sent none.
      decidedAt: m['decidedAt'] is String ? DateTime.tryParse(m['decidedAt'] as String) : null,
      lastRemovalAt: removedAt,
      // Only beside a time: a reason with no removal is no removal.
      lastRemovalReason: removedAt != null && removal is Map && removal['reason'] is String && (removal['reason'] as String).trim().isNotEmpty
          ? (removal['reason'] as String).trim()
          : null,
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

  /// This request is the CALLER's own, a moderator who is also a contractor (0524): the door refuses him his own request
  /// (`verification_party`) and another moderator decides it, so the card says that and offers him no verdict. Every other
  /// request, a tied moderator's included, he decides.
  final bool own;

  /// On the caller's OWN row only: another live moderator exists, so «يبت فيه مشرف آخر» is true. The server says it (the app never counts moderators); false
  /// where he is the only one, where the server never said it, and on every row that is not his own. His card makes the promise only when this is true.
  final bool anotherModerator;

  /// When the request was decided; on a verified row, when the badge was given. Null for a pending row and where the server sent none.
  final DateTime? decidedAt;

  /// pwR5-A5c (the owner, 1 Dec 2026: «Yes»): on a WAITING row, when a moderator last took this account's badge away (0531), so the moderator deciding
  /// the request sent again sees it. Null on every other row, where there was none, and where the server sent none. Moderators only: the server reads
  /// it from a record only they may read.
  final DateTime? lastRemovalAt;

  /// The reason the removing moderator wrote, beside [lastRemovalAt]; null when he wrote none.
  final String? lastRemovalReason;

  /// The same row, marked as the caller's own: a verdict refused as `party` is the server's word that it is (a read that never said so).
  VerificationRow asOwn() => VerificationRow(
        accountId: accountId,
        submissions: submissions,
        name: name,
        phone: phone,
        document: document,
        documentNumber: documentNumber,
        numberMalformed: numberMalformed,
        documentOrdinal: documentOrdinal,
        documentMatches: documentMatches,
        scanMismatch: scanMismatch,
        scanNote: scanNote,
        own: true,
        // A refusal as `party` says the request is his own and nothing about the bench: no promise (a read says it when it comes).
        anotherModerator: false,
        decidedAt: decidedAt,
        lastRemovalAt: lastRemovalAt,
        lastRemovalReason: lastRemovalReason,
      );

  /// P6's address for the document — a signed read, opened through the
  /// moderator's own session — or null where the request points at none.
  String? get documentAddress =>
      documentOrdinal == null ? null : '/api/v1/admin/verification/$accountId/document/$documentOrdinal';
}

/// The two lists of the queue (0531): the requests waiting, and the badges that stand. A local pair, not the moderators' shared `QueueTab`, whose
/// `withDeal` is every value of it and would put a verified tab on the properties and the goods.
enum VerificationTab {
  pending('pending'),
  verified('verified');

  const VerificationTab(this.wire);

  /// P4's `status`.
  final String wire;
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

  /// P5's note: its route's cap, and its column's, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 500;

  /// The removal's note: the takedown routes' bound, and this route's (0531), in CODE POINTS: what the route's schema (`maxLength`, Ajv) counts, and not
  /// the UTF-16 units of `String.length` (an emoji is two) nor the letters a reader sees (a letter with its mark is one).
  static const int removalNoteMax = 300;

  /// P4: the requests waiting, oldest first.
  Future<VerificationQueuePage> pending({String? cursor}) => page(VerificationTab.pending, cursor: cursor);

  /// P4 by status: the requests waiting, oldest first, or the badges that stand, the newest given first (0531).
  Future<VerificationQueuePage> page(VerificationTab tab, {String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson('/admin/verification',
        query: <String, Object?>{'status': tab.wire, 'limit': '$pageSize', 'cursor': cursor}, auth: true);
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
  /// `replaced` (a newer submission) or `party` (the request is this moderator's
  /// own: another moderator decides it; no tie routes a request away since 0524),
  /// 403 `forbidden` (no longer stepped up), 409 `conflict` reason `state_changed` (a colleague decided it, or the
  /// automatic check did, since the page was read: nothing is saved).
  ///
  /// [seen] is the status the screen DREW the request in, as the wire says it ([VerificationTab.wire] of the tab the row stood in):
  /// the server refuses the press when the request is no longer in it. Required, with no default.
  Future<void> decide(VerificationRow row, {required bool approve, required String seen, String note = ''}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    await _client.postJson('/admin/verification/${row.accountId}/decision', <String, dynamic>{
      'status': approve ? 'verified' : 'rejected',
      'submissions': row.submissions,
      'note': cut.isEmpty ? null : cut,
      'seenStatus': seen,
    }, auth: true);
  }

  /// 0531: the badge on the submission [row] showed is taken away, with the reason the person reads — trimmed, cut between characters at the route's 300
  /// code points ([cutTextToCodePoints]: the dialog's field stops there too, so a note it let through is never cut here; a caller that did not use the field is).
  /// Refused by name: 404 `not_found` (no request), 409 `conflict` with reason `not_verified` (the badge no longer stands: removed already, or lost by a
  /// rename), `replaced` (a newer submission) or `party` (the badge is this moderator's own: another moderator removes it), 403 `forbidden` (no longer
  /// stepped up).
  Future<void> remove(VerificationRow row, {required String note}) async {
    final String cut = cutTextToCodePoints(note.trim(), removalNoteMax);
    await _client.postJson('/admin/verification/${row.accountId}/removal', <String, dynamic>{
      'submissions': row.submissions,
      'note': cut,
    }, auth: true);
  }
}
