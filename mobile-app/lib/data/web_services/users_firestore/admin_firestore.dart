// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/page.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;

import '../../models/complaint.dart';
import '../../models/content_report_model.dart';
import '../../models/verification.dart';
import 'session.dart';

/// The moderators' triage reads and writes: content reports, and verification
/// requests waiting on a human.
///
/// Every call here lands on collections that are `allow read: if false` to
/// ordinary clients — only the `isModerator()` branch in the rules lets these
/// through, so a non-moderator calling in gets `permission-denied`, not data.
/// The page checks `Moderators.phones` before drawing anything, but the rules
/// are what actually hold the door.
class AdminFirestore {
  AdminFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  static const int pageSize = 30;

  // ---------------------------------------------------------------- reports

  CollectionReference<Map<String, dynamic>> get _reports =>
      dB.collection('reports');

  /// One page of reports, newest first, optionally narrowed to one status.
  ///
  /// Filtered server-side on the exact string the create rule requires every
  /// report to carry, so no composite index beyond (status, createdAt) is
  /// needed — and that one is declared in `firestore.indexes.json`.
  Future<List<ContentReport>> fetchReports({
    ReportStatus? status,
    PageCursor? startAfter,
    int limit = pageSize,
  }) async {
    Query<Map<String, dynamic>> query = _reports;
    if (status != null) {
      query = query.where('status', isEqualTo: status.name);
    }
    query = query.orderBy('createdAt', descending: true).limit(limit);
    if (startAfter != null) query = query.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();
    // An empty page keeps the cursor it was asked from. Nulling it there sent
    // the next "load more" back to page one and re-listed every report
    // already on screen. A fresh first page (no [startAfter]) still resets.
    _reportCursor = snapshot.docs.isNotEmpty
        ? PageCursor(snapshot.docs.last)
        : (startAfter == null ? null : _reportCursor);
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            ContentReport.fromJson(doc.data(), id: doc.id))
        .toList();
  }

  /// Cursor of the last [fetchReports] page, for the caller's "load more".
  PageCursor? _reportCursor;
  PageCursor? get reportCursor => _reportCursor;

  /// Closes one report: what was decided, by whom, when, and (optionally) what
  /// was done about it.
  ///
  /// Writes only the triage fields — the rules refuse a moderator touching the
  /// reporter's own words, and this method is shaped to never try.
  Future<void> resolveReport({
    required String reportId,
    required ReportStatus status,
    String note = '',
  }) async {
    final String? me = Session.phone;
    if (me == null || me.isEmpty) {
      throw StateError('Resolving a report requires a signed-in moderator.');
    }
    await _reports.doc(reportId).update(<String, dynamic>{
      'status': status.name,
      'resolvedBy': me,
      'resolvedAt': DateTime.now().toString(),
      'resolutionNote': note.trim(),
    });
  }

  // ------------------------------------------------------------- complaints

  CollectionReference<Map<String, dynamic>> get _complaints =>
      dB.collection('complaints');

  /// One page of the complaints register.
  ///
  /// Ordered oldest-first for the open half and newest-first for the closed
  /// one, because the two are read for opposite reasons: the open queue is
  /// work against a five-business-day commitment, so the case waiting longest
  /// must be the one that survives the page limit; the closed half is a
  /// record, and what a person looks for in a record is what happened last.
  ///
  /// Served by the `(status, createdAt)` index already declared for this
  /// collection in `firestore.indexes.json`.
  Future<List<AdminComplaint>> fetchComplaints({
    required List<ComplaintStatus> statuses,
    bool newestFirst = false,
    PageCursor? startAfter,
    int limit = pageSize,
  }) async {
    Query<Map<String, dynamic>> query = _complaints
        .where('status',
            whereIn: statuses.map((ComplaintStatus s) => s.key).toList())
        .orderBy('createdAt', descending: newestFirst)
        .limit(limit);
    if (startAfter != null) query = query.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();
    // See `fetchReports`: an empty page keeps the cursor it was asked from, so
    // "load more" does not silently restart at page one.
    _complaintCursor = snapshot.docs.isNotEmpty
        ? PageCursor(snapshot.docs.last)
        : (startAfter == null ? null : _complaintCursor);
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            AdminComplaint.fromJson(doc.data(), id: doc.id))
        .toList();
  }

  PageCursor? _complaintCursor;
  PageCursor? get complaintCursor => _complaintCursor;

  /// Moves a complaint, recording the action taken.
  ///
  /// Writes exactly the five keys `firestore.rules` permits a moderator and no
  /// more. Everything the *record* is made of — the timeline stage, the SLA
  /// clock, the processing duration, whether the commitment was met, and the
  /// message to the complainant — is written afterwards by
  /// `onComplaintDecided`, from the server. A moderator decides; the server
  /// records what the decision meant and when.
  ///
  /// [action] is **الإجراءات التي تمت بشأنها**, which المادة الثامنة obliges
  /// the register to carry. A status is not an action: "تمت المعالجة" does not
  /// say whether the advertisement was corrected, removed, or found compliant.
  Future<void> decideComplaint({
    required String caseNumber,
    required ComplaintStatus status,
    required ComplaintAction action,
    String note = '',
  }) async {
    // `Session.phone` is `FirebaseAuth.currentUser.uid` — the same value the
    // rule reads as `request.auth.uid`, which is what lets the database attest
    // that the moderator making the decision is the one who signed it.
    final String? me = Session.phone;
    if (me == null || me.isEmpty) {
      throw StateError('Deciding a complaint requires a signed-in moderator.');
    }
    await _complaints.doc(caseNumber).update(<String, dynamic>{
      'status': status.key,
      'lastAction': action.key,
      'resolvedBy': me,
      'resolvedAt': DateTime.now().toString(),
      'resolutionNote': note.trim(),
    });
  }

  // ----------------------------------------------------------- verification

  CollectionReference<Map<String, dynamic>> get _verifications =>
      dB.collection('verificationRequests');

  /// Every verification request in [status], oldest submission first — a
  /// queue is worked in the order people joined it.
  ///
  /// Not paginated: the backlog is bounded by how many contractors submit
  /// documents, and a moderator triaging needs the whole queue, not a page.
  /// Capped anyway, so a runaway collection cannot flood the screen.
  Future<List<VerificationRequest>> fetchVerificationRequests({
    VerificationStatus status = VerificationStatus.pending,
  }) async {
    final QuerySnapshot<Map<String, dynamic>> snapshot = await _verifications
        .where('status', isEqualTo: status.name)
        .orderBy('submittedAt')
        .limit(100)
        .get();
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            VerificationRequest.fromJson(doc.data()))
        .toList();
  }

  /// Records a human decision on one verification request.
  ///
  /// Deliberately writes the **request**, never the contractor's user
  /// document: `verificationStatus` on `users/{phone}` is server-owned — the
  /// strongest guarantee the rules make, and the whole reason the badge is
  /// worth anything. The `onVerificationRequestDecided` trigger sees
  /// `decidedBy` land, propagates the outcome to the user document through
  /// the Admin SDK, and notifies the contractor.
  Future<void> decideVerification({
    required VerificationRequest request,
    required bool approve,
    String note = '',
  }) async {
    final String? me = Session.phone;
    if (me == null || me.isEmpty) {
      throw StateError('Deciding a verification requires a moderator.');
    }
    await _verifications.doc(request.contractorPhone).update(<String, dynamic>{
      'status': approve
          ? VerificationStatus.verified.name
          : VerificationStatus.rejected.name,
      'decidedBy': me,
      'decidedAt': DateTime.now().toString(),
      if (note.trim().isNotEmpty) 'note': note.trim(),
    });
  }
}
