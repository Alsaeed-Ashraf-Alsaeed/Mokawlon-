// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/complaint.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'secure_token_store.dart';

/// One case as Q7 answers it, narrowed to what the register's card draws.
/// The category, the status and the action are named by the app's own
/// vocabularies ([ComplaintCategory], [ComplaintStatus], [ComplaintAction]),
/// as the Firebase app's page named them and the site names them. The clock is the door's: its
/// Arabic duration, overdue and paused, as only the server can count them.
///
/// Not carried, because no route opens it: the sealed national id. The text,
/// the timeline and the files are the case's FILE (Q8, [ComplaintFile]), read
/// when the moderator opens it, so a page of twenty is not twenty more reads.
class QueuedComplaint {
  const QueuedComplaint({
    required this.caseNumber,
    required this.status,
    required this.isOpen,
    required this.category,
    required this.subject,
    required this.complainantName,
    required this.complainantPhone,
    required this.againstPhone,
    required this.againstId,
    required this.registeredAt,
    required this.dueAt,
    required this.closedAt,
    required this.clock,
    required this.overdue,
    required this.paused,
    required this.lastAction,
    required this.appealCount,
    required this.evidenceCount,
    required this.stageCount,
    required this.stuck,
    required this.routed,
  });

  /// Tolerant of missing and wrong-typed fields, as [QueuedReport.fromJson]
  /// is: one malformed row must never take down the whole register.
  factory QueuedComplaint.fromJson(Map<String, dynamic> j) {
    String str(Object? v) => v is String ? v : '';
    int count(Object? v) => v is num ? v.toInt() : 0;
    final String against = str(j['againstId']);
    return QueuedComplaint(
      caseNumber: str(j['caseNumber']),
      status: ComplaintStatus.fromKey(j['status'] as String?),
      isOpen: j['isOpen'] == true,
      category: ComplaintCategory.fromKey(j['category'] as String?),
      subject: str(j['subject']),
      complainantName: str(j['complainantName']),
      complainantPhone: str(j['complainantPhone']),
      againstPhone: str(j['againstPhone']).trim(),
      againstId: against.isEmpty ? null : against,
      registeredAt: DateTime.tryParse(str(j['registeredAt'])),
      dueAt: DateTime.tryParse(str(j['dueAt'])),
      closedAt: DateTime.tryParse(str(j['closedAt'])),
      clock: str(j['elapsedLabel']),
      overdue: j['overdue'] == true,
      paused: j['paused'] == true,
      lastAction: ComplaintAction.fromKey(j['lastAction'] as String?),
      appealCount: count(j['appealCount']),
      evidenceCount: count(j['evidenceCount']),
      stageCount: count(j['stageCount']),
      // 0529: only a literal true, as `stuck` is. Never together with `stuck`: a server that says both is read as routed, the safer card
      // (no move offered); an older server never sends it, and its 409 `routed` still flips the card ([asRouted]).
      stuck: j['stuck'] == true && j['routed'] != true,
      routed: j['routed'] == true,
    );
  }

  final String caseNumber;
  final ComplaintStatus status;

  /// Still the platform's to answer (0130's `complaint_statuses.is_open`).
  final bool isOpen;
  final ComplaintCategory category;
  final String subject;
  final String complainantName;
  final String complainantPhone;

  /// The party complained about; empty when the case names none.
  final String againstPhone;

  /// Their account, when they have one: what links their page.
  final String? againstId;
  final DateTime? registeredAt;
  final DateTime? dueAt;
  final DateTime? closedAt;

  /// The door's clock (0130's `complaint_clock`): business time, the pauses
  /// taken out, and frozen at closure.
  final String clock;
  final bool overdue;

  /// The clock is stopped: the case waits on the complainant.
  final bool paused;
  final ComplaintAction lastAction;
  final int appealCount;
  final int evidenceCount;
  final int stageCount;

  /// No live moderator without a connection to the case exists (0282): the
  /// register's deadlock, which lets a connected one decide it.
  final bool stuck;

  /// THIS moderator is connected to a party of the case and another moderator is free, so the door will refuse him a move (`routed` 409,
  /// 0529): the server's word, about the caller, asked per row. The card says so before any press and offers no move.
  final bool routed;

