// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The ONE path both sides draw (offrw B2, plan §6.6, §3.4, §13.1 items 10-11): «مسار عرضك» on the contractor's own page
// ([QuoteJourney]) and «مسار العرض» on the customer's card ([NegotiationThread]) read the same list, built here, in the
// reader's own words:
//
//   the offer SENT · every price round AND every other step of the offer (`changes`: «حدد السعر», «تحديث التفاصيل», the one
//   re-split) merged by their moment · the site visit by ITS moment · what still waits (a price or a period left for the
//   visit) · the outcome, last.
//
// A step's ordinal skips (a step a change and a change back left empty is void and spends its ordinal), so nothing here
// counts 1..n. The days a step carries are DAYS ([OfferChange.startsOn]), never read through the phone's zone.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/offer_change_model.dart';
import '../../../data/models/schedule_round_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/riyadh_time.dart' show riyadhClock;
import '../../../styles/app_theme.dart';
import '../project_card.dart' show offersCountLabel;
import '../project_plan/plan_widgets.dart' show formatRiyals;
import 'negotiation_thread.dart'
    show kLastRoundLine, kTalkOverLine, kWaitsOnYouLine, offerOutcomeStep, talkAgo, talkOfferSentence, talkRoundSentence;
import 'path_step.dart';
import 'quote_journey.dart' show quoteDateWord;
import 'quote_terms.dart';
import 'schedule_talk.dart';
import 'step_comment.dart' show PathWriter;

const Color _amber = Color(0xFFB26A00);
const Color _blue = Color(0xFF1565C0);
const Color _green = Color(0xFF2E7D32);

/// What a step of the path is.
enum OfferPathKind { sent, round, change, schedule, visit, pending, outcome }

/// The path's pseudo-step while a price or a period is still owed (CO4, CO5): «السعر بعد المعاينة», «المدة بعد المعاينة»,
/// «السعر والمدة بعد المعاينة».
const String kPricePending = 'السعر بعد المعاينة';
const String kPeriodPending = 'المدة بعد المعاينة';
const String kPriceAndPeriodPending = 'السعر والمدة بعد المعاينة';

/// The contractor's button in that step.
const String kSetPriceButton = 'حدد السعر';

/// «تحديث التفاصيل»: the button of the section that holds the offer as it stands now.
const String kUpdateDetailsButton = 'تحديث التفاصيل';

/// The visit's step once its proposal's day has gone (5.4) and once a closing ended it (5.3).
const String kVisitExpiredTitle = 'انتهى الموعد المقترح';
const String kVisitProposeAnother = 'اقترح موعدًا آخر';
const String kVisitEndedTitle = 'أُلغيت المعاينة';

/// What a bubble calls the reader's own words, and a customer a contractor reads whose first name the page does not know.
const String kYouName = 'أنت';
const String kCustomerName = 'العميل';
const String kContractorName = 'المقاول';

/// One step of the path, ready to draw: the words in the reader's voice, its look, and the widget that sits in it (the
/// answers to a price that waits, the visit's card, the contractor's buttons).
class OfferPathItem {
  const OfferPathItem({
    required this.kind,
    required this.title,
    required this.icon,
    required this.colour,
    this.sub = '',
    this.when = '',
    this.writer,
    this.message = '',
    this.tag = '',
    this.now = false,
    this.child,
    this.round,
    this.ordinal,
    this.id = '',
  });

  final OfferPathKind kind;
  final String title;

  /// The line under the title, with neither the date nor the message.
  final String sub;

  /// When the step happened, relative («منذ 4 ساعات»), drawn at the end of the title's row. '' for none: the visit's step and the
  /// outcome's carry none (the app keeps no moment for them), nor does the step that waits for a price.
  final String when;

  /// Who wrote [message], as its bubble draws them (the contractor's NAME and photo to the customer; the customer's FIRST name and
  /// the project page's poster photograph, else the stock picture, to the contractor: the owner's decision of 25 Nov 2026; «أنت» and
  /// their own photo for their own).
  final PathWriter? writer;

  /// The message the step carried, drawn as a comment under it. '' for none: no bubble is drawn (an acceptance with no message, a
  /// refusal with no reason, the offer sent).
  final String message;

  /// Whose move it is, said beside the step's own buttons, in the step's colour: [kWaitsOnYouLine] on the contractor's step that waits on
  /// his answer, [kLastRoundLine] on either side's at the nineteenth round, [kTalkOverLine] on the decision step once no move remains, and
  /// the schedule talk's own words on its rows. '' for none.
  final String tag;

  final IconData icon;
  final Color colour;
  final bool now;
  final Widget? child;

  /// A round's place in [ServiceApplication.rounds]; a change's [OfferChange.ordinal].
  final int? round;
  final int? ordinal;

