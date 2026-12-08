// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SCHEDULE TALK OF AN OFFER, in rules (offrw B2c, push 4b; the owner, 23 Nov 2026, first-hand: «customer and contractor both can
// suggest a starting and ending time and the other side should approve it»; DECISIONS-v3 §S, §H; PLAN-v2 §14.3; the server's door is
// 0514's `application_schedule`). Pure: the sheets, the path, the hire sheet and the tests all read these, so none of them can disagree
// about whose turn it is, how many rows are left, what a date rule says, where a lapsed start moves to, or where a milestone falls.
//
//   * TWO-WAY. Either side proposes «موعد جديد» (a start AND an end, a message); the other accepts, refuses (an optional note on both),
//     or proposes back, which answers the waiting proposal. A side whose OWN proposal is the latest waits; nothing is taken back.
//   * TEN ROWS, the tenth only an answer: a proposal is filed while fewer than nine rows stand ([kMaxScheduleProposals]).
//   * AN ACCEPT IS FINAL. The offer's dates change in the same transaction; an agreed schedule is never moved again.
//   * NO TALK on an offer with no price or no dates («حدد السعر» first); a REFUSAL is not asked that.
//   * H4: a proposal accepted after its START has passed is SHIFTED, not refused: the schedule starts today in Riyadh and every date
//     moves by the delay (the length kept). Only where the proposal moved the start (a start the offer already had is 0503's hire shift).
//   * S3: the contractor who accepts a customer's proposal fits the milestones inside the new period ([fitMilestoneDates]), in whole days,
//     distinct, the last on the end date, relative to the PROPOSAL's dates (the door adds the shift itself).
import '../../../data/api/api_messages.dart' show kApiConflictMessages, writeFailureText;
import '../../../data/models/schedule_round_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/riyadh_time.dart' show riyadhClock;
import '../../../data/text_cut.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;
import 'quote_terms.dart';

/// Where an offer's schedule talk stands, from the latest row alone (0514: the state is derived, nothing is stored).
enum ScheduleTalkState {
  /// No row: nobody proposed.
  none,

  /// The contractor's proposal waits for the customer.
  waitingOnCustomer,

  /// The customer's proposal waits for the contractor.
  waitingOnContractor,

  /// The latest row is a refusal and a proposal may still be filed.
  refused,

  /// The latest row is an acceptance: FINAL.
  agreed,

  /// Ten rows, or nine with the last a refusal: nothing may be filed any more.
  over,
}

extension ScheduleTalkOf on ServiceApplication {
  ScheduleRound? get latestSchedule => schedule.isEmpty ? null : schedule.last;

  ScheduleTalkState get scheduleState {
    final ScheduleRound? last = latestSchedule;
    if (last == null && unreadSchedule == 0) return ScheduleTalkState.none;
    if (last == null) return ScheduleTalkState.over; // rows this build cannot draw: nothing it knows how to do is safe
    if (last.kind == ScheduleKind.accepted) return ScheduleTalkState.agreed;
    if (scheduleRead >= kMaxScheduleRows) return ScheduleTalkState.over;
    if (last.kind == ScheduleKind.proposed) {
      return last.by == RoundBy.contractor ? ScheduleTalkState.waitingOnCustomer : ScheduleTalkState.waitingOnContractor;
    }
    return scheduleRead >= kMaxScheduleProposals ? ScheduleTalkState.over : ScheduleTalkState.refused;
  }

  /// The side that owes an answer to a waiting proposal, or null when none waits.
  RoundBy? get scheduleAwaiting => switch (scheduleState) {
        ScheduleTalkState.waitingOnCustomer => RoundBy.customer,
        ScheduleTalkState.waitingOnContractor => RoundBy.contractor,
        _ => null,
      };

  /// The offer has what a schedule is talked about: a price AND dates (`schedule_needs_terms`; S6: a periodless offer has no talk until
  /// «حدد السعر» gives it its first period). A length with no dates is not a period.
  bool get scheduleHasTerms => hasPrice && hasPeriod;