  /// This row once a press was refused as routed: the same case, now known to be another moderator's (a tie made since the read, or a
  /// server that never sent the flag), so the deadlock warning is gone with it.
  QueuedComplaint asRouted() => QueuedComplaint(
        caseNumber: caseNumber,
        status: status,
        isOpen: isOpen,
        category: category,
        subject: subject,
        complainantName: complainantName,
        complainantPhone: complainantPhone,
        againstPhone: againstPhone,
        againstId: againstId,
        registeredAt: registeredAt,
        dueAt: dueAt,
        closedAt: closedAt,
        clock: clock,
        overdue: overdue,
        paused: paused,
        lastAction: lastAction,
        appealCount: appealCount,
        evidenceCount: evidenceCount,
        stageCount: stageCount,
        stuck: false,
        routed: true,
      );
}

/// A case's file, as Q8 (and Q9's answer) carries it: what the queue's row
/// does not.
class ComplaintFile {
  const ComplaintFile({
    required this.details,
    required this.email,
    required this.reference,
    required this.fromApp,
    required this.resolutionNote,
    required this.timeline,
    required this.evidence,
  });

  factory ComplaintFile.fromJson(String caseNumber, Map<String, dynamic> j) {
    String str(Object? v) => v is String ? v : '';
    List<Map<String, dynamic>> maps(Object? v) => v is List
        ? <Map<String, dynamic>>[for (final Object? x in v) if (x is Map) Map<String, dynamic>.from(x)]
        : <Map<String, dynamic>>[];
    int whole(Object? v) => v is num ? v.toInt() : 0;
    return ComplaintFile(
      details: str(j['details']),
      email: str(j['complainantEmail']).trim(),
      reference: str(j['reference']).trim(),
      fromApp: j['source'] == 'app',
      resolutionNote: str(j['resolutionNote']),
      timeline: <ComplaintFileStage>[
        for (final Map<String, dynamic> t in maps(j['timeline']))
          ComplaintFileStage(
            at: DateTime.tryParse(str(t['at'])),
            statusLabel: ComplaintStatus.moderatorWords(str(t['status']), str(t['statusLabel'])),
            actionLabel: str(t['actionLabel']),
            note: str(t['note']),
            internal: t['public'] != true,
          ),
      ],
      evidence: <ComplaintEvidence>[
        for (final Map<String, dynamic> e in maps(j['evidence']))
          ComplaintEvidence(
            caseNumber: caseNumber,
            ordinal: whole(e['ordinal']),
            name: str(e['name']),
            contentType: str(e['contentType']),
            completed: e['completed'] == true,
          ),
      ],
    );
  }

  final String details;

  /// Empty when the complainant gave none.
  final String email;

  /// The advert the case is about, as the complainant typed it; may be empty.
  final String reference;

  /// Filed from the app (otherwise from the site).
  final bool fromApp;

  /// The text the complainant reads now: drawn in a closed case's record. The note box never starts from it (it is the last
  /// move's words, and the next move sends what the box holds); an open case's stage notes are in [timeline].
  final String resolutionNote;
  final List<ComplaintFileStage> timeline;
  final List<ComplaintEvidence> evidence;
}

/// One stage of a case's history, the internal ones among them.
class ComplaintFileStage {
  const ComplaintFileStage({
    required this.at,
    required this.statusLabel,
    required this.actionLabel,
    required this.note,
    required this.internal,
  });

  final DateTime? at;
  final String statusLabel;
  final String actionLabel;
  final String note;

  /// Not shown to the complainant (`public` false).
  final bool internal;
}

/// One of a case's files: up to five, a picture or a PDF (0130's
/// `complaint_evidence`).
class ComplaintEvidence {
  const ComplaintEvidence({
    required this.caseNumber,
    required this.ordinal,
    required this.name,
    required this.contentType,
    required this.completed,
  });

  final String caseNumber;
  final int ordinal;
  final String name;
  final String contentType;

  /// The upload finished; an unfinished one has no file to open.
  final bool completed;

  bool get isPicture => contentType.startsWith('image/');

