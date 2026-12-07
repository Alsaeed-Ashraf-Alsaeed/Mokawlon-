// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/my_offer.dart' show OfferFilter;
import '../../../data/models/schedule_round_model.dart' show ScheduleKind, ScheduleRound;
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicRelativeTime;
import 'price_talk_sheets.dart' show priceLabelOf;
import '../applications_section.dart'
    show
        kBlockClosedClosedLine,
        kBlockClosedStepTitle,
        kCustomerBlockClosedLine,
        kCustomerBlockClosedTitle,
        kNotPickedClosedLine,
        kRefusedClosedLine,
        kWithdrawnClosedLine;
import 'minute_clock.dart';
import 'offer_path.dart';
import 'quote_terms.dart';
import 'step_comment.dart' show StepFolds;
import 'talk_header.dart';

// The price talk in words, for either side (the owner, 18 Nov 2026, first-hand: «in the offers page of the one who
// published the project these details has to be displayed to the card related to it, now I see only simple words like you
// 1900000 and an icon for the contractor rejection; fill it with all the details with proper understandable details»).
// One sentence per move, the same on the customer's card (NegotiationThread) and on the contractor's own page
// (quote_journey.dart's steps): who did what, at what price.

/// The offer's own move, first in the talk: «أرسل المقاول عرضه بـ 200,000 ريال · من 1 ديسمبر إلى 31 ديسمبر» to the
/// customer, «أرسلتَ عرضك بـ …» to the contractor (plan §4). The price only where [ServiceApplication.offeredTerms] still
/// knows it; the period AS SENT ([sentPeriodOf]): an accepted schedule round (0514) moves the offer's dates, and this line is the
/// send, so it never says the agreed ones beside the sent price (the walk of 7 Dec 2026, step 21); an offer filed before the period says
/// its days instead, where they are known. Sent with the price or the period blank, it says so: «… · السعر بعد المعاينة», «… · المدة بعد
/// المعاينة» (CO4, CO5): what the contractor set later is its own step on the path. [today] is the Riyadh day the year of a
/// day is said against.
String talkOfferSentence(ServiceApplication q, {required bool viewerIsCustomer, String? today}) {
  final ({num price, int days})? terms = q.offeredTerms;
  final bool noPrice = offerSentWithoutPrice(q);
  final bool noPeriod = offerSentWithoutPeriod(q);
  return <String>[
    viewerIsCustomer ? 'أرسل المقاول عرضه' : 'أرسلتَ عرضك',
    if (noPrice)
      ' · $kPricePending'
    else if (terms != null && terms.price > 0)
      ' بـ ${priceLabelOf(terms.price)}',
    if (noPeriod)
      ' · $kPeriodPending'
    else if (q.hasPeriod)
      ' · ${_sentPeriodLabel(q, today ?? riyadhToday())}'
    else if (terms != null && terms.days > 0)
      ' · ${quoteDaysLabel(terms.days)}',
  ].join();
}

String _sentPeriodLabel(ServiceApplication q, String today) {
  final ({String startsOn, String endsOn}) sent = sentPeriodOf(q);
  return quotePeriodLabel(sent.startsOn, sent.endsOn, today: today);
}

/// The period [q] was SENT with: the dates the FIRST accepted schedule round replaced (its `was` pair; the lowest ordinal, since every later
/// acceptance replaced an agreed period, not the sent one), or the offer's own dates where no round was accepted. Only for an offer that has a
/// period ([ServiceApplication.hasPeriod]); one sent with its period blank says «المدة بعد المعاينة» before this is asked.
({String startsOn, String endsOn}) sentPeriodOf(ServiceApplication q) {
  ScheduleRound? first;
  for (final ScheduleRound r in q.schedule) {
    if (r.kind != ScheduleKind.accepted || r.wasStartsOn.isEmpty || r.wasEndsOn.isEmpty) continue;
    if (first == null || r.ordinal < first.ordinal) first = r;
  }
  return first == null ? (startsOn: q.startsOn, endsOn: q.endsOn) : (startsOn: first.wasStartsOn, endsOn: first.wasEndsOn);
}