  /// The step's identity: its kind, its ordinal and its moment, as the wire writes them. Not its place in the list, which moves when a step
  /// arrives before it: what the reader unfolded ([StepFolds]) stays with this step. '' for a step with no message of its own.
  final String id;
}

/// Whether the viewer's own answers (accept, refuse, another price) belong in a step of the path: the other side's price
/// waits on them and it can still be answered.
bool offerAnswersWait(ServiceApplication q, {required bool viewerIsCustomer}) =>
    q.rounds.isNotEmpty &&
    q.canAnswer &&
    q.awaitingRoundFrom == (viewerIsCustomer ? RoundBy.customer : RoundBy.contractor);

/// Whether the offer was SENT with its price blank («السعر بعد المعاينة»): no price now and no round to have set one, or a
/// «حدد السعر» step that set it.
bool offerSentWithoutPrice(ServiceApplication q) =>
    q.changes.any((OfferChange c) => c.kind == OfferChangeKind.priced && c.changes('price')) ||
    (!q.hasPrice && q.offeredTerms != null && q.offeredTerms!.price <= 0 && q.rounds.isEmpty);

/// Whether the offer was SENT with its period blank («المدة بعد المعاينة»): a «حدد السعر» step set it, or it has neither dates
/// nor days. An offer with a LENGTH and no dates (one filed before the period, 0501) is not blank: it says its days.
bool offerSentWithoutPeriod(ServiceApplication q) =>
    q.changes.any((OfferChange c) => c.kind == OfferChangeKind.priced && c.changes('period')) ||
    (!q.hasPeriod && !q.hasDuration && (q.offeredTerms?.days ?? 0) <= 0);

/// Whether the offer's price is still owed now.
bool offerPriceOwed(ServiceApplication q) => !q.hasPrice;

/// Whether the offer's period is still owed now: no dates and no length either.
bool offerPeriodOwed(ServiceApplication q) => !q.hasPeriod && !q.hasDuration;

/// A length and no dates: an offer filed before the period (OD13, CO38). It says «المدة: N يومًا» and may be given dates.
bool offerHasLengthOnly(ServiceApplication q) => !q.hasPeriod && q.hasDuration;

/// «المدة: 21 يومًا».
String offerLengthLine(int days) => 'المدة: ${quoteDaysLabel(days)}';

/// «حدد مواعيد التنفيذ»: the button of a length-only offer (CO38).
const String kSetDatesButton = 'حدد مواعيد التنفيذ';

/// What the period's step and the dates' sheet promise: the customer is told when it is set. «المدة» and «المواعيد» take «تحديدها»; the
/// price takes «تحديده» and both together «تحديدهما» (B-R-3).
const String kSetDatesNotifies = 'يُبلَّغ العميل عند تحديدها';

// ---------------------------------------------------------------------------------------------------------------------------
// The words of a step of the offer that is not a price round
// ---------------------------------------------------------------------------------------------------------------------------

/// The fields a «تحديث التفاصيل» step names, in the order the sub-line lists them.
const List<(String, String)> _detailFields = <(String, String)>[
  ('message', 'الرسالة'),
  ('warranty', 'الضمان'),
  ('stage_titles', 'أسماء المراحل'),
  ('line_labels', 'أسماء البنود'),
];