  /// Q8's file door: a 302 to a GET signed for five minutes, asked through
  /// [ApiClient.location] — one of [ApiClient.signedReadShapes].
  String get address => '/api/v1/admin/complaints/$caseNumber/evidence/$ordinal';
}

/// One page of the register, newest registered first, and where the next
/// begins (null: the end).
class ComplaintQueuePage {
  const ComplaintQueuePage(this.rows, this.nextCursor);
  final List<QueuedComplaint> rows;
  final String? nextCursor;
}

/// A case as it now stands: its row and its file (Q8, or Q9's answer).
class ComplaintCase {
  const ComplaintCase(this.row, this.file);
  final QueuedComplaint row;
  final ComplaintFile file;
}

/// The moderators' complaints register over the API (Q7–Q9), behind the
/// `elevated` guard: a sign-in not stepped up is refused 403 `forbidden`,
/// reason `not_elevated`. The site's half is `complaintQueueApi.ts`
/// (webapp/src/lib/models/complaintQueueApi.ts).
class ComplaintQueueApi {
  ComplaintQueueApi(this._client);

  factory ComplaintQueueApi.fromEnvironment() => ComplaintQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// A page: Q7's default, as the site reads it.
  static const int pageSize = 20;

  /// Q9's note: its route's cap and its column's, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 1000;

  /// Q7: the open half ([open] true) or the closed half, newest registered
  /// first.
  Future<ComplaintQueuePage> page({required bool open, String? cursor}) async {
    final Map<String, dynamic> json = await _client.getJson('/admin/complaints',
        query: <String, Object?>{'open': '$open', 'limit': '$pageSize', 'cursor': cursor}, auth: true);
    final List<QueuedComplaint> rows = json['items'] is List
        ? <QueuedComplaint>[
            for (final Object? item in json['items'] as List)
              if (item is Map) QueuedComplaint.fromJson(Map<String, dynamic>.from(item)),
          ]
        : <QueuedComplaint>[];
    final Object? next = json['nextCursor'];
    return ComplaintQueuePage(rows, next is String && next.isNotEmpty ? next : null);
  }

  /// Q8: the case, whole. Refused by name: 404 `not_found`, 403 `forbidden`.
  Future<ComplaintCase> file(String caseNumber) async =>
      _case(caseNumber, await _client.getJson('/admin/complaints/${Uri.encodeComponent(caseNumber)}', auth: true));

  /// Q9: the move. The door writes the stage, the clock and the message to the
  /// complainant, and answers with the case as it now stands. The note is
  /// trimmed and cut within [noteMax]; an empty one sends none, and the door
  /// keeps the text the complainant has been reading. Refused by name: 404
  /// `not_found`, 409 `conflict` reason `routed` (this moderator is connected
  /// to a party), `closed` (the case was closed since) or `state_changed` (an OPEN case moved to another
  /// stage since the screen drew it: Q3, nothing was saved), 403 `forbidden`, 400 `validation_failed`.
  ///
  /// [seen] is the case's status as the screen DREW it, as the wire says it (`row.status.key`: `received`, `inReview`,
  /// `awaitingComplainant` or `appealed`). Required, with no default.
  Future<ComplaintCase> decide(String caseNumber,
      {required ComplaintStatus status, required ComplaintAction action, required String seen, String note = ''}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    final Map<String, dynamic> json = await _client.postJson(
        '/admin/complaints/${Uri.encodeComponent(caseNumber)}/decision',
        <String, dynamic>{'status': status.key, 'action': action.key, 'note': cut.isEmpty ? null : cut, 'seenStatus': seen},
        auth: true);
    final Object? complaint = json['complaint'];
    return _case(caseNumber, complaint is Map ? Map<String, dynamic>.from(complaint) : <String, dynamic>{});
  }

  ComplaintCase _case(String caseNumber, Map<String, dynamic> json) {
    final QueuedComplaint row = QueuedComplaint.fromJson(json);
    final String number = row.caseNumber.isEmpty ? caseNumber : row.caseNumber;
    return ComplaintCase(row, ComplaintFile.fromJson(number, json));
  }
}
