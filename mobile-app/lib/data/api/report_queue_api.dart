// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' show max;

import '../models/content_report_model.dart';
import '../models/moderator_offer.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'secure_token_store.dart';

/// One report as O2 answers it, narrowed to what the queue draws. The kind
/// and the reason come with their labels (0120's `report_targets` and
/// `report_reasons`, the same words as [ReportedContentKindLabel] and
/// [ReportReasonLabel]), so a kind this build does not know is still named.
class QueuedReport {
  const QueuedReport({
    required this.id,
    required this.kindLabel,
    this.kind = '',
    this.contentId = '',
    required this.reasonLabel,
    required this.details,
    required this.contentSummary,
    required this.filedAt,
    required this.status,
    required this.resolutionNote,
    required this.reporterName,
    required this.reportedId,
    required this.reportedName,
    required this.othersOpen,
    this.heldPhotos = const <String>[],
    this.routed = false,
    this.inConflict = false,
    this.party = false,
    this.decidedInConflict = false,
  });

  /// Tolerant of missing and wrong-typed fields, as [ContentReport.fromJson]
  /// is: one malformed row must never take down the whole queue.
  factory QueuedReport.fromJson(Map<String, dynamic> j) {
    String str(Object? v) => v is String ? v : '';
    final ReportStatus status = reportStatusFrom(j['status']);
    final int open = j['openAgainstReported'] is num ? (j['openAgainstReported'] as num).toInt() : 0;
    return QueuedReport(
      id: str(j['id']),
      kindLabel: str(j['kindLabel']),
      kind: str(j['kind']),
      contentId: str(j['contentId']),
      reasonLabel: str(j['reasonLabel']),
      details: str(j['details']),
      contentSummary: str(j['contentSummary']),
      filedAt: DateTime.tryParse(str(j['filedAt'])) ?? DateTime(2000),
      status: status,
      resolutionNote: str(j['resolutionNote']),
      // The reporter by NAME (pathwalk round 5, item 43: the server sends no phone, and a phone an older server still sends is not read): trimmed,
      // and kept when blank (an account with no name), but null when the server says none (a guest filed it) or sends anything but a string.
      reporterName: j['reporterName'] is String ? (j['reporterName'] as String).trim() : null,
      reportedId: str(j['reportedId']),
      reportedName: str(j['reportedName']),
      // O2's count is report_queue's open_against_reported (0120): every
      // PENDING report against the account, so a pending row counts itself and
      // a closed one does not (the site's reportRow, which lists pending only).
      othersOpen: max(0, status == ReportStatus.pending ? open - 1 : open),
      // REPORT-HOLD (main2's O2 field): the pictures held while an open report
      // stands; a closed row draws none even if a stale read carried some, as
      // the site does.
      heldPhotos: status == ReportStatus.pending && j['heldPhotos'] is List
          ? <String>[
              for (final Object? u in j['heldPhotos'] as List)
                if (u is String && u.trim().isNotEmpty) u.trim(),
            ].take(maxHeldPhotos).toList()
          : const <String>[],
      // 0399: only a literal true. A server that does not send the field is an older one, which has never said a
      // report was routed away, so the buttons stay (and its 409 still flips the card, see [asRouted]).
      routed: j['routed'] == true || j['party'] == true,
      // 0519: the server's own word that the signed-in moderator is tied to a party and may decide anyway, because no other moderator is free
      // (Decision W's deadlock permit, read ahead). Only a literal true, and never together with `routed`: a server that says both is read as
      // routed, the safer card (no verdict offered). An older server never sends it, and its door lets the same decision through unwarned.
      inConflict: j['inConflict'] == true && j['routed'] != true && j['party'] != true,
      // 0519: the signed-in moderator is himself the reported party or the reporter: a party never decides, deadlock or not, and the card says
      // THAT. Only a literal true; the server sends it together with `routed` (the door refuses), and the card draws the party's sentence.
      party: j['party'] == true,
      // 0519: the decision that stands on this report was made by a moderator tied to a party, because no other moderator was free (the server's word:
      // a free moderator's later decision, or a reopen, clears it from the card; the column behind it is never cleared).
      decidedInConflict: j['decidedInConflict'] == true,
    );
  }