/// A step of the offer ([OfferChange]) in the reader's words: its title, the line under it before the time, and the message
/// it carried (only a changed MESSAGE has one). No counts of milestones are said (17 Nov 2026). [today] is the Riyadh day a
/// date's year is said against.
({String title, String sub, String note}) offerChangeWords(OfferChange c,
    {required bool viewerIsCustomer, required String today}) {
  final bool customer = viewerIsCustomer;
  String day(DateTime d) => quoteDayLabel(offerChangeDayOf(d), today: today);
  switch (c.kind) {
    case OfferChangeKind.priced:
      final bool price = c.changes('price') && c.price != null;
      final String period = c.changes('period') && c.startsOn != null && c.endsOn != null
          ? 'من ${day(c.startsOn!)} إلى ${day(c.endsOn!)}'
          : '';
      if (price) {
        return (
          title: '${customer ? 'حدد المقاول السعر' : 'حددتَ السعر'}: ${formatRiyals(c.price!)}${period.isEmpty ? '' : ' · $period'}',
          sub: '',
          note: '',
        );
      }
      if (period.isNotEmpty) {
        return (title: '${customer ? 'حدد المقاول مدة التنفيذ' : 'حددتَ مدة التنفيذ'} · $period', sub: '', note: '');
      }
      // Only the milestones' or the parts' amounts were set (a period given to an offer that was priced).
      return (title: customer ? 'حدد المقاول مبالغ عرضه' : 'حددتَ مبالغ عرضك', sub: '', note: '');
    case OfferChangeKind.resplit:
      final String on = c.price != null && c.price! > 0 ? ' ${formatRiyals(c.price!)}' : '';
      return (
        title: customer
            ? 'أعاد المقاول توزيع مبالغ عرضه على السعر المتفق عليه$on'
            : 'أعدتَ توزيع مبالغ عرضك على السعر المتفق عليه$on',
        sub: '',
        note: '',
      );
    case OfferChangeKind.details:
      final List<(String, String)> named = <(String, String)>[
        for (final (String, String) f in _detailFields)
          if (c.changes(f.$1)) f,
      ];
      final String note = c.changes('message') ? (c.message ?? '').trim() : '';
      if (named.length == 1) {
        switch (named.single.$1) {
          case 'message':
            return (title: customer ? 'عدّل المقاول رسالة عرضه' : 'عدّلتَ رسالة عرضك', sub: '', note: note);
          case 'warranty':
            final String w = (c.warranty ?? '').trim();
            // A cleared warranty is its own sentence («حذف»), a changed one says what it is now.
            return w.isEmpty
                ? (title: customer ? 'حذف المقاول ضمان عرضه' : 'حذفتَ ضمان عرضك', sub: '', note: '')
                : (title: customer ? 'عدّل المقاول ضمان عرضه' : 'عدّلتَ ضمان عرضك', sub: 'الضمان: $w', note: '');
          case 'stage_titles':
            return (title: customer ? 'عدّل المقاول أسماء المراحل' : 'عدّلتَ أسماء المراحل', sub: '', note: '');
          case 'line_labels':
            return (title: customer ? 'عدّل المقاول أسماء البنود' : 'عدّلتَ أسماء البنود', sub: '', note: '');
        }
      }
      // Several in one step, or a name this build does not know: «تفاصيل عرضه», with what changed listed under it.
      return (
        title: customer ? 'عدّل المقاول تفاصيل عرضه' : 'عدّلتَ تفاصيل عرضك',
        sub: named.map(((String, String) f) => f.$2).join(' · '),
        note: note,
      );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Who wrote a message
// ---------------------------------------------------------------------------------------------------------------------------

/// The writer of a step that [by] filed, for the reader [viewerIsCustomer] names (plan §6.9, §6.13):
///   * the reader's own: «أنت» and [viewerImageUrl], their own photograph;
///   * the contractor, read by the customer: the contractor's name and photograph;
///   * the customer, read by the contractor: [customerName] (the poster's FIRST name, else «العميل») and [customerImageUrl], the very
///     url the project page draws for the poster to every reader (the owner's decision of 25 Nov 2026, «b real photo»); empty, it is the
///     stock picture of a customer, which also stands in where the image fails to load. Nothing else of her is passed.
PathWriter offerPathWriter(
  RoundBy by,
  ServiceApplication q, {
  required bool viewerIsCustomer,
  required String customerName,
  required String viewerImageUrl,
  String customerImageUrl = '',
}) {
  final bool contractor = by == RoundBy.contractor;
  final bool mine = (by == RoundBy.customer) == viewerIsCustomer;
  if (mine) return PathWriter(name: kYouName, imageUrl: viewerImageUrl.trim(), contractor: contractor, mine: true);
  if (contractor) {
    final String name = q.contractorName.trim();
    return PathWriter(name: name.isEmpty ? kContractorName : name, imageUrl: q.contractorImageUrl.trim(), contractor: true);
  }
  final String first = customerName.trim();
  return PathWriter(name: first.isEmpty ? kCustomerName : first, imageUrl: customerImageUrl.trim(), contractor: false);
}

// ---------------------------------------------------------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------------------------------------------------------

/// What order two steps that happened at the same moment keep: a price round, then a step of the offer, then the visit, then a row of the
/// schedule talk (push 4b: the same (at, kind, ordinal) order every phone sorts by).
const int _rankRound = 0, _rankChange = 1, _rankVisit = 2, _rankSchedule = 3;

class _Event {
  _Event(this.at, this.rank, this.ordinal, this.seq, this.item);
  final DateTime at;
  final int rank;
  final int ordinal;
  final int seq;
  final OfferPathItem item;
}

/// The offer's path for [viewerIsCustomer], oldest first (§3.4): the offer sent; the price rounds and the offer's `changes`
/// merged by their moment, ties broken by (kind, ordinal) so the order is the same on every phone; the visit by its OWN moment
/// (a visit before a price-setting sits before it, a proposed one still ahead sits last); the pseudo-step while the price or
/// the period is owed; and the outcome.
///
/// The widgets the caller owns sit in the step they answer: [answers] in the round that waits on the viewer, [visit] (the
/// visit's card) in the visit's step, [outcome] (an accepted offer's commission) in the contractor's last step, [newPrice]
/// («سعر جديد», the contractor's) in the decision step that waits on the customer, and [onSetPrice] («حدد السعر») in the
/// contractor's pseudo-step, or [lockLine] in its place where the contractor's doors are shut (the project closed, taken down,
/// a block: `offerActionsLock`) or [holdLine] (a counter holds the price: `setPriceHoldLine`). [others] is how many offers the project holds (the contractor's sent step says «بين 5 عروض»);
/// The schedule talk's rows (`q.schedule`, push 4b) join the merge as steps of their own: [scheduleAnswers] (the viewer's «قبول» / «رفض» /
/// «موعد جديد») sit in the step of the proposal that waits on them, and [scheduleNew] («موعد جديد» alone, where no proposal waits on the
/// viewer and the talk is open to them) in the decision step beside [newPrice]. Both null where the page shuts the doors (the contractor's
/// lock states, the customer's closed project or block).
/// [projectClosed] is the project having left the open state (a booked visit ended by the closing reads «أُلغيت المعاينة»). [visitShut] is the card's own rule
/// ([visitArrangeLock] non-null: the server takes no visit proposed or confirmed on this offer now); it decides «بانتظار تأكيدك» and the invitation to propose one.
///
/// A step that carries a message names who wrote it ([offerPathWriter]): [customerName] is the poster's FIRST name for the contractor's
/// reading of the customer's bubble and [customerImageUrl] the project page's own poster photograph beside it (the contractor's page
/// only: the customer's card is never handed it, her own bubbles being «أنت»), [viewerImageUrl] the reader's OWN photograph.
List<OfferPathItem> offerPathItems(
  ServiceApplication q, {
  required bool viewerIsCustomer,
  required DateTime now,
  String myPhone = '',
  String customerName = '',
  String customerImageUrl = '',
  String viewerImageUrl = '',
  int others = 0,
  bool projectClosed = false,
  bool pairBlocked = false,
  bool visitShut = false,
  Widget? answers,
  Widget? visit,
  Widget? outcome,
  Widget? newPrice,
  Widget? scheduleAnswers,
  Widget? scheduleNew,
  VoidCallback? onSetPrice,
  String? lockLine,
  String? holdLine,
}) {
  final String today = riyadhToday(now);
  final bool waits = answers != null && offerAnswersWait(q, viewerIsCustomer: viewerIsCustomer);
  final List<OfferPathItem> path = <OfferPathItem>[];

  // 1. The offer sent. Where the price or the period was left blank the sentence says so; the contractor's also says among how
  // many offers it stands.
  path.add(OfferPathItem(
    kind: OfferPathKind.sent,
    title: talkOfferSentence(q, viewerIsCustomer: viewerIsCustomer, today: today),
    // It keeps its date, and draws no bubble: the offer's own message is a section of the contractor's page, not a step.
    when: talkAgo(q.date, now: now),
    sub: !viewerIsCustomer && others > 1 ? 'بين ${offersCountLabel(others)}' : '',
    icon: Icons.send,
    colour: AppTheme.accent,
  ));

  // 2. Everything that happened after, by its moment. A row whose moment does not read takes the one before it in its own list
  // (so a list keeps its own order); the visit's moment is its own, and one that does not read sits last.
  final List<_Event> events = <_Event>[];
  int seq = 0;
  DateTime carry = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
  for (int i = 0; i < q.rounds.length; i++) {
    final QuoteRound r = q.rounds[i];
    carry = DateTime.tryParse(r.at)?.toUtc() ?? carry;
    final bool mine = (r.by == RoundBy.customer) == viewerIsCustomer;
    final (IconData icon, Color colour) = switch (r.kind) {
      RoundKind.counter => (Icons.forum, mine ? AppTheme.accent : _amber),
      RoundKind.accepted => (Icons.handshake_outlined, _green),
      RoundKind.declined => (Icons.do_not_disturb_on_outlined, Colors.blueGrey.shade600),
    };
    final bool holdsAnswers = waits && i == q.rounds.length - 1;
    final String message = r.note.trim();
    events.add(_Event(
      carry,
      _rankRound,
      i + 1,
      seq++,
      OfferPathItem(
        kind: OfferPathKind.round,
        title: talkRoundSentence(q.rounds, i, viewerIsCustomer: viewerIsCustomer),
        when: talkAgo(r.at, now: now),
        // An acceptance with no message and a refusal with no reason draw no bubble.
        writer: message.isEmpty
            ? null
            : offerPathWriter(r.by, q,
                viewerIsCustomer: viewerIsCustomer, customerName: customerName, viewerImageUrl: viewerImageUrl, customerImageUrl: customerImageUrl),
        message: message,
        // The step that waits on the viewer says so, next to the answers: «بانتظار ردك» to the contractor, and, at the nineteenth
        // round, «هذه آخر جولة» to whichever side must answer (it can no longer counter: review B of push 4a, L-2). The header says
        // the same at the top of a path nineteen steps long; this is the copy beside the buttons.
        tag: !holdsAnswers
            ? ''
            : q.rounds.length >= kMaxCounters
                ? kLastRoundLine
                : !viewerIsCustomer && r.by == RoundBy.customer
                    ? kWaitsOnYouLine
                    : '',
        icon: icon,
        colour: colour,
        now: holdsAnswers,
        child: holdsAnswers ? answers : null,
        round: i,
        ordinal: i + 1,
        id: 'round:${i + 1}:${r.at}',
      ),
    ));
  }
  carry = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
  for (final OfferChange c in q.changes) {
    carry = c.when?.toUtc() ?? carry;
    final ({String title, String sub, String note}) words =
        offerChangeWords(c, viewerIsCustomer: viewerIsCustomer, today: today);
    events.add(_Event(
      carry,
      _rankChange,
      c.ordinal,
      seq++,
      OfferPathItem(
        kind: OfferPathKind.change,
        title: words.title,
        sub: words.sub,
        when: talkAgo(c.at, now: now),
        // Only a changed MESSAGE has one, and it is the contractor's own.
        writer: words.note.isEmpty
            ? null
            : offerPathWriter(RoundBy.contractor, q,
                viewerIsCustomer: viewerIsCustomer, customerName: customerName, viewerImageUrl: viewerImageUrl, customerImageUrl: customerImageUrl),
        message: words.note,
        icon: switch (c.kind) {
          OfferChangeKind.priced => Icons.sell_outlined,
          OfferChangeKind.resplit => Icons.balance_outlined,
          OfferChangeKind.details => Icons.edit_note_outlined,
        },
        colour: switch (c.kind) {
          OfferChangeKind.details => Colors.blueGrey.shade600,
          _ => AppTheme.accent,
        },
        child: null,
        ordinal: c.ordinal,
        id: 'change:${c.ordinal}:${c.at}',
      ),
    ));
  }
  // The schedule talk's rows, each a step: the proposal that waits on the viewer holds the answers; the LAST row also says where the talk stands
  // («بانتظار رد العميل», «تم الاتفاق على الموعد», «انتهت جولات الموعد»).
  carry = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
  // Where the talk stands: «بانتظار ردك» only above the viewer's answers (none where the doors are shut: the lock line says why), a proposal on
  // an offer that is not pending read as CLOSED, and at nine rows «هذه آخر جولة».
  final String? scheduleState = scheduleStateLine(q, viewerIsCustomer: viewerIsCustomer, answerable: scheduleAnswers != null);
  for (int i = 0; i < q.schedule.length; i++) {
    final ScheduleRound r = q.schedule[i];
    carry = r.when?.toUtc() ?? carry;
    final bool last = i == q.schedule.length - 1;
    final bool mine = (r.by == RoundBy.customer) == viewerIsCustomer;
    final ({String title, String sub, String note}) words = scheduleStepWords(r, viewerIsCustomer: viewerIsCustomer, today: today);
    final bool holdsAnswers = last && scheduleAnswers != null && r.kind == ScheduleKind.proposed && !mine && q.isPending;
    // A contractor's proposal over milestones the offer no longer has reads closed (no «قبول»), and says so.
    final bool closedNow = last &&
        q.isPending &&
        r.kind == ScheduleKind.proposed &&
        r.by == RoundBy.contractor &&
        !q.scheduleKeysMatch(r);
    // The contractor's waiting step says «بانتظار ردك» in its tag: the line under it does not say it a second time (B review, NIT 2).
    final String tag = holdsAnswers && !viewerIsCustomer ? kScheduleWaitsOnYouLine : '';
    final String? stateLine =
        last && scheduleState != null && !closedNow && !(tag.isNotEmpty && scheduleState == kScheduleWaitsOnYouLine) ? scheduleState : null;
    // A proposal that reads closed says why; to its OWN proposer what he can do (he cannot refuse it), and where the doors are shut only the reason.
    final String? closedLine = !closedNow
        ? null
        : !viewerIsCustomer
            ? scheduleClosedOwnLineFor(q)
            : scheduleAnswers == null
                ? kScheduleClosedReason
                : scheduleClosedLineFor(q);
    final (IconData icon, Color colour) = switch (r.kind) {
      ScheduleKind.proposed => (Icons.date_range_outlined, mine ? AppTheme.accent : _amber),
      ScheduleKind.accepted => (Icons.event_available_outlined, _green),
      ScheduleKind.refused => (Icons.event_busy_outlined, Colors.blueGrey.shade600),
    };
    events.add(_Event(
      carry,
      _rankSchedule,
      r.ordinal,
      seq++,
      OfferPathItem(
        kind: OfferPathKind.schedule,
        title: words.title,
        sub: <String>[
          words.sub,
          if (stateLine != null) stateLine,
          if (closedLine != null) closedLine,
        ].where((String x) => x.isNotEmpty).join('\n'),
        when: talkAgo(r.at, now: now),
        writer: words.note.isEmpty
            ? null
            : offerPathWriter(r.by, q,
                viewerIsCustomer: viewerIsCustomer, customerName: customerName, viewerImageUrl: viewerImageUrl, customerImageUrl: customerImageUrl),
        message: words.note,
        tag: tag,
        icon: icon,
        colour: colour,
        now: holdsAnswers,
        child: holdsAnswers ? scheduleAnswers : null,
        ordinal: r.ordinal,
        id: 'schedule:${r.ordinal}:${r.at}',
      ),
    ));
  }
  final OfferPathItem? visitItem = _visitItem(q,
      viewerIsCustomer: viewerIsCustomer, now: now, myPhone: myPhone, card: visit, projectClosed: projectClosed, pairBlocked: pairBlocked, visitShut: visitShut);
  if (visitItem != null) {
    events.add(_Event(
      q.visitDateTime?.toUtc() ?? DateTime.utc(9999),
      _rankVisit,
      0,
      seq++,
      visitItem,
    ));
  }
  events.sort((_Event a, _Event b) {
    final int byAt = a.at.compareTo(b.at);
    if (byAt != 0) return byAt;
    final int byRank = a.rank.compareTo(b.rank);
    if (byRank != 0) return byRank;
    final int byOrdinal = a.ordinal.compareTo(b.ordinal);
    return byOrdinal != 0 ? byOrdinal : a.seq.compareTo(b.seq);
  });
  path.addAll(events.map((_Event e) => e.item));

  // 3. What still waits: a price or a period left for the visit. Only while the offer can still be decided.
  final bool priceOwed = offerPriceOwed(q);
  final bool periodOwed = offerPeriodOwed(q);
  if (q.isPending && (priceOwed || periodOwed)) {
    final String title = priceOwed && periodOwed
        ? kPriceAndPeriodPending
        : priceOwed
            ? kPricePending
            : kPeriodPending;
    path.add(OfferPathItem(
      kind: OfferPathKind.pending,
      title: title,
      sub: viewerIsCustomer
          ? (priceOwed && periodOwed ? 'بانتظار تحديد السعر والمدة' : priceOwed ? 'بانتظار تحديد السعر' : 'بانتظار تحديد المدة')
          // The promise of a notice only beside the button that keeps it: under a lock or a hold line it promised what the contractor
          // cannot do now, and with both owed it says «تحديدهما» (B NIT 5); the period alone is «المدة»: «تحديدها» (B-R-3).
          : onSetPrice == null
              ? ''
              : (priceOwed && periodOwed ? 'يُبلَّغ العميل عند تحديدهما' : priceOwed ? 'يُبلَّغ العميل عند تحديده' : kSetDatesNotifies),
      icon: Icons.hourglass_top_outlined,
      colour: viewerIsCustomer ? Colors.grey.shade600 : _amber,
      now: !viewerIsCustomer,
      child: viewerIsCustomer
          ? null
          : onSetPrice != null
              // Only the PERIOD is owed on a priced offer: the sheet it opens is «حدد مواعيد التنفيذ» (`SetPriceNeeds.datesOnly`), and so is
              // its button (B3 re-check B, NIT). Wherever the price is owed, alone or with the period, it is «حدد السعر».
              ? _PathButton(
                  buttonKey: const ValueKey<String>('offerPathSetPrice'),
                  label: !priceOwed && periodOwed ? kSetDatesButton : kSetPriceButton,
                  icon: !priceOwed && periodOwed ? Icons.date_range_outlined : Icons.sell_outlined,
                  onPressed: onSetPrice,
                )
              : lockLine != null
                  ? OfferLockLine(lockLine, key: const ValueKey<String>('offerPathLock'))
                  : holdLine != null
                      ? OfferLockLine(holdLine, key: const ValueKey<String>('offerPathHold'))
                      : null,
    ));
  }

  // 4. The outcome, last: the decision while it waits, or what became of the offer.
  final ({String title, String sub, IconData icon, Color colour, bool now}) o =
      offerOutcomeStep(q, viewerIsCustomer: viewerIsCustomer, projectClosed: projectClosed, pairBlocked: pairBlocked);
  path.add(OfferPathItem(
    kind: OfferPathKind.outcome,
    title: o.title,
    sub: o.sub,
    // Where the contractor's «سعر جديد» was, and above the customer's buttons, the talk's end is said once more: nobody can name a price.
    tag: q.isPending && q.isTalkOver ? kTalkOverLine : '',
    icon: o.icon,
    colour: o.colour,
    now: o.now,
    child: _outcomeChild(q, viewerIsCustomer: viewerIsCustomer, outcome: outcome, newPrice: newPrice, scheduleNew: scheduleNew),
  ));
  return path;
}

/// The decision step's own widgets: the contractor's accepted-offer note, or, over a pending offer, «سعر جديد» (the contractor's) and
/// «موعد جديد» (either side's), one under the other.
Widget? _outcomeChild(ServiceApplication q,
    {required bool viewerIsCustomer, Widget? outcome, Widget? newPrice, Widget? scheduleNew}) {
  // The accepted offer's commission note only while the hire stands: a hired offer a moderator's cancel ended is cancelled, and says so in its step.
  if (!viewerIsCustomer && q.isApproved && !q.modCancelled) return outcome;
  if (!q.isPending) return null;
  final List<Widget> doors = <Widget>[
    if (!viewerIsCustomer && newPrice != null) newPrice,
    if (scheduleNew != null) scheduleNew,
  ];
  if (doors.isEmpty) return null;
  if (doors.length == 1) return doors.single;
  return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
    for (int i = 0; i < doors.length; i++) ...<Widget>[if (i > 0) SizedBox(height: 6.h), doors[i]],
  ]);
}