/// The price a round answered: the latest counter before [i] by the other side, or 0 when there is none.
num _answeredPrice(List<QuoteRound> rounds, int i) {
  final RoundBy by = rounds[i].by;
  for (int j = i - 1; j >= 0; j--) {
    if (rounds[j].kind == RoundKind.counter && rounds[j].by != by) return rounds[j].price;
  }
  return 0;
}

/// Round [i] of [rounds] as one sentence, to the reader [viewerIsCustomer] names:
///   a new price — «اقترحتَ 190,000 ريال» / «اقترح المقاول 195,000 ريال» / «اقترح العميل …» (+ «· 30 يومًا»);
///   an agreement — «وافق المقاول على سعرك 195,000 ريال» / «وافقتَ على سعر المقاول 195,000 ريال»;
///   a refusal — «رفض المقاول السعر المقترح 190,000 ريال» / «رفضتَ السعر المقترح …», naming the price it refused.
String talkRoundSentence(List<QuoteRound> rounds, int i, {required bool viewerIsCustomer}) {
  final QuoteRound r = rounds[i];
  final bool mine = (r.by == RoundBy.customer) == viewerIsCustomer;
  final String who = r.by == RoundBy.customer ? 'العميل' : 'المقاول';
  final String other = r.by == RoundBy.customer ? 'المقاول' : 'العميل';
  String money(num price) => price > 0 ? ' ${priceLabelOf(price)}' : '';
  switch (r.kind) {
    case RoundKind.counter:
      final String days = r.durationDays > 0 ? ' · ${quoteDaysLabel(r.durationDays)}' : '';
      // A counter filed before 0512 could carry only days: it proposes a new length, not a price, and says so (B-L-10; «عروضي»'s own
      // line says «اقترح … مدة جديدة» for the same round). «اقترحتَ · 30 يومًا» read as a sentence with a word missing.
      if (r.price <= 0 && r.durationDays > 0) return '${mine ? 'اقترحتَ' : 'اقترح $who'} مدة جديدة$days';
      return '${mine ? 'اقترحتَ' : 'اقترح $who'}${money(r.price)}$days';
    case RoundKind.accepted:
      final num price = r.price > 0 ? r.price : _answeredPrice(rounds, i);
      return mine ? 'وافقتَ على سعر $other${money(price)}' : 'وافق $who على سعرك${money(price)}';
    case RoundKind.declined:
      final num price = _answeredPrice(rounds, i);
      return mine ? 'رفضتَ السعر المقترح${money(price)}' : 'رفض $who السعر المقترح${money(price)}';
  }
}

/// Where the talk stands, to [viewerIsCustomer]: «تم الاتفاق على X ريال» (while the offer is pending or hired: an agreement the offer then
/// lost, by a refusal or a withdrawal, is told by the outcome step under it and not claimed here), «انتهت جولات التفاوض» once no move remains
/// ([ServiceApplication.isTalkOver]: nineteen rounds filed and nothing to answer, or twenty), «هذه آخر جولة: اقبل السعر أو
/// ارفضه» to the side that must answer the nineteenth round's counter (the twentieth round can only be an answer), «بانتظار
/// ردك», «بانتظار رد المقاول», «بانتظار رد العميل» — or null when nobody's price waits (none yet, or after a refusal).
String? talkStateLine(ServiceApplication q, {required bool viewerIsCustomer}) {
  if (q.isAgreed) {
    // Refused or withdrawn AFTER the price was agreed (or passed over): the offer's last step says so, and the header does not claim an
    // agreement above it (review A, F5).
    if (!q.isPending && !q.isApproved) return null;
    final QuoteRound agreed = q.latestRound!;
    return 'تم الاتفاق على ${priceLabelOf(agreed.price > 0 ? agreed.price : q.price)}';
  }
  if (q.isTalkOver) return kTalkOverLine;
  final RoundBy? owed = q.awaitingRoundFrom;
  if (owed == null) return null;
  if ((owed == RoundBy.customer) == viewerIsCustomer) {
    return q.canAnswer && q.rounds.length >= kMaxCounters ? kLastRoundLine : kWaitsOnYouLine;
  }
  return owed == RoundBy.contractor ? 'بانتظار رد المقاول' : 'بانتظار رد العميل';
}

