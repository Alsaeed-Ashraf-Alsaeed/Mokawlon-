// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/content_report_model.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';

/// Where a report is filed: Firestore's `reports` on a Firebase build (`ModerationFirestore`), the
/// API's O1 on an API build ([ReportsApi]), chosen by the report sheet.
abstract class ReportFiler {
  /// Files [report]. [reportedId] is the reported account as the API names it; Firestore's report
  /// names the phone ([ContentReport.reportedPhone]) instead. Throws when the report was not filed.
  Future<void> file(ContentReport report, {String reportedId = ''});
}

/// O1, POST /reports: filed by whoever is signed in, or by nobody — a guest may report (0120), so
/// the bearer goes only where there is a session. Signed where there is one, and only signed: a
/// session that ends on the way fails the report, which the sheet says, and is never asked again
/// as a guest — a read's downgrade changes what is shown, a write's would change who filed it. The
/// API answers the report's id and nothing else; the moderators' queue is theirs.
class ReportsApi implements ReportFiler {
  ReportsApi(this._client);

  factory ReportsApi.fromEnvironment() => ReportsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// O1's caps: what its schema refuses past them is cut here to them, between characters
  /// (`cutText`), so a long report is filed rather than refused.
  static const int maxDetails = 500;
  static const int maxContentSummary = 1000;

  /// The account must be one of the API's ([isApiId]); without one O1 has nobody to file against and
  /// nothing is sent. [ContentReport.contentId] goes as O1's contentId where it is an id of the API's
  /// (a quote, a portfolio row, an account) and nowhere otherwise: O1's contentKey is never sent. A
  /// key of any other shape is Firestore's — a date, a document id, a chat between two phones, a
  /// phone (a Firestore profile is filed under one) — and the report keeps what it is sent, so a key
  /// let through by its shape would let a phone through by its spelling.
  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async {
    if (!isApiId(reportedId)) throw ArgumentError.value(reportedId, 'reportedId', 'not an account the API names');
    final String content = report.contentId.trim();
    final bool signed = await _client.hasSession();
    await _client.postJson(
      '/reports',
      <String, dynamic>{
        'reportedUserId': reportedId,
        'kind': report.kind.name,
        'reason': report.reason.name,
        'details': cutText(report.details.trim(), maxDetails),
        'contentId': isApiId(content) ? content : null,
        'contentKey': null,
        'contentSummary': cutText(report.contentSummary, maxContentSummary),
      },
      auth: signed,
    );
  }
}
