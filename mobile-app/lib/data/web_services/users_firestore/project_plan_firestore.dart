// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import '../../api/photo_uploads.dart';
import '../../models/rate__model.dart';
import '../../api/plan_store.dart';
import '../../models/project_plan_model.dart';
import '../functions_api.dart';

/// Data access for the staged payment schedule that hangs off one project.
///
/// The whole plan is **one document** at
/// `users/{customerPhone}/askedServices/{serviceDate}/plan/agreement`.
///
/// Read budget, which is the binding constraint on this project:
///
/// * opening the plan is exactly **one** document read, whatever the number of
///   stages — a subcollection would have billed one read per stage, so an
///   eight-stage villa would cost eight reads every time either party looked;
/// * the entry point on the project page costs **zero** extra reads: whether a
///   plan is worth offering is decided from the applications the page has
///   already paid for;
/// * there is no listener anywhere in this file. A live plan would re-bill on
///   every change for both participants for the life of the project, and a
///   payment schedule that refreshes when you pull it is good enough;
/// * the document id is fixed (`agreement`), so there is no query, no
///   `orderBy`, and therefore **no composite index** to go missing in
///   production. A missing index has already taken the chat tab down for every
///   user of this app once.
///
/// A status change costs one read plus one write, because it runs in a
/// transaction. That is deliberate and it is the one place the read budget is
/// knowingly spent: the stages are a list inside a single document, so a blind
/// `set` would silently overwrite whatever the other party changed a second
/// earlier. On a record of who owes whom money, a lost update is not an
/// acceptable trade for one read.
class ProjectPlanFirestore {
  ProjectPlanFirestore({FirebaseFirestore? firestore, FunctionsApi? functions})
      : _injectedDb = firestore,
        _functions = functions ?? FunctionsApi();

  final FirebaseFirestore? _injectedDb;

  /// The three callables that own `stages`. Injectable for the same reason the
  /// Firestore handle is: a test must be able to stand in for the server.
  final FunctionsApi _functions;

  /// Bound lazily, never in the initializer list.
  ///
  /// `FirebaseFirestore.instance` throws if Firebase has not been initialised
  /// yet, and an initializer-list binding made that throw at *construction* —
  /// so building a cubit (which constructs these eagerly as field defaults)
  /// required a live Firebase before a single method was called. That turned an
  /// initialisation failure into a crash on a screen that may never touch the
  /// database, and it made the pure logic in the cubits untestable.
  ///
  /// Resolving on first use keeps injection working for tests and defers the
  /// throw to the call that actually needs a database.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  /// Fixed document id. One plan per project, and two people opening it at the
  /// same moment converge on the same document instead of racing to create two.
  static const String _planDocId = 'agreement';

  DocumentReference<Map<String, dynamic>> _planRef({
    required String customerPhone,
    required String serviceDate,
  }) {
    if (customerPhone.isEmpty || serviceDate.isEmpty) {
      throw ArgumentError(
        'A project plan needs both a customer phone and a service date.',
      );
    }
    return dB
        .collection('users')
        .doc(customerPhone)
        .collection('askedServices')
        .doc(serviceDate)
        .collection('plan')
        .doc(_planDocId);
  }