  /// O2's cap on [heldPhotos].
  static const int maxHeldPhotos = 10;

  final String id;
  final String kindLabel;

  /// What was reported, by the wire's own word (`offer`, `chatMessage`, `askedService` …), and its address when it has one: an
  /// offer's is the offer's id, which a moderator opens the offer's whole path by. '' where the server sent none.
  final String kind;
  final String contentId;
  final String reasonLabel;

  /// What the reporter typed. May be empty.
  final String details;

  /// The reported words, captured when the report was filed.
  final String contentSummary;
  final DateTime filedAt;
  final ReportStatus status;
  final String resolutionNote;

  /// The reporter's NAME, for the card's «المُبلِّغ: …» line. null for a guest's report (no reporter account: the card draws no reporter part);
  /// '' for an account whose name is blank (the card says «بدون اسم»). No phone: the server sends none.
  final String? reporterName;

  /// The reported account; empty for a report against no account.
  final String reportedId;

  /// '' for an account with a blank name, and for a report against no account (told apart by [reportedId]).
  final String reportedName;

  /// The OTHER reports still open against the same account, this one not
  /// counted.
  final int othersOpen;

  /// The pictures the contractor dropped from the reported project while this
  /// report was open (B6 edit or B5 removal), newest first, at most ten. Empty
  /// for any other report, and once the report closes.
  final List<String> heldPhotos;

  /// Another moderator must decide this report: the signed-in moderator is tied to a party of it (0399's
  /// `reports_routed_away`, the door's own refusal read ahead), or a press was answered 409 `routed` meanwhile.
  /// The card says so and offers no verdict.
  final bool routed;

  /// The signed-in moderator is tied to a party of this report and may decide it ANYWAY, because no other live moderator is free (0519's
  /// `reports_decidable_despite_tie`): the card warns before the press, in the server's word and not the app's guess. The verdicts stay, and
  /// the decision is recorded with that note and told to the owner.
  final bool inConflict;

  /// The signed-in moderator IS the reported party or the reporter (0519's `reports_party_to`): a party never decides this report, whoever else
  /// is or is not free, so the card says so, in its own sentence and not «another moderator decides» (which may be false: nobody else may be able
  /// to). The verdicts are not offered.
  final bool party;

  /// The decision that stands on this report was made by a moderator tied to a party, because no other moderator was free (0519): the record,
  /// which names nobody. A free moderator's later decision clears it from the card, so a closed row says it only of the decision it shows.
  final bool decidedInConflict;

  /// This row once another open report against the same account is decided:
  /// one fewer besides itself, never below none.
  QueuedReport oneFewerOpen() => _with(othersOpen: max(0, othersOpen - 1));

  /// This row once a press was refused as routed: the same report, now known to be another moderator's (so a free moderator exists now, and
  /// the warning that none did is gone).
  QueuedReport asRouted() => _with(routed: true, inConflict: false);

  /// This row once a press was refused as a party's: the same report, now known to be one the moderator may never decide (a tie made since the
  /// read, or an older server that never said it).
  QueuedReport asParty() => _with(routed: true, inConflict: false, party: true);

  /// One copy for both, so a field added to the row cannot be kept by one of them and dropped by the other.
  QueuedReport _with({int? othersOpen, bool? routed, bool? inConflict, bool? party}) => QueuedReport(
        id: id,
        kindLabel: kindLabel,
        kind: kind,
        contentId: contentId,
        reasonLabel: reasonLabel,
        details: details,
        contentSummary: contentSummary,
        filedAt: filedAt,
        status: status,
        resolutionNote: resolutionNote,
        reporterName: reporterName,
        reportedId: reportedId,
        reportedName: reportedName,
        othersOpen: othersOpen ?? this.othersOpen,
        heldPhotos: heldPhotos,
        routed: routed ?? this.routed,
        inConflict: inConflict ?? this.inConflict,
        party: party ?? this.party,
        decidedInConflict: decidedInConflict,
      );
}