/// «بانتظار ردك»: to the side whose answer the other side's price waits on. ONE constant for every place that says it or tests for it
/// (the state line, the header that leaves it to the step below, the step's tag), so a change of the words cannot bring back the
/// double line in one file and not in another (review A, F8).
const String kWaitsOnYouLine = 'بانتظار ردك';

/// The line to the side that must answer the nineteenth round's counter: it can no longer be countered, only accepted or refused.
const String kLastRoundLine = 'هذه آخر جولة: اقبل السعر أو ارفضه';

/// The line once no move remains in the price talk ([ServiceApplication.isTalkOver]). The header says it, and so does the decision step
/// (where the contractor's «سعر جديد» was), next to the buttons that are left.
const String kTalkOverLine = 'انتهت جولات التفاوض';

/// «منذ 3 ساعات», or '' for a moment that does not parse.
String talkAgo(String at, {DateTime? now}) {
  final DateTime? d = DateTime.tryParse(at);
  return d == null ? '' : arabicRelativeTime(d, now: now);
}

/// The last step of the offer's path, to the reader [viewerIsCustomer] names: the customer's decision while it waits, or what
/// became of the offer — accepted, refused (and closed for good), turned out by the hire of another, or withdrawn by its
/// contractor (and closed for good). The owner, 23 Nov 2026, first-hand: «when the user refuse you have to show in the stepper
/// of each side card that the user refused the offer», and of a withdrawal: «the stepper in the user offers card should show it».
///
/// [projectClosed]: the project left the open state. The customer's decision then cannot be «اقبل العرض»: the card's lock line says the
/// offer cannot be accepted (`project_open`) and only the refusal is left, so the step says to reopen first (B-R-1).
({String title, String sub, IconData icon, Color colour, bool now}) offerOutcomeStep(ServiceApplication q,
    {required bool viewerIsCustomer, bool projectClosed = false, bool pairBlocked = false}) {
  // A moderator's cancel of the project ended the offer, the hired one too (it is still `approved` with the mark, so this is asked before the status): «ملغي»,
  // the word of its chip, for both sides and nothing more: no new sentence. The contractor's own page and card carry W5 beside it, as the lock under the offer.
  if (q.modCancelled) {
    return (title: OfferFilter.cancelled.label, sub: '', icon: Icons.block, colour: Colors.grey.shade700, now: true);
  }
  switch (q.status) {
    case ServiceApplicationStatus.pending:
      // A blocked pair: the hire stays `hire_blocked` whatever the project's state, so the step must not promise «اقبل العرض» or a reopening
      // that would not help (offrw B2c, 4a's re-check, A-R2): only the refusal is left.
      if (viewerIsCustomer && pairBlocked) {
        return (title: 'قرارك', sub: kCustomerBlockedDecisionLine, icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false);
      }
      if (viewerIsCustomer && projectClosed) {
        return (title: 'قرارك', sub: kCustomerClosedDecisionLine, icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false);
      }
      return viewerIsCustomer
          ? (title: 'قرارك', sub: 'اقبل العرض أو ارفضه', icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false)
          : (title: 'قرار العميل', sub: 'يقبل العرض أو يختار غيره', icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false);
    case ServiceApplicationStatus.approved:
      return viewerIsCustomer
          ? (title: 'قبلت هذا العرض', sub: 'تواصل مع المقاول في المحادثة لبدء التنفيذ', icon: Icons.check_circle, colour: _green, now: true)
          : (title: 'العميل قبل عرضك', sub: 'تواصل مع العميل في المحادثة لبدء التنفيذ', icon: Icons.check_circle, colour: _green, now: true);
    case ServiceApplicationStatus.rejected:
      // The customer's block ended it (BL1's `closed_by_block_at`): closed for good, and said so to each side in its own words (S20, S18), before any other reason.
      if (q.blockClosed) {
        return viewerIsCustomer
            ? (title: kCustomerBlockClosedTitle, sub: kCustomerBlockClosedLine, icon: Icons.block, colour: Colors.grey.shade700, now: true)
            : (title: kBlockClosedStepTitle, sub: kBlockClosedClosedLine, icon: Icons.block, colour: Colors.grey.shade700, now: true);
      }
      if (q.notPicked) {
        return viewerIsCustomer
            ? (title: 'اخترت عرضًا آخر', sub: kCustomerNotPickedLine, icon: Icons.do_not_disturb_on_outlined, colour: Colors.grey.shade700, now: true)
            : (title: 'اختار العميل عرضًا آخر', sub: kNotPickedClosedLine, icon: Icons.do_not_disturb_on_outlined, colour: Colors.grey.shade700, now: true);
      }
      return viewerIsCustomer
          ? (title: 'رفضت هذا العرض', sub: kCustomerRefusedLine, icon: Icons.cancel_outlined, colour: _red, now: true)
          : (title: 'رفض العميل عرضك', sub: kRefusedClosedLine, icon: Icons.cancel_outlined, colour: _red, now: true);
    case ServiceApplicationStatus.withdrawn:
      return viewerIsCustomer
          ? (title: 'المقاول سحب عرضه', sub: kCustomerWithdrawnLine, icon: Icons.undo, colour: Colors.blueGrey.shade600, now: true)
          : (title: 'سحبت العرض', sub: kWithdrawnClosedLine, icon: Icons.undo, colour: Colors.blueGrey.shade600, now: true);
  }
}