  /// The plan for one project, or `null` when none has been drafted yet.
  ///
  /// `null` is the normal state for most projects, not an error — every project
  /// posted before this feature shipped has no plan document, and the UI treats
  /// that as "no plan yet" rather than as a failure.
  Future<ProjectPlan?> fetchPlan({
    required String customerPhone,
    required String serviceDate,
  }) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot =
        await _planRef(customerPhone: customerPhone, serviceDate: serviceDate)
            .get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return ProjectPlan.fromJson(data);
  }

  /// Creates or replaces the agreed stages.
  ///
  /// Only the customer who owns the project edits the structure, so this writes
  /// the stage list wholesale. Editing the stages **clears the contractor's
  /// acceptance**: if the amounts change after they agreed, they have to agree
  /// again, otherwise "accepted" on the contractor's screen would silently come
  /// to mean something they never saw.
  ///
  /// Failures propagate — the caller must not report success before the write
  /// lands.
  Future<void> savePlan({
    required String customerPhone,
    required String serviceDate,
    required ProjectPlan plan,
    required bool resetAcceptance,
  }) async {
    final String now = DateTime.now().toString();
    final Map<String, dynamic> data = plan.toJson();
    data['updatedAt'] = now;
    if (data['createdAt'] == '') data['createdAt'] = now;
    if (resetAcceptance) {
      data['acceptedByContractor'] = false;
      data['acceptedAt'] = '';
    }
    // `stages` is server-owned and goes through `savePlanStages` below; the
    // rules refuse it from here. Everything else on the document — the
    // contractor's identity, the acceptance flags — stays the customer's to
    // write, and the rules still check it.
    data.remove('stages');

    // `merge: true` so a field a newer build adds is not wiped by an older one.
    await _planRef(customerPhone: customerPhone, serviceDate: serviceDate)
        .set(data, SetOptions(merge: true));

    // Only what the customer may assert. Each stage's status, note and
    // photographs are matched by id and kept server-side, so a plan edit
    // cannot carry a status change with it.
    await _functions.savePlanStages(
      customerPhone: customerPhone,
      serviceDate: serviceDate,
      stages: plan.stages
          .map((ProjectStage s) => <String, dynamic>{
                'id': s.id,
                'title': s.title,
                'amount': s.amount,
                'dueAt': s.dueAt,
              })
          .toList(),
    );
  }

  /// Records the contractor's agreement to the plan as it currently stands.
  ///
  /// Two fields only, merged in, so it cannot disturb the stage list.
  Future<String> acceptPlan({
    required String customerPhone,
    required String serviceDate,
  }) async {
    final String now = DateTime.now().toString();
    await _planRef(customerPhone: customerPhone, serviceDate: serviceDate).set(
      <String, dynamic>{
        'acceptedByContractor': true,
        'acceptedAt': now,
        'updatedAt': now,
      },
      SetOptions(merge: true),
    );
    return now;
  }

  /// Records that one side has rated the other for this project.
  ///
  /// One field, merged, so it cannot disturb the stage list — and so the two
  /// sides' flags can never overwrite each other when both rate at once.
  /// Written *after* the rating itself lands on the other party's user
  /// document: a flag set first would suppress the prompt for a rating that
  /// never got stored.
  Future<void> markRated({
    required String customerPhone,
    required String serviceDate,
    required bool byCustomer,
  }) async {
    await _planRef(customerPhone: customerPhone, serviceDate: serviceDate).set(
      <String, dynamic>{
        byCustomer ? 'ratedByCustomer' : 'ratedByContractor': true,
        'updatedAt': DateTime.now().toString(),
      },
      SetOptions(merge: true),
    );
  }

  /// Records that this project has been counted into the contractor's
  /// completed-work total, so it can never be counted twice.
  ///
  /// Written *after* the contractor's document is updated, for the same reason
  /// [markRated] is: a flag set first would permanently suppress a count that
  /// never landed.
  Future<void> markJobRecorded({
    required String customerPhone,
    required String serviceDate,
  }) async {
    await _planRef(customerPhone: customerPhone, serviceDate: serviceDate).set(
      <String, dynamic>{
        'jobRecorded': true,
        'updatedAt': DateTime.now().toString(),
      },
      SetOptions(merge: true),
    );
  }

  /// Moves one stage to [next], validated against the **server's** copy.
  ///
  /// Re-reading inside the transaction is what makes a double tap, a stale
  /// screen, or both parties acting at once safe: the move is re-checked
  /// against whatever the document actually says at commit time, not against
  /// what this device last saw. A stage that somebody else has already advanced
  /// throws [StateError] instead of silently skipping a step — and, on a
  /// payment record, skipping "approved" straight to "paid" is exactly the kind
  /// of silent skip that starts an argument.
  ///
  /// [note] is what the acting party said about this move — optional, and
  /// stored on the stage rather than in a history, because this plan is one
  /// document on purpose. See [ProjectStage.note].
  ///
  /// Returns the timestamp written onto the stage.
  Future<String> updateStageStatus({
    required String customerPhone,
    required String serviceDate,
    required String stageId,
    required StageStatus next,
    String note = '',
    List<String> photos = const <String>[],
  }) async {
    // Through the server, which owns `stages`.
    //
    // This used to be a client transaction that read the plan, checked
    // `canAdvance`, and wrote the WHOLE array back. Two things were wrong with
    // that and neither could be fixed here: `canAdvance` ran on the device of
    // somebody with a reason to lie — a contractor could approve and pay their
    // own work — and rewriting the whole array reverted any stage the other
    // party had moved since this device last read the plan, along with its
    // note and evidence.
    //
    // `moveProjectStage` does the same read-check-write inside a transaction
    // server-side, against the matrix in `backend/functions/index.js`, and touches only
    // the stage being moved. `firestore.rules` now refuses `stages` from every
    // client, so this is not merely the preferred path — it is the only one.
    await _functions.moveProjectStage(
      customerPhone: customerPhone,
      serviceDate: serviceDate,
      stageId: stageId,
      next: next.name,
      note: note,
      photos: photos,
    );
    return DateTime.now().toString();
  }

  /// Removes the plan entirely. Used when the customer wants to start over.
  Future<void> deletePlan({
    required String customerPhone,
    required String serviceDate,
  }) async {
    await _planRef(customerPhone: customerPhone, serviceDate: serviceDate)
        .delete();
  }
}