  /// Whether [side] may file «موعد جديد» now: the offer is pending and has terms, the talk is not agreed or over, fewer than nine rows stand
  /// (the tenth is only an answer), and [side]'s own proposal is not the latest (the turn rule). The LOCK states (a project closed, a block)
  /// are the page's: they hide the door over this.
  bool canProposeSchedule(RoundBy side) {
    if (!isPending || !scheduleHasTerms) return false;
    // The tenth row is only an answer (0514: a proposal at `nth >= 10` is `schedule_rounds_full`), a counter included.
    if (scheduleRead >= kMaxScheduleProposals) return false;
    switch (scheduleState) {
      case ScheduleTalkState.agreed:
      case ScheduleTalkState.over:
        return false;
      case ScheduleTalkState.waitingOnCustomer:
        return side == RoundBy.customer; // the customer's «موعد جديد» answers the contractor's waiting proposal
      case ScheduleTalkState.waitingOnContractor:
        return side == RoundBy.contractor;
      case ScheduleTalkState.none:
      case ScheduleTalkState.refused:
        return true;
    }
  }

  /// Whether a proposal of the other side waits on [side] and the offer is pending: «رفض» and «موعد جديد» are then open to it (a refusal is
  /// not asked the offer's terms). «قبول» is [canAcceptSchedule].
  bool canAnswerSchedule(RoundBy side) => isPending && scheduleAwaiting == side;

  /// Whether [side] may ACCEPT the waiting proposal: it may answer, the offer has terms (the door asks, as for any move but a refusal), and a
  /// CONTRACTOR's proposal still dates the very milestones the offer has now (else it reads closed: the accept is `stages_changed`; a
  /// refusal and a counter still pass).
  bool canAcceptSchedule(RoundBy side) {
    if (!canAnswerSchedule(side) || !scheduleHasTerms) return false;
    final ScheduleRound p = latestSchedule!;
    return p.by == RoundBy.customer || scheduleKeysMatch(p);
  }

  /// Whether the milestone dates a proposal carries are for the very milestones the offer has now (the door's key set check).
  bool scheduleKeysMatch(ScheduleRound proposal) {
    final Set<String> want = <String>{for (final ProposedStage s in proposedStages) s.id};
    final Set<String> have = <String>{for (final StageDate s in proposal.stageDates) s.stageKey};
    return want.length == have.length && want.containsAll(have);
  }

  /// A contractor's proposal waits for the customer and can still be ANSWERED by an acceptance: the thing the hire waits on (H1). One whose
  /// milestones moved reads closed and blocks nothing (§14.3.8).
  bool get scheduleWaitsOnCustomer => canAcceptSchedule(RoundBy.customer);

  /// The customer's OWN proposal waits for the contractor: it does not block the hire (H2); the hire sheet names it.
  bool get scheduleOwnWaitsOnContractor => isPending && scheduleState == ScheduleTalkState.waitingOnContractor;
}

/// The contractor's own «موعد جديد» while it waits on the customer and she can still accept it ([ScheduleTalkOf.scheduleWaitsOnCustomer]): the
/// dates «تفاصيل عرضك» shows as [kScheduleOwnProposedLabel] under the offer's own, and each milestone's new end under its own (the owner, 8 Dec
/// 2026, first-hand: «if the contracto changes the dates the details card shoud change too … anything the user chanegs on the stepper should be
/// refelcted every where else»). The offer's dates stay its own until she accepts: a proposal moves nothing, the acceptance moves the dates and
/// the milestones (0514), and the page reads them then. Null when none waits, when it reads closed (its milestones are not the offer's), or when it
/// carries no dates. As his own new price is «سعرك الجديد» (quote_journey's `offerPriceLabel`); a proposal of the CUSTOMER's is hers, not his offer, and is said in
/// the path alone, as her price is.
ScheduleRound? scheduleOwnProposal(ServiceApplication q) {
  if (!q.scheduleWaitsOnCustomer) return null;
  final ScheduleRound p = q.latestSchedule!;
  return p.hasDates ? p : null;
}

