// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

  test('A RATING THE STORE REFUSED leaves the side unmarked and the prompt asking, with the error to show', () async {
    final _Store store = _Store(_plan(), refusal: StateError('تعذر حفظ التقييم'));
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.rateContractor(4), isFalse);
    expect(store.calls, <String>['fetch', 'rate 4.0']);
    final ProjectPlanReady state = cubit.state as ProjectPlanReady;
    expect(<Object?>[state.plan!.ratedByCustomer, state.plan!.shouldRequestRating, state.actionError],
        <Object?>[false, true, 'تعذر حفظ التقييم']);
  });

  test('A PROJECT ALREADY REVIEWED (F4 409) is the say on record: the side is marked and the prompt stops', () async {
    final _Store store = _Store(_plan(), refusal: const AlreadyReviewedException());
    final ProjectPlanCubit cubit = await _loaded(store);
    expect(await cubit.rateContractor(5), isTrue);
    expect(<bool>[_shown(cubit).ratedByCustomer, _shown(cubit).shouldRequestRating], <bool>[true, false]);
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
