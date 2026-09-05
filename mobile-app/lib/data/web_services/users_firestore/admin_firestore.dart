import 'package:cloud_firestore/cloud_firestore.dart';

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
    DocumentSnapshot<Object?>? startAfter,
    int limit = pageSize,
  }) async {
    Query<Map<String, dynamic>> query = _reports;
    if (status != null) {
      query = query.where('status', isEqualTo: status.name);
    }
    query = query.orderBy('createdAt', descending: true).limit(limit);
    if (startAfter != null) query = query.startAfterDocument(startAfter);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();
    // An empty page keeps the cursor it was asked from. Nulling it there sent
    // the next "load more" back to page one and re-listed every report
    // already on screen. A fresh first page (no [startAfter]) still resets.
    _reportCursor = snapshot.docs.isNotEmpty
        ? snapshot.docs.last
        : (startAfter == null ? null : _reportCursor);
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            ContentReport.fromJson(doc.data(), id: doc.id))
        .toList();
  }

  /// Cursor of the last [fetchReports] page, for the caller's "load more".
  DocumentSnapshot<Object?>? _reportCursor;
  DocumentSnapshot<Object?>? get reportCursor => _reportCursor;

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
