// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/json_parsing.dart';
import '../models/project_plan_model.dart';
import 'api_client.dart';
import 'api_messages.dart';
import '../models/rate__model.dart';
import 'project_reviews.dart' show AlreadyReviewedException;
import 'photo_uploads.dart';
import 'plan_store.dart';
import 'secure_token_store.dart';

/// `PlanStore` over the API (E): E1 reads the schedule, E2 drafts it, E3 accepts it at the version
/// the contractor was shown, E4 moves one milestone — every rule the door's (0060, named in
/// 0267). "Not a party" and "no schedule" are ONE answer on every route, 404; on E1 a
/// party asking of its own project reads that as "none drafted yet".
///
/// A refusal reaches the cubit as a `StateError` carrying its sentence, which the cubit prints:
/// the plan's own names are worded here ([planRefusal]), because several are words other routes
/// could use for other things (`finished`, `changed`, `empty`), and one route's `too_many_stages`
/// is the plan's thirty where another's is an offer's twelve.
class ApiPlanStore implements PlanStore {
  ApiPlanStore(this._client, {required this.requestId});

  factory ApiPlanStore.fromEnvironment({required String requestId}) =>
      ApiPlanStore(ApiClient.fromEnvironment(tokens: SecureTokenStore()), requestId: requestId);

  final ApiClient _client;

  /// The project's address.
  final String requestId;

  String get _plan => '/requests/${Uri.encodeComponent(requestId)}/plan';

  /// F4 — the stars, and the text and criteria when there are any; nobody named. The door tells the
  /// other party (0271), so the cubit sends no notice of its own.
  @override
  Future<void> rate(RateModel review) async {
    try {
      await _client.postJson('/requests/${Uri.encodeComponent(requestId)}/reviews', <String, dynamic>{
        'rate': review.rate,
        if (review.body.trim().isNotEmpty) 'body': review.body.trim(),
        if (review.criteria.isNotEmpty)
          'criteria': <String, dynamic>{for (final MapEntry<ReviewCriterion, double> e in review.criteria.entries) e.key.name: e.value},
      }, auth: true);
    } on ApiException catch (e) {
      if (e.code == 'already_reviewed') throw const AlreadyReviewedException();
      // A refusal by name (403, a 409 other than «already reviewed») says the same again: the box closes and the page says it. No
      // network, the server's own fault or a meter is worth another try from the box (the other three rating boxes' rule).
      if (!sendMayBeTriedAgain(e)) throw RatingRefusedException(planRefusal(e));
      throw StateError(planRefusal(e));
    }
  }

  @override
  num? get maxStageAmount => ProjectStage.maxAmount;

  @override
  Future<ProjectPlan?> fetch() async {
    try {
      return planFromApi(await _client.getJson(_plan, auth: true));
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      throw StateError(planRefusal(e));
    }
  }