/// The words of [scheduleOwnProposal] in «تفاصيل عرضك» (drafts, the owner's to change): the row's name, the line under it, and a milestone's new
/// end in it, «في موعدك الجديد: حتى 12 ديسمبر».
const String kScheduleOwnProposedLabel = 'موعدك الجديد';
const String kScheduleOwnProposedWait = 'بانتظار رد العميل';
String scheduleStageProposedLine(String endsOn, {required String today}) => 'في موعدك الجديد: حتى ${quoteDayLabel(endsOn, today: today)}';

/// The name of «تفاصيل عرضك»'s period row: «مدة التنفيذ المتفق عليها» once the schedule talk agreed (its acceptance is final and wrote its dates
/// onto the offer, 0514), as the price row says «السعر المتفق عليه»; else «مدة التنفيذ».
const String kSchedulePeriodLabel = 'مدة التنفيذ';
const String kSchedulePeriodAgreedLabel = 'مدة التنفيذ المتفق عليها';
String offerPeriodLabel(ServiceApplication q) =>
    q.scheduleState == ScheduleTalkState.agreed ? kSchedulePeriodAgreedLabel : kSchedulePeriodLabel;

// ---------------------------------------------------------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------------------------------------------------------

/// The day one year after [day], as Postgres counts `today + interval '1 year'` (29 February goes to 28 February).
String quoteDayOneYearAfter(String day) {
  final DateTime d = quoteDate(day);
  final int day28 = d.month == 2 && d.day == 29 ? 28 : d.day;
  return quoteDayOf(DateTime.utc(d.year + 1, d.month, day28));
}

/// Whole days from [from] to [to] (negative when [to] is before it).
int quoteDaysBetween(String from, String to) => quoteDate(to).difference(quoteDate(from)).inDays;

/// The Riyadh day an instant [at] falls on (YYYY-MM-DD), or '' where it does not parse.
String riyadhDayOf(String at) {
  final DateTime? d = DateTime.tryParse(at);
  if (d == null) return '';
  final DateTime c = riyadhClock(d);
  return quoteDayOf(DateTime.utc(c.year, c.month, c.day));
}

// ---------------------------------------------------------------------------------------------------------------------------
// H4: a proposal accepted after its start has passed
// ---------------------------------------------------------------------------------------------------------------------------

/// The days an acceptance of [proposal] over [offer] would move every date forward by, today being [today] (Riyadh): the days between the
/// proposed start and today, WHEN the proposal moves the start and that start is before today (the door's rule, 0514: a start the proposal did
/// not move is the offer's own, and the hire's shift is for it). 0 when nothing moves.
int scheduleShiftDays(ServiceApplication offer, ScheduleRound proposal, {required String today}) {
  if (!proposal.hasDates || proposal.startsOn == offer.startsOn) return 0;
  final int late = quoteDaysBetween(proposal.startsOn, today);
  return late > 0 ? late : 0;
}

/// The dates the acceptance would leave, after any shift: the start, the end, and the days moved.
({String startsOn, String endsOn, int shift}) scheduleAcceptedDates(ServiceApplication offer, ScheduleRound proposal, {required String today}) {
  final int shift = scheduleShiftDays(offer, proposal, today: today);
  return (startsOn: quoteDayPlus(proposal.startsOn, shift), endsOn: quoteDayPlus(proposal.endsOn, shift), shift: shift);
}

/// «بمقدار يوم واحد» · «بمقدار يومين» · «بمقدار 3 أيام» · «بمقدار 11 يومًا»: the days a lapsed start moves, as the number after «بمقدار» agrees:
/// one is «يوم واحد» (genitive: no tanween, no «يومًا واحدًا»), two the dual, three to ten the plural, eleven and over the singular accusative.
String scheduleShiftLabel(int n) => arabicCounted(n, const <String>['يوم واحد', 'يومين', 'أيام', 'يومًا']);

/// What the answer sheet says while the proposed start has passed (H4): it will start today and every date moves.
String scheduleShiftHint(int shift) => 'مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار ${scheduleShiftLabel(shift)}';

