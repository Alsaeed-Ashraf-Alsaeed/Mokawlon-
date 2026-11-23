// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The completion rating's own gates, in the cubit, over a store that records what reaches it: a
// side is rated by whoever the schedule says is looking (E1's role), once per side, from one to
// five, only on a schedule the server completed; nothing refused reaches the store. A rating the
// store refuses leaves the prompt asking; one the project already has (F4's 409) is the say on
// record, and the prompt stops.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/plan_store.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_states.dart';

const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee92';
const String _viewer = '+966552160053';
const String _stranger = '+966500000001';

class _Store implements PlanStore {
  _Store(this.plan, {this.refusal});
  final ProjectPlan? plan;
  final Object? refusal;
  final List<String> calls = <String>[];
  final List<RateModel> reviews = <RateModel>[];

  @override
  Future<void> rate(RateModel review) async {
    calls.add('rate ${review.rate}');
    reviews.add(review);
    if (refusal != null) throw refusal!;
  }

  @override
  num? get maxStageAmount => ProjectStage.maxAmount;

  @override
  Future<ProjectPlan?> fetch() async {
    calls.add('fetch');
    return plan;
  }

  @override
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance}) => throw UnimplementedError();

  @override
  Future<String> accept(ProjectPlan plan) => throw UnimplementedError();

  @override
  Future<void> close() => throw UnimplementedError();

  @override
  Future<void> askToClose() => throw UnimplementedError();

  @override
  Future<void> withdrawCloseAsk() => throw UnimplementedError();

  @override
  Future<void> answerCloseAsk({required bool agree, String reason = ''}) => throw UnimplementedError();

  @override
  Future<String> move(ProjectStage stage, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]}) =>
      throw UnimplementedError();
}

/// A schedule as E1 answers it to [role]: one milestone, paid; [completed] is the server's
/// completion, without which the API does not call it finished.
ProjectPlan _plan({String role = 'customer', bool completed = true, bool byCustomer = false, bool byContractor = false}) =>
    ProjectPlan(
      apiRequestId: _p1, structureVersion: '5', myRole: role,
      contractorPhone: '', contractorName: 'مقاول', jobRecorded: completed,
      ratedByCustomer: byCustomer, ratedByContractor: byContractor,
      stages: <ProjectStage>[ProjectStage(id: 's1', title: 'الأساسات', amount: 1000, status: StageStatus.paid)],
    );

Future<ProjectPlanCubit> _loaded(_Store store, {String viewer = _viewer}) async {
  final ProjectPlanCubit cubit = ProjectPlanCubit(
    customerPhone: '', serviceDate: '2026-09-24T10:00:00.000Z', contractorPhone: '', contractorName: 'مقاول',
    viewerPhone: viewer, viewerName: 'الاسم', store: store,
  );
  addTearDown(cubit.close);
  await cubit.load();
  return cubit;
}

ProjectPlan _shown(ProjectPlanCubit cubit) => (cubit.state as ProjectPlanReady).plan!;