  /// E2's two caps are refused here too, in the plan's words, before anything is sent: the editor
  /// says them first, and a draft that reached this store past it would otherwise meet E2's
  /// validator, whose 400 is the generic «أحد الحقول غير صحيح» (finder, E-1 L3).
  @override
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance}) {
    if (draft.stages.length > ProjectPlan.maxStages) return Future<ProjectPlan>.error(StateError(kPlanTooManyStages));
    if (draft.stages.any((ProjectStage s) => s.amount > ProjectStage.maxAmount)) {
      return Future<ProjectPlan>.error(StateError(kPlanStageAmountTooLarge));
    }
    return _refused(() async =>
        planFromApi(await _client.sendJson('PUT', _plan, <String, dynamic>{'stages': stagesToApi(draft.stages)}, auth: true)));
  }

  @override
  Future<String> accept(ProjectPlan plan) => _refused(() async {
        final Map<String, dynamic> json =
            await _client.postJson('$_plan/accept', <String, dynamic>{'structureVersion': plan.structureVersion}, auth: true);
        return asString(json['acceptedAt']);
      });

  @override
  Future<String> move(ProjectStage stage, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]}) {
    if (stage.apiId.isEmpty) return Future<String>.error(StateError('لم تعد هذه المرحلة موجودة'));
    final List<String> uploads = <String>[for (final PickedPhoto p in photos) p.uploadId ?? ''];
    // Only an upload this build made can be attached: E5 takes upload ids, and an address alone
    // has none. Refused before anything is sent, rather than filed without its evidence.
    if (uploads.contains('')) return Future<String>.error(StateError('تعذر إرفاق إحدى الصور، أعد رفعها'));
    final String milestone = '$_plan/stages/${Uri.encodeComponent(stage.apiId)}';
    return _refused(() async {
      // The evidence first, then the move: a submission is a claim, and its photographs go with
      // it. E5 sets the whole set; a move with none leaves the set the milestone already has. If
      // the move is then refused, the photographs stay on the milestone, which is not submitted;
      // that is harmless, since a retry sends the whole set again (rev, E-3b-2 note d).
      if (uploads.isNotEmpty) {
        await _client.sendJson('PUT', '$milestone/photos', <String, dynamic>{'uploadIds': uploads}, auth: true);
      }
      // The note always goes, '' included: E4 keeps the milestone's previous note only when it
      // gets none (`coalesce`), so a move sent without one carried the last party's words into
      // this move — a customer's «الصب غير مطابق» on the contractor's resubmission. Firestore's
      // store wrote the note given, empty or not, and so does this one now (finder, E-1 L2).
      await _client.postJson('$milestone/move', <String, dynamic>{'next': next.name, 'note': note.trim()}, auth: true);
      return DateTime.now().toString();
    });
  }

  /// E6, `DELETE /requests/:id/plan`: 204, or 409 `accepted` / `stage_started`, 403 for anyone
  /// but the customer. A 404 is a schedule already gone (closed on the site, say): what the
  /// customer asked for, so the cubit reads back as after a 204.
  @override
  Future<void> close() async {
    try {
      await _client.delete(_plan, auth: true);
    } on ApiException catch (e) {
      if (e.status == 404) return;
      throw StateError(planRefusal(e));
    }
  }

  /// E7, `POST /requests/:id/plan/closing`: the customer asks the contractor to agree to deleting
  /// a schedule they accepted. 200 (a second ask answers the same, with no second notice), or 409
  /// `never_accepted` / `stage_started`. The server tells the contractor.
  @override
  Future<void> askToClose() => _refused(() async {
        await _client.postJson('$_plan/closing', <String, dynamic>{}, auth: true);
      });

  /// E7, `DELETE /requests/:id/plan/closing`: the customer withdraws the ask; 204 even when none
  /// stands. A 404 is a schedule already gone (the contractor agreed meanwhile): the cubit reads
  /// back, and the page says so.
  @override
  Future<void> withdrawCloseAsk() async {
    try {
      await _client.delete('$_plan/closing', auth: true);
    } on ApiException catch (e) {
      if (e.status == 404) return;
      throw StateError(planRefusal(e));
    }
  }

  /// E7, `POST /requests/:id/plan/closing/answer`: the contractor agrees (the schedule is deleted
  /// with its milestones) or refuses (the ask is cleared, nothing else changes). 409 `not_asked`
  /// when the customer withdrew meanwhile. The server tells the customer, with the refusal's
  /// [reason] when there is one (0386, at most [kCloseRefusalReasonMax]; a reason with an
  /// agreement is a 400, so it is never sent with one, and an empty one is not sent at all).
  @override
  Future<void> answerCloseAsk({required bool agree, String reason = ''}) => _refused(() async {
        final String why = reason.trim();
        await _client.postJson('$_plan/closing/answer', <String, dynamic>{
          'agree': agree,
          if (!agree && why.isNotEmpty) 'reason': why,
        }, auth: true);
      });

  Future<T> _refused<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on ApiException catch (e) {
      throw StateError(planRefusal(e));
    }
  }
}

/// The plan's refusals by name, in the words the customer and the contractor act on. Conflict
/// reasons first, then the codes the plan routes give their own meaning; anything else is
/// `apiMessage`'s.
const Map<String, String> kPlanRefusals = <String, String>{
  // E2
  'no_hire': 'خطة المراحل متاحة لمشروع قيد التنفيذ مع مقاول',
  'finished': 'اكتملت خطة هذا المشروع ولم يعد تعديلها ممكنًا',
  'handover_kept': 'لا يمكن تغيير مراحل ما قبل التسليم، تُضاف الأعمال الإضافية بعدها',
  'stage_started_kept': 'لا يمكن حذف مرحلة بدأ تنفيذها',
  'stage_started_frozen': 'لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها',
  // E3
  'empty': 'لا توجد مراحل في الخطة للموافقة عليها',
  'changed': 'تغيّرت الخطة منذ فتحتها، راجعها ثم وافق عليها',
  // E6, the customer deleting a schedule (plan_close, 0376): only before the contractor accepts
  // it and while every milestone is pending. E7 (0385): once accepted, only with the contractor's
  // agreement, asked for and answered while every milestone is pending; no milestone moves while
  // an ask stands.
  'accepted': 'وافق المقاول على الخطة، فلا تُحذف إلا بموافقته',
  'stage_started': 'بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا',
  'never_accepted': 'لم يوافق المقاول على الخطة بعد، فيمكنك حذفها مباشرة',
  'close_asked': 'طلب العميل حذف الخطة، فوافق على الحذف أو ارفضه أولًا',
  'not_asked': 'لم يعد هناك طلب لحذف الخطة',
  // E4
  'unaccepted': 'لم يوافق المقاول على الخطة بعد',
  // E5
  'too_many_photos': 'يمكن إرفاق ست صور بالمرحلة كحد أقصى',
  'duplicate_photo': 'أُرفقت الصورة نفسها مرتين',
  'unknown_photo': 'تعذر إرفاق إحدى الصور، أعد رفعها',
  // A milestone the customer approved or paid on keeps the photographs it was accepted on (0314).
  'evidence_frozen': 'لا يمكن تغيير صور مرحلة بعد اعتمادها',
};