/// The path's hint under an accepted row that moved, saying what moved and from what (B review, L-6): the start the proposal named and the one
/// it was moved to, never the same day twice («نُقل إلى 25 نوفمبر لأن الموعد قُبل في 25 نوفمبر», which it always was: a shifted start IS the day of
/// the acceptance). The accepted row keeps the start it was moved TO and the days it was moved by, so the proposed one is [ScheduleRound.shiftDays]
/// earlier.
String scheduleMovedHint(ScheduleRound accepted, {required String today}) =>
    'كان البدء المقترح ${quoteDayLabel(quoteDayPlus(accepted.startsOn, -accepted.shiftDays), today: today)}، '
    'ونُقل إلى ${quoteDayLabel(accepted.startsOn, today: today)} لأن الموعد قُبل بعد بدايته';

// ---------------------------------------------------------------------------------------------------------------------------
// S3: the fit
// ---------------------------------------------------------------------------------------------------------------------------

/// A milestone's key and the day it ends.
typedef MilestoneDay = ({String key, String endsOn});

/// The milestones' end dates inside a new period (S3): shifted by the start's move, scaled to the new length, in whole days, distinct, the
/// last on the end date.
///
/// [rows] are the milestones with the days they end NOW inside [oldStart]..[oldEnd]; the result is the same keys, in the same order, with the
/// days they would end inside [newStart]..[newEnd]. A milestone's place is its offset from the start; the new offset is that one scaled to the
/// new length and rounded to a whole day (a pure shift when the length is unchanged), then pushed to be strictly later than the one before it,
/// the last pinned to [newEnd], and each held at least one day before the next — so with as many days as milestones (the door's
/// `period_too_short` keeps it so) every milestone gets a day of its own. A row with no end yet (a legacy offer) is laid out evenly. The
/// door adds a lapsed start's shift to every date itself, so these are RELATIVE TO THE PROPOSAL's dates: send them as they sit inside it.
List<MilestoneDay> fitMilestoneDates(List<MilestoneDay> rows, String oldStart, String oldEnd, String newStart, String newEnd) {
  final int n = rows.length;
  if (n == 0) return const <MilestoneDay>[];
  final int newLen = quoteDaysBetween(newStart, newEnd) + 1;
  if (newLen < n) return rows; // the door refuses such a period first: there is nothing to fit
  final int oldLen = quoteDaysBetween(oldStart, oldEnd) + 1;
  // By their present ends (ties and undated rows keep the list's order).
  final List<int> order = List<int>.generate(n, (int i) => i)
    ..sort((int a, int b) {
      final String ea = rows[a].endsOn, eb = rows[b].endsOn;
      if (ea.isEmpty || eb.isEmpty) return a.compareTo(b);
      final int byEnd = ea.compareTo(eb);
      return byEnd != 0 ? byEnd : a.compareTo(b);
    });
  final List<int> offset = List<int>.filled(n, 0);
  for (int k = 0; k < n; k++) {
    final String end = rows[order[k]].endsOn;
    final int scaled;
    if (end.isEmpty || oldLen <= 1) {
      // No date to scale from: an even spread, the last on the last day.
      scaled = ((k + 1) * newLen / n).round() - 1;
    } else {
      final int old = quoteDaysBetween(oldStart, end).clamp(0, oldLen - 1);
      scaled = newLen == 1 ? 0 : (old * (newLen - 1) / (oldLen - 1)).round();
    }
    offset[k] = scaled.clamp(0, newLen - 1);
  }
  // Strictly later than the one before, from the first day on.
  for (int k = 0; k < n; k++) {
    final int least = k == 0 ? 0 : offset[k - 1] + 1;
    if (offset[k] < least) offset[k] = least;
  }
  // The last on the end date; each at least a day before the next (never before its own place: the first is not before day 0).
  offset[n - 1] = newLen - 1;
  for (int k = n - 2; k >= 0; k--) {
    if (offset[k] > offset[k + 1] - 1) offset[k] = offset[k + 1] - 1;
  }
  final List<MilestoneDay> out = List<MilestoneDay>.of(rows);
  for (int k = 0; k < n; k++) {
    out[order[k]] = (key: rows[order[k]].key, endsOn: quoteDayPlus(newStart, offset[k]));
  }
  return out;
}