/// `PlanStore` over Firestore (E): [ProjectPlanFirestore]'s calls, bound to one project's path —
/// the same reads and writes the cubit made before the seam, in the same order. The phone tells
/// the other party and records the finished job, so both capabilities are false.
class FirestorePlanStore implements PlanStore {
  FirestorePlanStore(this._firestore, {required this.customerPhone, required this.serviceDate});

  final ProjectPlanFirestore _firestore;
  final String customerPhone;
  final String serviceDate;

  @override
  bool get tellsTheOtherParty => false;

  @override
  bool get completesTheProject => false;

  @override
  num? get maxStageAmount => null;

  @override
  bool get editsFinished => true;

  @override
  bool get takesPhotos => true;

  @override
  bool get ratesAtCompletion => true;

  /// The cubit files Firestore's ratings itself, by the other party's phone.
  @override
  bool get filesRatings => false;

  @override
  Future<void> rate(RateModel review) => throw UnsupportedError('Firestore\'s ratings are filed by phone, by the cubit');

  @override
  Future<ProjectPlan?> fetch() => _firestore.fetchPlan(customerPhone: customerPhone, serviceDate: serviceDate);

  /// The draft is what the store now holds: the write is a merge of it, and nothing comes back.
  @override
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance}) async {
    await _firestore.savePlan(
        customerPhone: customerPhone, serviceDate: serviceDate, plan: draft, resetAcceptance: resetAcceptance);
    return draft;
  }

  @override
  Future<String> accept(ProjectPlan plan) => _firestore.acceptPlan(customerPhone: customerPhone, serviceDate: serviceDate);

  @override
  Future<String> move(ProjectStage stage, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]}) =>
      _firestore.updateStageStatus(
          customerPhone: customerPhone, serviceDate: serviceDate, stageId: stage.id, next: next, note: note, photos: photos.urls);

  @override
  Future<void> markRated({required bool byCustomer}) =>
      _firestore.markRated(customerPhone: customerPhone, serviceDate: serviceDate, byCustomer: byCustomer);

  @override
  Future<void> markJobRecorded() => _firestore.markJobRecorded(customerPhone: customerPhone, serviceDate: serviceDate);
}