/// One page of a tab, newest filed first, and where the next begins (null: the end).
class ReportQueuePage {
  const ReportQueuePage(this.rows, this.nextCursor);
  final List<QueuedReport> rows;
  final String? nextCursor;
}

/// The moderators' queue of content reports over the API (O2, O3), behind the
/// `elevated` guard: a sign-in not stepped up is refused 403 `forbidden`,
/// reason `not_elevated`. The site's half is `reportQueueApi.ts`
/// (webapp/src/lib/models/reportQueueApi.ts).
class ReportQueueApi {
  ReportQueueApi(this._client);

  factory ReportQueueApi.fromEnvironment() => ReportQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// A page of a tab: O2's default, as the site reads it.
  static const int pageSize = 20;

  /// O3's note: its route's cap, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 300;

  /// O2: the reports in [status], newest filed first. O2 serves the three
  /// tabs one at a time; there is no "all".
  Future<ReportQueuePage> page(ReportStatus status, {String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson('/admin/reports',
        query: <String, Object?>{'status': status.name, 'limit': '$pageSize', 'cursor': cursor}, auth: true);
    final List<QueuedReport> rows = json['items'] is List
        ? <QueuedReport>[
            for (final Object? item in json['items'] as List)
              if (item is Map) QueuedReport.fromJson(Map<String, dynamic>.from(item)),
          ]
        : <QueuedReport>[];
    final Object? next = json['nextCursor'];
    return ReportQueuePage(rows, next is String && next.isNotEmpty ? next : null);
  }

  /// A moderator's read of one offer's whole path (`GET /admin/applications/:appId`, 0513), opened from the report card of an offer:
  /// the offer, its rounds, every step with what it was before, and every message the contractor wrote. Refused by name: 403
  /// `forbidden` (not stepped up: the same for an offer that is not there), 404 `not_found` (a moderator, no such offer).
  Future<ModeratorOffer> offer(String appId) async =>
      ModeratorOffer.fromJson(await _client.getJson('/admin/applications/${Uri.encodeComponent(appId)}', auth: true));

  /// O3: closes the report as acted on ([resolved]) or as needing nothing,
  /// with the note the next moderator reads — trimmed, cut between
  /// characters, none when empty. No takedown is asked: the Firebase page
  /// took nothing down from here either, and the site sends none. Refused by
  /// name: 404 `not_found` (no such report), 409 `conflict` with reason
  /// `routed` (this moderator is related to a party AND another moderator is
  /// free; with none free the server lets the decision through and records
  /// it, 0519) or `party` (this moderator IS a party of it: never decided,
  /// 0519), 403 `forbidden` (no longer stepped up), 409 `conflict` reason `state_changed`.
  ///
  /// [seen] is the report's status as the screen DREW it (`report.status.name`): the server refuses the press with `state_changed` when the
  /// report has moved (Q3: nothing is saved, nobody is told). Required, with no default. No `takedown` is sent: this page asks none. Since 0536
  /// the server's `same` answer counts it (only the decision that hid the content is the same press: Q3-a head review N-1), so a stale press that asks one
  /// is refused `state_changed` like any other, never answered 200 with nothing taken down.
  Future<void> decide(String id, {required bool resolved, required String seen, String note = ''}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    await _client.postJson('/admin/reports/${Uri.encodeComponent(id)}/resolve', <String, dynamic>{
      'status': resolved ? ReportStatus.resolved.name : ReportStatus.dismissed.name,
      'note': cut.isEmpty ? null : cut,
      'seenStatus': seen,
    }, auth: true);
  }
}