/// The offer's milestones as the fit reads them, in their order.
List<MilestoneDay> offerMilestoneDays(ServiceApplication offer) => <MilestoneDay>[
      for (final ProposedStage s in offer.proposedStages) (key: s.id, endsOn: s.endsOn),
    ];

// ---------------------------------------------------------------------------------------------------------------------------
// The date rules, asked before a send (0501's, as the door asks them)
// ---------------------------------------------------------------------------------------------------------------------------

/// A proposal's own problem in the door's order, as the sentence the door would answer (`kApiMessages` / `kApiConflictMessages`: no sentence
/// of its own), or null when the door would take it. The door asks, in this order: both dates; the message (at most 280 CODE POINTS); the end not
/// before the start; at most ten years; the end not before today in Riyadh (`end_in_past`); something differing from the offer's own dates and
/// (a contractor's) milestone dates; where the proposal MOVES the start, a start not past (`start_in_past`) and not over a year ahead
/// (`start_too_far`); the customer's period holding a day for every milestone (`period_too_short`); the contractor's every milestone dated,
/// inside the period, on a day of its own (the last three are [scheduleFitProblem]'s sentences, which NAME the milestone at fault).
///
/// [stageDates] is the contractor's list (every milestone); a customer's is empty and ignored.
String? scheduleProposalProblem({
  required ServiceApplication offer,
  required RoundBy side,
  required String startsOn,
  required String endsOn,
  required List<StageDate> stageDates,
  required String note,
  required String today,
}) {
  // The wire's own sentence for the code, through the one door pages take them by (`writeFailureText`).
  String say(String code) => writeFailureText(code, otherwise: '');
  if (startsOn.isEmpty || endsOn.isEmpty) return say('period_incomplete');
  if (note.trim().isEmpty) return say('schedule_note_required');
  // The door counts the note TRIMMED (`app_trim`), and the body sends it trimmed: so does this (review A, F3).
  if (codePointCount(note.trim()) > 280) return say('note_too_long');
  if (endsOn.compareTo(startsOn) < 0) return say('period_backwards');
  if (quoteDaysBetween(startsOn, endsOn) >= 3650) return say('period_too_long');
  if (endsOn.compareTo(today) < 0) return say('end_in_past');
  final bool contractor = side == RoundBy.contractor;
  final Map<String, String> have = <String, String>{for (final ProposedStage s in offer.proposedStages) s.id: s.endsOn};
  final bool stagesMoved = contractor && stageDates.any((StageDate d) => have[d.stageKey] != d.endsOn);
  if (startsOn == offer.startsOn && endsOn == offer.endsOn && !stagesMoved) return kApiConflictMessages['schedule_unchanged'];
  if (startsOn != offer.startsOn) {
    if (startsOn.compareTo(today) < 0) return say('start_in_past');
    if (startsOn.compareTo(quoteDayOneYearAfter(today)) > 0) return say('start_too_far');
  }
  final int days = quoteDaysBetween(startsOn, endsOn) + 1;
  if (!contractor) {
    if (offer.proposedStages.length > days) return say('period_too_short');
    return null;
  }
  if (offer.proposedStages.isNotEmpty) {
    // The door's three milestone rules in its order (every one dated, inside the period, a day of its own), said as the acceptance's fit says
    // them: naming the milestone at fault, never «إحدى المراحل» (offrw B6b; b2cfix «Left» 3). A milestone the list does not carry reads undated.
    final Map<String, String> sent = <String, String>{for (final StageDate d in stageDates) d.stageKey: d.endsOn};
    final FitProblem? fit = scheduleFitProblem(
      startsOn: startsOn,
      endsOn: endsOn,
      stageDates: <StageDate>[for (final ProposedStage s in offer.proposedStages) StageDate(s.id, sent[s.id] ?? '')],
      titles: <String, String>{for (final ProposedStage s in offer.proposedStages) s.id: s.title},
    );
    if (fit != null) return fit.sentence;
  }
  return null;
}