void main() {
  test('THE CUSTOMER rates the contractor through the store, filed as whoever looks; the side is marked and the prompt stops', () async {
    final _Store store = _Store(_plan());
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.rateContractor(5), isTrue);
    expect(store.calls, <String>['fetch', 'rate 5.0']);
    expect(<Object>[store.reviews.single.rateAdderPhone, store.reviews.single.raterName], <Object>[_viewer, 'الاسم'],
        reason: 'never empty: an empty rater is what a naive default produced');
    expect(_shown(cubit).ratedByCustomer, isTrue);
    expect(_shown(cubit).shouldRequestRatingFrom(asCustomer: true), isFalse);
  });

  test('THE CONTRACTOR rates the customer and marks its own side; the customer having rated does not silence it', () async {
    final _Store store = _Store(_plan(role: 'contractor', byCustomer: true));
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.rateCustomer(4), isTrue);
    expect(store.calls, <String>['fetch', 'rate 4.0']);
    expect(<bool>[_shown(cubit).ratedByContractor, _shown(cubit).ratedByCustomer], <bool>[true, true]);
  });

  test('A FAILURE worth another try leaves the side unmarked and the prompt asking, and is TOLD BY THE RETURN VALUE: nothing goes to `actionError`, whose alert would say it a second time', () async {
    final _Store store = _Store(_plan(), refusal: StateError('تعذر حفظ التقييم'));
    final ProjectPlanCubit cubit = await _loaded(store);
    final RatingSend out = await cubit.sendRating(4);
    expect(<Object?>[out.taken, out.refused, out.retry], <Object?>[false, null, 'تعذر حفظ التقييم']);
    expect(store.calls, <String>['fetch', 'rate 4.0']);
    final ProjectPlanReady state = cubit.state as ProjectPlanReady;
    expect(<Object?>[state.plan!.ratedByCustomer, state.plan!.shouldRequestRating, state.actionError, state.saving],
        <Object?>[false, true, null, false]);
    // The bool door says the same, as it always did.
    expect(await (await _loaded(_Store(_plan(), refusal: StateError('x')))).rateContractor(4), isFalse);
  });

  test('A REFUSAL BY NAME (F6) comes back as REFUSED, not as a retry: the box would say the same again, so it closes and the page says it; the side stays unmarked', () async {
    final _Store store = _Store(_plan(), refusal: const RatingRefusedException('لا تملك صلاحية هذا الإجراء'));
    final ProjectPlanCubit cubit = await _loaded(store);
    final RatingSend out = await cubit.sendRating(4);
    expect(<Object?>[out.taken, out.refused, out.retry], <Object?>[false, 'لا تملك صلاحية هذا الإجراء', null]);
    final ProjectPlanReady state = cubit.state as ProjectPlanReady;
    expect(<Object?>[state.plan!.ratedByCustomer, state.actionError, state.saving], <Object?>[false, null, false]);
  });

  test('THE SCHEDULE NO LONGER OWES IT (F6): already rated says «سبق أن قيّمت هذا المشروع» and sends nothing; a schedule not completed, or an onlooker, is refused too — all closing the box', () async {
    final _Store rated = _Store(_plan(byCustomer: true));
    final RatingSend already = await (await _loaded(rated)).sendRating(4);
    expect(<Object?>[already.taken, already.refused, already.retry], <Object?>[false, kPlanRatingAlready, null]);
    expect(kPlanRatingAlready, 'سبق أن قيّمت هذا المشروع');
    expect(rated.calls, <String>['fetch']);

    final _Store open = _Store(_plan(completed: false));
    final RatingSend notYet = await (await _loaded(open)).sendRating(4);
    expect(<Object?>[notYet.taken, notYet.refused, notYet.retry], <Object?>[false, kPlanRatingRefused, null]);

    final _Store onlooker = _Store(_plan(role: ''));
    final RatingSend stranger = await (await _loaded(onlooker, viewer: _stranger)).sendRating(4);
    expect(<Object?>[stranger.taken, stranger.refused], <Object?>[false, kPlanRatingRefused]);
    expect(<List<String>>[open.calls, onlooker.calls], <List<String>>[<String>['fetch'], <String>['fetch']]);
  });

  test('ON RECORD is taken: a rating that landed', () async {
    final RatingSend landed = await (await _loaded(_Store(_plan()))).sendRating(5);
    expect(<Object?>[landed.taken, landed.already, landed.onRecord, landed.refused, landed.retry], <Object?>[true, false, true, null, null]);
  });

  test('A PROJECT THE SERVER SAYS IS ALREADY REVIEWED (F4 409; another phone, the site or the profile filed first) is NOT taken (G1): the words just sent were not kept, so the person is told «سبق أن قيّمت هذا المشروع» and not thanked — and the side is marked, so the prompt stops', () async {
    final _Store store = _Store(_plan(), refusal: const AlreadyReviewedException());
    final ProjectPlanCubit cubit = await _loaded(store);
    final RatingSend already = await cubit.sendRating(5, body: 'كلمات جديدة');
    expect(<Object?>[already.taken, already.already, already.onRecord, already.refused, already.retry],
        <Object?>[false, true, true, kPlanRatingAlready, null]);
    final ProjectPlanReady state = cubit.state as ProjectPlanReady;
    expect(<Object?>[state.plan!.ratedByCustomer, state.plan!.shouldRequestRating, state.actionError, state.saving], <Object?>[true, false, null, false]);

    // The contractor's side, the same.
    final _Store theirs = _Store(_plan(role: 'contractor'), refusal: const AlreadyReviewedException());
    final RatingSend theirAlready = await (await _loaded(theirs)).sendRating(4);
    expect(<Object?>[theirAlready.taken, theirAlready.refused], <Object?>[false, kPlanRatingAlready]);
  });

  test('A PROJECT ALREADY REVIEWED (F4 409) is the say on record: the side is marked and the prompt stops', () async {
    final _Store store = _Store(_plan(), refusal: const AlreadyReviewedException());
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.rateContractor(5), isTrue);
    expect(<bool>[_shown(cubit).ratedByCustomer, _shown(cubit).shouldRequestRating], <bool>[true, false]);

    // The bool doors mean «the side's say is on record», by these words or by earlier ones: the role-routed one and the contractor's too.
    final ProjectPlanCubit routed = await _loaded(_Store(_plan(), refusal: const AlreadyReviewedException()));
    expect(await routed.submitRating(5), isTrue);
    final ProjectPlanCubit contractor = await _loaded(_Store(_plan(role: 'contractor'), refusal: const AlreadyReviewedException()));
    expect(await contractor.rateCustomer(5), isTrue);
    expect(_shown(contractor).ratedByContractor, isTrue);
  });

  test("THE ROLE IS THE SCHEDULE'S: the contractor cannot file the customer's rating, nor the customer the contractor's", () async {
    final _Store asContractor = _Store(_plan(role: 'contractor'));
    expect(await (await _loaded(asContractor)).rateContractor(5), isFalse);
    expect(asContractor.calls, <String>['fetch']);

    final _Store asCustomer = _Store(_plan());
    expect(await (await _loaded(asCustomer)).rateCustomer(5), isFalse);
    expect(asCustomer.calls, <String>['fetch']);
  });

  test('submitRating routes on the role, and does nothing for an onlooker or a guest', () async {
    final _Store customer = _Store(_plan());
    expect(await (await _loaded(customer)).submitRating(5), isTrue);
    final _Store contractor = _Store(_plan(role: 'contractor'));
    expect(await (await _loaded(contractor)).submitRating(3), isTrue);
    expect(<List<String>>[customer.calls, contractor.calls], <List<String>>[
      <String>['fetch', 'rate 5.0'],
      <String>['fetch', 'rate 3.0'],
    ]);

    final _Store onlooker = _Store(_plan(role: ''));
    expect(await (await _loaded(onlooker, viewer: _stranger)).submitRating(5), isFalse);
    final _Store guest = _Store(_plan(role: ''));
    expect(await (await _loaded(guest, viewer: '')).rateContractor(5), isFalse);
    expect(<List<String>>[onlooker.calls, guest.calls], <List<String>>[<String>['fetch'], <String>['fetch']]);
  });

  test('RATING TWICE is refused, and reaches nothing', () async {
    final _Store store = _Store(_plan(byCustomer: true));
    expect(await (await _loaded(store)).rateContractor(5), isFalse);
    expect(store.calls, <String>['fetch']);
  });

  test('AN OUT-OF-RANGE RATING never reaches the store', () async {
    for (final double bad in <double>[0, -1, 6, double.nan, double.infinity]) {
      final _Store store = _Store(_plan());
      expect(await (await _loaded(store)).rateContractor(bad), isFalse, reason: 'rate $bad must be refused');
      expect(store.calls, <String>['fetch'], reason: 'rate $bad');
    }
  });

  test('NOT YET COMPLETED by the server — all paid is not complete — or no schedule at all: nothing to rate', () async {
    final _Store open = _Store(_plan(completed: false));
    expect(await (await _loaded(open)).rateContractor(5), isFalse);
    final _Store none = _Store(null);
    expect(await (await _loaded(none)).rateContractor(5), isFalse);
    expect(<List<String>>[open.calls, none.calls], <List<String>>[<String>['fetch'], <String>['fetch']]);
  });
  test('THE WORDS (R1): trimmed into the review the store files; none is an empty body', () async {
    final _Store store = _Store(_plan());
    expect(await (await _loaded(store)).submitRating(4, body: '  التزم بالموعد  '), isTrue);
    final _Store bare = _Store(_plan());
    expect(await (await _loaded(bare)).submitRating(4), isTrue);
    expect(<String>[store.reviews.single.body, bare.reviews.single.body], <String>['التزم بالموعد', '']);
  });

  test('THE FOUR OF EACH SIDE (0505, the owner 23 Nov: «projetc rating anywhere should be the same with the four criteria»): the customer files the contractor\'s four, the contractor the customer\'s, each with the stars and the words', () async {
    final _Store asCustomer = _Store(_plan());
    expect(
        await (await _loaded(asCustomer)).submitRating(4, body: 'جيد', criteria: <ReviewCriterion, double>{
          ReviewCriterion.workmanship: 5,
          ReviewCriterion.punctuality: 4.5,
          ReviewCriterion.cleanliness: 3,
          ReviewCriterion.priceAccuracy: 1,
        }),
        isTrue);
    expect(asCustomer.reviews.single.criteria, <ReviewCriterion, double>{
      ReviewCriterion.workmanship: 5,
      ReviewCriterion.punctuality: 4.5,
      ReviewCriterion.cleanliness: 3,
      ReviewCriterion.priceAccuracy: 1,
    });
    expect(asCustomer.reviews.single.body, 'جيد');

    final _Store asContractor = _Store(_plan(role: 'contractor'));
    expect(
        await (await _loaded(asContractor)).submitRating(5, criteria: <ReviewCriterion, double>{
          ReviewCriterion.requirementsClarity: 5,
          ReviewCriterion.paymentCommitment: 4,
          ReviewCriterion.responsiveness: 3,
          ReviewCriterion.agreementCommitment: 2,
        }),
        isTrue);
    expect(asContractor.reviews.single.criteria.keys.toSet(), ReviewCriterion.ofCustomer.toSet());
  });

  test('A SCORE OF THE OTHER SIDE is dropped before the store, and none at all sends none: the criteria stay optional', () async {
    final _Store customer = _Store(_plan());
    expect(
        await (await _loaded(customer)).rateContractor(4, criteria: <ReviewCriterion, double>{
          ReviewCriterion.workmanship: 5,
          ReviewCriterion.paymentCommitment: 1,
        }),
        isTrue);
    expect(customer.reviews.single.criteria, <ReviewCriterion, double>{ReviewCriterion.workmanship: 5},
        reason: 'the customer\'s criteria are the contractor\'s four: a customer\'s own are not sent');

    final _Store contractor = _Store(_plan(role: 'contractor'));
    expect(
        await (await _loaded(contractor)).rateCustomer(4, criteria: <ReviewCriterion, double>{
          ReviewCriterion.workmanship: 5,
          ReviewCriterion.responsiveness: 4,
        }),
        isTrue);
    expect(contractor.reviews.single.criteria, <ReviewCriterion, double>{ReviewCriterion.responsiveness: 4});

    final _Store bare = _Store(_plan());
    expect(await (await _loaded(bare)).rateContractor(4), isTrue);
    expect(bare.reviews.single.criteria, isEmpty);
  });

  test('A SCORE OUTSIDE ONE TO FIVE never reaches the store, as a star outside it does not', () async {
    for (final double bad in <double>[0, 0.5, 0.99, -1, 5.5, 6, double.nan, double.infinity]) {
      final _Store store = _Store(_plan());
      expect(await (await _loaded(store)).rateContractor(5, criteria: <ReviewCriterion, double>{ReviewCriterion.workmanship: bad}), isFalse,
          reason: 'score $bad must be refused');
      expect(store.calls, <String>['fetch'], reason: 'score $bad');
    }
  });

  test('F4 COUNTS CODE POINTS: 250 emoji (500 UTF-16 units) are sent; 201 letters with a fatha (402 code points) are refused', () async {
    final _Store store = _Store(_plan());
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.submitRating(5, body: 'بَ' * (kMaxReviewBodyChars ~/ 2 + 1)), isFalse);
    expect(store.calls, <String>['fetch'], reason: 'nothing reached the store');
    expect(await cubit.submitRating(5, body: '😀' * 250), isTrue);
    expect(codePointCount(store.reviews.single.body), 250);
  });

  test('WORDS PAST F4\'S 400 are refused before the store, and the prompt keeps asking; 400 exactly is sent', () async {
    final _Store store = _Store(_plan());
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.submitRating(5, body: 'ك' * (kMaxReviewBodyChars + 1)), isFalse);
    expect(store.calls, <String>['fetch'], reason: 'nothing reached the store');
    expect(_shown(cubit).ratedByCustomer, isFalse);
    // Trimmed first: padding does not count against the cap.
    expect(await cubit.submitRating(5, body: '  ${'ك' * kMaxReviewBodyChars}  '), isTrue);
    expect(store.reviews.single.body.length, kMaxReviewBodyChars);
  });
}