/// The visit's step: with its card where the caller has one (today's rule: a step only where its card is drawn), and, without
/// one, the line of a visit a closing ended. An expired proposal says so and offers another.
OfferPathItem? _visitItem(
  ServiceApplication q, {
  required bool viewerIsCustomer,
  required DateTime now,
  required String myPhone,
  required Widget? card,
  required bool projectClosed,
  required bool pairBlocked,
  required bool visitShut,
}) {
  // The visit's day on Riyadh's clock, as its card says it: an instant between 21:00 and midnight UTC is the next day there.
  final DateTime? instant = q.visitDateTime;
  final DateTime? at = instant == null ? null : riyadhClock(instant);
  final bool mine = q.visitIsMine(myPhone);
  final String other = viewerIsCustomer ? 'المقاول' : 'العميل';
  final bool proposed = q.visitStatus == SiteVisitStatus.proposed;
  final bool expired = proposed && instant != null && !instant.isAfter(now);
  // A closing (a refusal, a withdrawal, the project closed, a block) ends a booked visit and keeps its moment (5.3). Its card is
  // not drawn then: nothing is proposed or answered after it.
  // 0521: a block ends one too (the pair's visits, by the blocked person's notice), as far as this page can see a block (the device's own list, the contractor's reading of the project).
  final bool ended = q.visitStatus == SiteVisitStatus.none && at != null && (!q.isPending || projectClosed || pairBlocked);
  // 0521 (offrw B7, case 9.1): «بانتظار تأكيدك» is said only where the confirmation can be given: not where the server refuses one (`project_open`, `blocked`), where the card keeps
  // its decline and says why. The ONE rule is the card's own ([visitArrangeLock], passed by the caller as [visitShut]): a pending offer of an open project and the HIRED offer of
  // a project under way take a visit, so the step is not shut there (B7 review B, MEDIUM-3: `projectClosed` alone drew the hired offer of a project under way as shut, while its
  // card drew «يناسبني»). The same rule as «عروضي»'s line and the header.
  final bool shut = visitShut;
  if (ended) {
    return OfferPathItem(
      kind: OfferPathKind.visit,
      title: kVisitEndedTitle,
      sub: quoteDateWord(at),
      icon: Icons.event_busy_outlined,
      colour: Colors.grey.shade600,
    );
  }
  if (card == null) return null;
  if (expired && at != null) {
    return OfferPathItem(
      kind: OfferPathKind.visit,
      title: kVisitExpiredTitle,
      sub: shut ? quoteDateWord(at) : '${quoteDateWord(at)} — $kVisitProposeAnother',
      icon: Icons.event_busy_outlined,
      colour: Colors.grey.shade600,
      child: card,
    );
  }
  return OfferPathItem(
    kind: OfferPathKind.visit,
    title: switch (q.visitStatus) {
      SiteVisitStatus.confirmed => 'زيارة الموقع مؤكدة',
      SiteVisitStatus.proposed => mine ? 'اقترحت زيارة الموقع' : '$other اقترح زيارة الموقع',
      _ => 'زيارة الموقع',
    },
    sub: switch (q.visitStatus) {
      SiteVisitStatus.proposed when at != null => mine ? '${quoteDateWord(at)} — بانتظار رد $other' : shut ? quoteDateWord(at) : '${quoteDateWord(at)} — بانتظار تأكيدك',
      SiteVisitStatus.confirmed when at != null => quoteDateWord(at),
      // The contractor's own path invites a visit; the customer's card says nothing more.
      // Where the server takes no visit the step invites none (B7 review B, MEDIUM-5).
      _ => viewerIsCustomer || shut ? '' : 'اقترح موعدًا لترى الموقع قبل التنفيذ',
    },
    icon: Icons.event,
    colour: _blue,
    now: proposed && !mine && !shut,
    child: card,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------------------------------------

/// The path's steps as [PathStep]s, keyed as each page's tests have always found them: the card of an offer ([NegotiationThread],
/// whichever side reads it) `talkMove<n>` (with `talkSentence<n>`, `talkTime<n>`, `talkNote<n>`), `offerPathVisit`,
/// `offerPathPending` and `offerPathOutcome`; the contractor's own page ([QuoteJourney], [contractorPage]) `quoteStep<n>` and
/// `quoteStepWaitsOnYou`, n being the step's place in [items].
List<Widget> offerPathStepWidgets(List<OfferPathItem> items, {required bool contractorPage}) => <Widget>[
      for (int i = 0; i < items.length; i++) _stepFor(items[i], i, last: i == items.length - 1, contractorPage: contractorPage),
    ];

Widget _stepFor(OfferPathItem s, int i, {required bool last, required bool contractorPage}) {
  if (contractorPage) {
    return PathStep(
      key: ValueKey<String>('quoteStep$i'),
      title: s.title,
      sub: s.sub,
      when: s.when,
      whenKey: s.when.isEmpty ? null : ValueKey<String>('quoteWhen$i'),
      writer: s.writer,
      message: s.message,
      foldId: s.id.isEmpty ? null : s.id,
      commentKey: s.message.isEmpty ? null : ValueKey<String>('quoteNote$i'),
      writerKey: s.message.isEmpty ? null : ValueKey<String>('quoteWriter$i'),
      messageKey: s.message.isEmpty ? null : ValueKey<String>('quoteMessage$i'),
      icon: s.icon,
      colour: s.colour,
      now: s.now,
      last: last,
      tag: s.tag,
      // The end of the talk is not «بانتظار ردك»: its own key, so a page that finds «waits on you» finds it only there.
      tagKey: s.kind == OfferPathKind.outcome ? const ValueKey<String>('quoteStepTalkOver') : const ValueKey<String>('quoteStepWaitsOnYou'),
      child: s.child,
    );
  }
  final bool talk = s.kind == OfferPathKind.sent ||
      s.kind == OfferPathKind.round ||
      s.kind == OfferPathKind.change ||
      s.kind == OfferPathKind.schedule;
  return PathStep(
    key: ValueKey<String>(switch (s.kind) {
      OfferPathKind.visit => 'offerPathVisit',
      OfferPathKind.pending => 'offerPathPending',
      OfferPathKind.outcome => 'offerPathOutcome',
      _ => 'talkMove$i',
    }),
    title: s.title,
    titleKey: talk
        ? ValueKey<String>('talkSentence$i')
        : s.kind == OfferPathKind.outcome
            ? const ValueKey<String>('offerPathOutcomeTitle')
            : null,
    sub: s.sub,
    subKey: talk
        ? ValueKey<String>('talkSub$i')
        : s.kind == OfferPathKind.outcome
            ? const ValueKey<String>('offerPathOutcomeSub')
            : null,
    when: s.when,
    whenKey: s.when.isEmpty ? null : ValueKey<String>('talkTime$i'),
    writer: s.writer,
    message: s.message,
    foldId: s.id.isEmpty ? null : s.id,
    commentKey: s.message.isEmpty ? null : ValueKey<String>('talkNote$i'),
    writerKey: s.message.isEmpty ? null : ValueKey<String>('talkWriter$i'),
    messageKey: s.message.isEmpty ? null : ValueKey<String>('talkMessage$i'),
    tag: s.tag,
    tagKey: s.tag.isEmpty ? null : ValueKey<String>('talkTag$i'),
    icon: s.icon,
    colour: s.colour,
    now: s.now,
    last: last,
    child: s.child,
  );
}

/// A button that sits in a step of the path, at the start of its row. A widget of its own so that building the list of steps
/// reads no screen size: only drawing does.
/// Why the contractor's doors on the offer are shut, in the place the button would have been: a grey line with a lock.
class OfferLockLine extends StatelessWidget {
  const OfferLockLine(this.line, {super.key});

  final String line;

  @override
  Widget build(BuildContext context) => Container(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: Colors.grey.shade100,
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: Colors.black12),
        ),
        child: Row(children: <Widget>[
          Icon(Icons.lock_outline, size: 15.r, color: Colors.grey.shade600),
          SizedBox(width: 6.w),
          Expanded(child: Text(line, textAlign: TextAlign.right, style: TextStyle(fontSize: 12.r, color: Colors.grey.shade700, height: 1.4))),
        ]),
      );
}

class _PathButton extends StatelessWidget {
  const _PathButton({required this.buttonKey, required this.label, required this.icon, required this.onPressed});

  final Key buttonKey;
  final String label;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Align(
        alignment: AlignmentDirectional.centerStart,
        child: OutlinedButton.icon(
          key: buttonKey,
          onPressed: onPressed,
          icon: Icon(icon, size: 16.r),
          label: Text(label, style: TextStyle(fontSize: 12.r)),
        ),
      );
}