/// Whether a move of [kind] by [by] now stands beyond the [opened] rows the sheet opened on (and, for a proposal, on the days [startsOn] and
/// [endsOn] it sent): the fresh offer shows the write. The evidence of a send that got NO ANSWER, as the price talk's `roundSentEvidence`: ANY new
/// row is not enough, because where both sides may propose (no rows yet, or after a refusal) the OTHER side's proposal can be the new row
/// while this one did not land (review A, F2).
bool scheduleSentEvidence(
  ServiceApplication fresh, {
  required int opened,
  required RoundBy by,
  required ScheduleKind kind,
  String? startsOn,
  String? endsOn,
}) =>
    fresh.schedule.any((ScheduleRound r) =>
        r.ordinal > opened &&
        r.by == by &&
        r.kind == kind &&
        (startsOn == null || r.startsOn == startsOn) &&
        (endsOn == null || r.endsOn == endsOn));

/// What is wrong with the milestones an acceptance would carry: the sentence, which NAMES the milestone, and the keys of the milestones to mark.
typedef FitProblem = ({String sentence, Set<String> keys});

/// The problem an ACCEPTANCE would meet at the milestones the contractor fitted (the door's date rules, never the sums): every milestone
/// dated, inside the period it leaves [startsOn]..[endsOn] (AFTER any lapsed start's shift: the sheet draws and picks in that frame and
/// subtracts the shift on the send), on a day of its own. Said in the door's order, naming the first milestone at fault ([titles]: key -> name),
/// with every milestone at fault in [FitProblem.keys] so the sheet can mark them (B review, L-5).
FitProblem? scheduleFitProblem({
  required String startsOn,
  required String endsOn,
  required List<StageDate> stageDates,
  Map<String, String> titles = const <String, String>{},
}) {
  String name(String key) => '«${(titles[key] ?? '').isEmpty ? 'مرحلة' : titles[key]}»';
  final List<StageDate> undated = <StageDate>[for (final StageDate d in stageDates) if (d.endsOn.isEmpty) d];
  if (undated.isNotEmpty) {
    return (sentence: 'اختر تاريخ انتهاء مرحلة ${name(undated.first.stageKey)}', keys: <String>{for (final StageDate d in undated) d.stageKey});
  }
  final List<StageDate> outside = <StageDate>[for (final StageDate d in stageDates) if (d.endsOn.compareTo(startsOn) < 0 || d.endsOn.compareTo(endsOn) > 0) d];
  if (outside.isNotEmpty) {
    return (sentence: 'تاريخ انتهاء مرحلة ${name(outside.first.stageKey)} خارج مدة الموعد الجديد', keys: <String>{for (final StageDate d in outside) d.stageKey});
  }
  final Map<String, List<StageDate>> byDay = <String, List<StageDate>>{};
  for (final StageDate d in stageDates) {
    byDay.putIfAbsent(d.endsOn, () => <StageDate>[]).add(d);
  }
  final List<List<StageDate>> same = <List<StageDate>>[for (final List<StageDate> g in byDay.values) if (g.length > 1) g];
  if (same.isNotEmpty) {
    return (
      sentence: 'مرحلتا ${name(same.first[0].stageKey)} و${name(same.first[1].stageKey)} تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف',
      keys: <String>{for (final List<StageDate> g in same) for (final StageDate d in g) d.stageKey},
    );
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The words (drafts, every one the owner's to change)
// ---------------------------------------------------------------------------------------------------------------------------

const String kScheduleNewTitle = 'موعد جديد';
const String kScheduleSend = 'إرسال الموعد';
const String kScheduleAnswerTitle = 'موعد جديد مقترح';
const String kScheduleAccept = 'قبول';
const String kScheduleRefuse = 'رفض';
const String kScheduleAgreedLine = 'تم الاتفاق على الموعد';
const String kScheduleOverLine = 'انتهت جولات الموعد';
const String kScheduleWaitsOnYouLine = 'بانتظار ردك';

/// To the side that must answer the ninth row's proposal: the tenth row can only be an answer, so «موعد جديد» is gone, and the line says
/// so, as the price talk's [kLastRoundLine] does (B review, L-4).
const String kScheduleLastRoundLine = 'هذه آخر جولة: اقبل الموعد أو ارفضه';

/// Above the send of the 9th row, the last PROPOSAL the talk takes (`kMaxScheduleProposals`; the 10th row is only an answer, 0514): the side that
/// files it is told what follows (offrw B6 review B, L-5; drafts of the owner's words). One sentence for each side.
const String kScheduleLastProposalByContractorLine = 'هذا آخر اقتراح للموعد: لا يبقى للعميل بعده إلا قبوله أو رفضه';
const String kScheduleLastProposalByCustomerLine = 'هذا آخر اقتراح للموعد: لا يبقى للمقاول بعده إلا قبوله أو رفضه';

/// The line a proposal sheet opened over [rows] rows says: the proposal it files is row [rows] + 1, and when that is the last the talk takes
/// ([kMaxScheduleProposals]) the sheet says so. Null for every proposal before it. [rows] counts the rows this build cannot draw too
/// ([ServiceApplication.scheduleRead]).
String? scheduleLastProposalLine({required int rows, required bool asContractor}) =>
    rows + 1 >= kMaxScheduleProposals ? (asContractor ? kScheduleLastProposalByContractorLine : kScheduleLastProposalByCustomerLine) : null;

/// Above the send of the REFUSAL that ends the talk (offrw B6b path review, F1): refusing the other side's proposal as row 9 or 10 leaves the
/// talk over (`scheduleState` reads `over` from nine rows on), so the side that refuses is told so (a draft of the owner's words; it reuses the
/// words of «انتهت جولات الموعد»). One sentence for both sides.
const String kScheduleLastRefusalLine = 'بعد رفضك تنتهي جولات الموعد، ولا يمكن لأي منكما اقتراح موعد آخر';

/// The line a refusal sheet opened over [rows] rows says: the refusal it files is row [rows] + 1, and from row 9 on ([kMaxScheduleProposals]) no
/// proposal can follow it. Null for every refusal before that. [rows] counts the rows this build cannot draw too.
String? scheduleLastRefusalLine({required int rows}) => rows + 1 >= kMaxScheduleProposals ? kScheduleLastRefusalLine : null;

/// Under a proposal that was never answered and never will be: the offer left «pending» (hired with it waiting, refused, withdrawn, passed
/// over), so nobody can answer it (the door says `schedule_ended`). PLAN-v2 §14.3.8: it reads closed, followed by the outcome step (B review, M-1).
const String kScheduleClosedUnansweredLine = 'أُغلق الاقتراح دون رد';

/// Under a contractor's proposal that can no longer be accepted because the offer's milestones are not the ones it dated.
const String kScheduleClosedReason = 'لم يعد بالإمكان قبول هذا الاقتراح لأن مراحل العرض تغيّرت';

/// … to the customer, who may still refuse it or propose another.
const String kScheduleClosedLine = '$kScheduleClosedReason، ويمكنك رفضه أو اقتراح موعد آخر';

/// … the same where she can no longer propose another (nine rows stand: the 10th row is only an answer, `schedule_rounds_full`): the promise
/// clause is dropped, the rest of the sentence stays (offrw B6b path review, F6).
const String kScheduleClosedRefuseOnlyLine = '$kScheduleClosedReason، ويمكنك رفضه';

/// … to the contractor whose OWN proposal it is: he can neither refuse it nor propose over it (his own is the latest: `schedule_not_your_turn`),
/// so he is told what he can do — propose again once the customer has refused it (B review, L-1).
const String kScheduleClosedOwnReason = 'لم يعد بالإمكان قبول اقتراحك لأن مراحل العرض تغيّرت';
const String kScheduleClosedOwnLine = '$kScheduleClosedOwnReason. يمكنك اقتراح موعد جديد بعد أن يرفضه العميل';

/// What the CUSTOMER's closed-proposal line says over [q]: she may refuse it or propose another while a proposal can still be filed after the
/// rows that stand (her own would be the next row, and a proposal is refused from the 10th: [kMaxScheduleProposals]); at the cap only refuse.
/// The rows this build cannot draw count ([ServiceApplication.scheduleRead]).
String scheduleClosedLineFor(ServiceApplication q) => q.scheduleRead < kMaxScheduleProposals ? kScheduleClosedLine : kScheduleClosedRefuseOnlyLine;

/// What the CONTRACTOR's closed-proposal line says over [q]: «propose a new one after the customer refuses it» is true only while a proposal can
/// still be filed AFTER that refusal, which is a row too (so one row earlier than for her); past it his own line is only the reason.
String scheduleClosedOwnLineFor(ServiceApplication q) =>
    q.scheduleRead + 1 < kMaxScheduleProposals ? kScheduleClosedOwnLine : kScheduleClosedOwnReason;

/// Under the viewer's own proposal that waits and under the other side's answer that they owe: who has the move.
///
/// [answerable]: the viewer has the answers in front of them. Where the doors are shut (a project closed, a block) a proposal that waits on the
/// viewer says nothing of it, instead of «بانتظار ردك» above no buttons: the card's lock line says why nothing can be answered (B review, L-2).
/// A proposal on an offer that is no longer pending reads CLOSED, never «بانتظار …» (M-1).
String? scheduleStateLine(ServiceApplication q, {required bool viewerIsCustomer, bool answerable = true}) {
  switch (q.scheduleState) {
    case ScheduleTalkState.none:
    case ScheduleTalkState.refused:
      return null;
    case ScheduleTalkState.agreed:
      return kScheduleAgreedLine;
    case ScheduleTalkState.over:
      return kScheduleOverLine;
    case ScheduleTalkState.waitingOnCustomer:
    case ScheduleTalkState.waitingOnContractor:
      if (!q.isPending) return kScheduleClosedUnansweredLine;
      final bool owedByViewer = (q.scheduleState == ScheduleTalkState.waitingOnCustomer) == viewerIsCustomer;
      if (!owedByViewer) return viewerIsCustomer ? 'بانتظار رد المقاول' : 'بانتظار رد العميل';
      if (!answerable) return null;
      return q.scheduleRead >= kMaxScheduleProposals ? kScheduleLastRoundLine : kScheduleWaitsOnYouLine;
  }
}

/// A row of the schedule talk in the reader's words: its title (with the dates of a proposal), the lines under it before the time, and the
/// message or the reason it carried.
({String title, String sub, String note}) scheduleStepWords(ScheduleRound r,
    {required bool viewerIsCustomer, required String today}) {
  final bool mine = (r.by == RoundBy.customer) == viewerIsCustomer;
  final String who = r.by == RoundBy.customer ? 'العميل' : 'المقاول';
  // A row with no days (an odd one from a server this build does not know) says what it can and never throws.
  String period(String a, String b) => a.isEmpty || b.isEmpty ? '' : quotePeriodLabel(a, b, today: today);
  switch (r.kind) {
    case ScheduleKind.proposed:
      return (
        title: '${mine ? 'اقترحتَ' : 'اقترح $who'} موعدًا جديدًا${period(r.startsOn, r.endsOn).isEmpty ? '' : ': ${period(r.startsOn, r.endsOn)}'}',
        sub: '',
        note: r.note,
      );
    case ScheduleKind.accepted:
      final bool hasDates = r.startsOn.isNotEmpty && r.endsOn.isNotEmpty;
      final String span = hasDates ? '${period(r.startsOn, r.endsOn)} · المدة ${quoteDaysLabel(quotePeriodDays(r.startsOn, r.endsOn))}' : '';
      return (
        title: mine ? 'وافقتَ على الموعد الجديد' : 'وافق $who على موعدك الجديد',
        sub: <String>[
          if (span.isNotEmpty) r.stageDates.isEmpty ? span : '$span · انتقلت مواعيد المراحل',
          if (period(r.wasStartsOn, r.wasEndsOn).isNotEmpty) 'كان ${period(r.wasStartsOn, r.wasEndsOn)}',
          if (r.shiftDays > 0 && hasDates) scheduleMovedHint(r, today: today),
        ].join('\n'),
        note: r.note,
      );
    case ScheduleKind.refused:
      return (title: mine ? 'رفضتَ الموعد الجديد' : 'رفض $who موعدك الجديد', sub: '', note: r.note);
  }
}