/// The sentence for a plan refusal: a `conflict` by its reason, the plan's own codes by theirs,
/// else `apiMessage`.
String planRefusal(ApiException e) {
  if (e.code == 'conflict' && e.reason != null && kPlanRefusals.containsKey(e.reason)) return kPlanRefusals[e.reason]!;
  // The door's own 422. E2's validator answers thirty-one milestones first, with a 400, so this
  // is reached only if that schema ever lets the list through — kept so the sentence is then the
  // plan's thirty and never an offer's twelve. The editor and `save` say it before sending.
  if (e.code == 'too_many_stages') return kPlanTooManyStages;
  if (e.code == 'move_not_allowed') return 'لا يمكنك نقل هذه المرحلة إلى هذه الحالة';
  if (e.code == 'forbidden') return 'لا تملك صلاحية هذا الإجراء';
  return apiMessage(e);
}

/// The milestones as E2 takes them: each by its key (`id`), with its title, amount and — when it
/// has one — its date as a day.
List<Map<String, dynamic>> stagesToApi(List<ProjectStage> stages) => <Map<String, dynamic>>[
      for (final ProjectStage s in stages)
        <String, dynamic>{
          'id': s.id,
          'title': s.title.trim(),
          'amount': s.amount,
          if (s.dueAt.trim().isNotEmpty) 'dueAt': _day(s.dueAt.trim()),
        },
    ];

/// The date part of a stored due date — E1 serves `YYYY-MM-DD` already. Anything else is sent as
/// it is, for the server to refuse by name: dropping a date would CHANGE the milestone, and on a
/// started one that is a refusal of its own.
String _day(String raw) {
  final String head = raw.length >= 10 ? raw.substring(0, 10) : raw;
  return RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(head) ? head : raw;
}

/// E1's schedule → the app's model. Each milestone keeps its key as `id` (what a redraft matches
/// it by) and its own id as `apiId` (what a move is addressed to); a photograph is whatever
/// address the API gave (a private one is resolved when drawn, `SignedReads`), all of them. `acceptedByContractor` is an acceptance on record; `jobRecorded` is the
/// database's completion. The rated flags are not E1's: the reviews say whether one is written.
ProjectPlan planFromApi(Map<String, dynamic> json) => ProjectPlan(
      apiRequestId: asString(json['requestId']),
      structureVersion: asString(json['structureVersion']),
      myRole: asString(json['myRole']),
      contractorId: asString(json['contractorId']),
      contractorPhone: '',
      contractorName: asNonEmptyString(json['contractorName'], fallback: 'المقاول'),
      acceptedByContractor: json['acceptedAt'] != null,
      acceptedAt: asString(json['acceptedAt']),
      acceptedTotal: json['acceptedTotal'] is num ? json['acceptedTotal'] as num : null,
      closeAskedAt: json['closeAskedAt'] is String && (json['closeAskedAt'] as String).isNotEmpty ? json['closeAskedAt'] as String : null,
      // The caller's own side of the completion ratings, from E1's `canReview` (0070's
      // `can_review`): once they cannot review, their say is on record — a finished schedule's
      // hire cannot have been cancelled. The other side's is not the caller's to know.
      ratedByCustomer: json['myRole'] == 'customer' && json['canReview'] == false,
      ratedByContractor: json['myRole'] == 'contractor' && json['canReview'] == false,
      jobRecorded: json['completedAt'] != null,
      createdAt: asString(json['createdAt']),
      updatedAt: asString(json['updatedAt']),
      stages: <ProjectStage>[
        for (final dynamic raw in asList(json['stages']))
          if (raw is Map)
            ProjectStage(
              id: asNonEmptyString(raw['key'], fallback: asString(raw['id'])),
              apiId: asString(raw['id']),
              title: asNonEmptyString(raw['title'], fallback: 'مرحلة'),
              amount: asNum(raw['amount']),
              status: StageStatus.values.firstWhere((StageStatus s) => s.name == raw['status'], orElse: () => StageStatus.pending),
              note: asString(raw['note']),
              dueAt: asString(raw['dueAt']),
              updatedAt: asString(raw['updatedAt']),
              // G6: E1 says which milestones came after the handover; only a true is one.
              afterHandover: raw['afterHandover'] == true,
            )
              // Every photograph the API holds — E5 takes six — not the constructor's three, which
              // is what the app itself attaches: evidence another client attached is still shown.
              ..photos = <String>[for (final dynamic p in asList(raw['photos'])) if (p is String && p.isNotEmpty) p],
      ],
    );
