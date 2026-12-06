// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/content_report_model.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'content_ref.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';

/// Where a report is filed: the API's O1 ([ReportsApi]). A seam, so a test hands the report sheet a
/// filer of its own.
abstract class ReportFiler {
  /// Files [report]. [reportedId] is the reported account as the API names it. Throws when the
  /// report was not filed.
  Future<void> file(ContentReport report, {String reportedId = ''});

  /// Files a report on [content] (O1b), from a page that names nobody: the server finds whom it is about.
  /// Throws when the report was not filed.
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details});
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

  /// O1's caps, in CODE POINTS (Ajv `maxLength` counts them): what its schema refuses past them is cut here to
  /// them, between characters (`cutTextToCodePoints`), so a long report is filed rather than refused.
  static const int maxDetails = 500;
  static const int maxContentSummary = 1000;

  /// The account must be one of the API's ([isApiId]); without one O1 has nobody to file against and
  /// nothing is sent. [ContentReport.contentId] goes as O1's contentId where it is an id of the API's
  /// (a quote, a portfolio row, an account) and nowhere otherwise: O1's contentKey is never sent. A
  /// key of any other shape is Firestore's — a date, a document id, a chat between two phones, a
  /// phone (a Firestore profile was filed under one) — and the report keeps what it is sent, so a key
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
        'details': cutTextToCodePoints(report.details.trim(), maxDetails),
        'contentId': isApiId(content) ? content : null,
        'contentKey': null,
        'contentSummary': cutTextToCodePoints(report.contentSummary, maxContentSummary),
      },
      auth: signed,
    );
  }

  /// O1b, POST /reports/by-content: the content's one field ([ContentRef.body]), the reason and the words, signed
  /// as [file] is. Nothing of the content's summary is sent: the server takes the content's own, as it stands
  /// (REPORT-BY-CONTENT). Content the caller cannot open is a 404, the caller's own a 409 `self`, the meter a 429.
  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async {
    if (!isApiId(content.id)) throw ArgumentError.value(content.id, 'content', 'not content the API names');
    final bool signed = await _client.hasSession();
    await _client.postJson(
      '/reports/by-content',
      <String, dynamic>{...content.body, 'reason': reason.name, 'details': cutTextToCodePoints(details.trim(), maxDetails)},
      auth: signed,
    );
  }
}