/// The customer's decision step over a PENDING offer of a project that is closed: the accepting waits for the reopening, the refusing does
/// not (0510 `application_decide` asks «open» only of a hire). Under the card's lock line (`kCustomerOfferClosedLine`); a draft of the
/// owner's words.
const String kCustomerClosedDecisionLine = 'أعد فتح المشروع لقبول العرض، أو ارفضه';

/// The same step over a pair that is blocked: the offer cannot be accepted (`hire_blocked`) whether the project is open or closed, so only the
/// refusal is offered. A draft of the owner's words.
const String kCustomerBlockedDecisionLine = 'لا يمكن قبول هذا العرض بسبب الحظر، ويمكنك رفضه';

/// The customer's words under the last step of an offer closed for good (0485, 0510).
const String kCustomerRefusedLine = 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك';
const String kCustomerNotPickedLine = 'أُغلق هذا العرض بعد قبولك عرضًا آخر';
const String kCustomerWithdrawnLine = 'لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى';

const Color _green = Color(0xFF2E7D32);
const Color _red = Color(0xFFC62828);

/// «مسار العرض» on the customer's card of an offer (the owner, 23 Nov 2026, first-hand: «The stepper looks bad in the user side
/// make it like the contractor side»): the contractor's «مسار عرضك» path ([PathStep]) — the offer sent, every move of the price
/// talk OLDEST FIRST, each a full sentence with its date at the end of its title's row and its message as a comment under it
/// (Design A), the site visit while one is in play with its card in its step, and the last step: the customer's decision, or what
/// became of the offer ([offerOutcomeStep]). Above the steps, once the price was talked over, the [TalkHeader]: the price that
/// stands now («السعر الحالي»), the offer's first price struck under it once it moved, and where the talk stands. The viewer's
/// answers to a price that waits on them sit in that step. The dates read the clock again each minute ([MinuteClock]).
///
/// The price talk exists because the haggling was happening in the chat, where it is a scroll of sentences neither side can point
/// at afterwards; the number that ends up agreed is the number both sides have to have seen agreed.
///
/// Read-only: the actions live with the caller, which owns the write.
class NegotiationThread extends StatelessWidget {
  const NegotiationThread({
    super.key,
    required this.application,
    required this.viewerIsCustomer,
    this.answers,
    this.visit,
    this.scheduleAnswers,
    this.scheduleNew,
    this.myPhone = '',
    this.customerName = '',
    this.viewerImageUrl = '',
    this.projectClosed = false,
    this.pairBlocked = false,
    this.visitShut = false,
    this.now,
  });

  final ServiceApplication application;

  /// Decides which side reads as «أنت». Compared on phone numbers by the
  /// caller — this is presentation, not authorisation.
  final bool viewerIsCustomer;

  /// The viewer's answers to a price that waits on them (accept, refuse, another price), drawn in the step that waits.
  /// The caller owns the write.
  final Widget? answers;

  /// The site visit's own card ([SiteVisitCard]), drawn in the visit's step. Null: no visit step.
  final Widget? visit;

  /// The viewer's answers to a schedule proposal that waits on them («قبول» / «رفض» / «موعد جديد»), drawn in that proposal's step.
  final Widget? scheduleAnswers;

  /// «موعد جديد» where no proposal waits on the viewer and the talk is open to them: in the decision step.
  final Widget? scheduleNew;

  /// The reader's phone: whose proposal a visit is, where the server did not say ([ServiceApplication.visitIsMine]).
  final String myPhone;

  /// The project's poster's FIRST name, as the contractor's page names the customer in a bubble (else «العميل»). Not drawn on the
  /// customer's own reading, where the customer is «أنت».
  final String customerName;

  /// The viewer's OWN photograph: the picture of the bubbles they wrote. Never anyone else's.
  final String viewerImageUrl;

  /// The project has left the open state: a booked visit a closing ended reads «أُلغيت المعاينة» (5.3).
  final bool projectClosed;

  /// The customer has blocked this offer's contractor: the last step offers only the refusal.
  final bool pairBlocked;

  /// The server takes no visit proposed or confirmed on this offer now ([visitArrangeLock] non-null): the visit's step says no «بانتظار تأكيدك» and invites none.
  final bool visitShut;

  /// The clock the times are read on; tests pass one. Each minute shown moves it on a minute ([MinuteClock]).
  final DateTime? now;

  @override
  Widget build(BuildContext context) => MinuteClock(now: now, builder: _drawn);

  Widget _drawn(BuildContext context, DateTime clock) {
    final ServiceApplication q = application;
    // The answers sit in the last move when it is the other side's price that waits on the viewer.
    final bool answersInStep = answers != null && offerAnswersWait(q, viewerIsCustomer: viewerIsCustomer);
    // The ONE path both sides draw (offer_path.dart): the offer sent, every move of the price talk and every other step of the
    // offer merged by their moment, the visit by its own, what still waits, and the outcome.
    final List<Widget> steps = offerPathStepWidgets(
      offerPathItems(
        q,
        viewerIsCustomer: viewerIsCustomer,
        now: clock,
        myPhone: myPhone,
        customerName: customerName,
        viewerImageUrl: viewerImageUrl,
        projectClosed: projectClosed,
        pairBlocked: pairBlocked,
        visitShut: visitShut,
        answers: answers,
        visit: visit,
        scheduleAnswers: scheduleAnswers,
        scheduleNew: scheduleNew,
      ),
      contractorPage: false,
    );

    // What the reader unfolded stays with its step across the minute redraw and the page's re-read ([StepFolds]).
    return StepFolds(child: Container(
      key: const ValueKey<String>('talkBox'),
      margin: EdgeInsets.only(top: 10.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: const Color(0xFFE3E6E3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(children: <Widget>[
            Icon(Icons.route_outlined, size: 17.r, color: AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Text(viewerIsCustomer ? 'مسار العرض' : 'مسار عرضك',
                  key: const ValueKey<String>('offerPathTitle'),
                  style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
            ),
          ]),
          if (TalkHeader.isShownFor(q)) ...<Widget>[
            SizedBox(height: 6.h),
            // The card's lock lines (a blocked contractor, a closed project) are the two things that take her answers away.
            TalkHeader(application: q, viewerIsCustomer: viewerIsCustomer, answerable: !pairBlocked && !projectClosed),
          ],
          // Answers with no step to sit in (a caller's answers with no move of the other side's waiting): under the header.
          if (answers != null && !answersInStep) ...<Widget>[SizedBox(height: 8.h), answers!],
          SizedBox(height: 10.h),
          ...steps,
        ],
      ),
    ));
  }
}
