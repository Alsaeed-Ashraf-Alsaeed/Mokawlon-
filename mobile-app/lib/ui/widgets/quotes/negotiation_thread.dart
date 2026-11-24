// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/service_application_model.dart';
import '../../../data/riyadh_time.dart' show riyadhClock;
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicRelativeTime;
import '../project_plan/plan_widgets.dart' show formatRiyals;
import '../applications_section.dart' show kNotPickedClosedLine, kRefusedClosedLine, kWithdrawnClosedLine;
import 'path_step.dart';
import 'quote_journey.dart' show quoteDateWord;
import 'quote_terms.dart';

// The price talk in words, for either side (the owner, 18 Nov 2026, first-hand: «in the offers page of the one who
// published the project these details has to be displayed to the card related to it, now I see only simple words like you
// 1900000 and an icon for the contractor rejection; fill it with all the details with proper understandable details»).
// One sentence per move, the same on the customer's card (NegotiationThread) and on the contractor's own page
// (quote_journey.dart's steps): who did what, at what price.

/// The offer's own move, first in the talk: «أرسل المقاول عرضه بـ 200,000 ريال · من 1 ديسمبر إلى 31 ديسمبر» to the
/// customer, «أرسلتَ عرضك بـ …» to the contractor (plan §4). The price only where [ServiceApplication.offeredTerms] still
/// knows it; the period always, since a talk never moves it (0501); an offer filed before the period says its days instead,
/// where they are known. [today] is the Riyadh day the year of a day is said against.
String talkOfferSentence(ServiceApplication q, {required bool viewerIsCustomer, String? today}) {
  final ({num price, int days})? terms = q.offeredTerms;
  return <String>[
    viewerIsCustomer ? 'أرسل المقاول عرضه' : 'أرسلتَ عرضك',
    if (terms != null && terms.price > 0) ' بـ ${formatRiyals(terms.price)}',
    if (q.hasPeriod)
      ' · ${quotePeriodLabel(q.startsOn, q.endsOn, today: today ?? riyadhToday())}'
    else if (terms != null && terms.days > 0)
      ' · ${quoteDaysLabel(terms.days)}',
  ].join();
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
  String money(num price) => price > 0 ? ' ${formatRiyals(price)}' : '';
  switch (r.kind) {
    case RoundKind.counter:
      final String days = r.durationDays > 0 ? ' · ${quoteDaysLabel(r.durationDays)}' : '';
      return '${mine ? 'اقترحتَ' : 'اقترح $who'}${money(r.price)}$days';
    case RoundKind.accepted:
      final num price = r.price > 0 ? r.price : _answeredPrice(rounds, i);
      return mine ? 'وافقتَ على سعر $other${money(price)}' : 'وافق $who على سعرك${money(price)}';
    case RoundKind.declined:
      final num price = _answeredPrice(rounds, i);
      return mine ? 'رفضتَ السعر المقترح${money(price)}' : 'رفض $who السعر المقترح${money(price)}';
  }
}

/// Where the talk stands, to [viewerIsCustomer]: «تم الاتفاق على X ريال», «انتهت جولات التفاوض» once no move remains
/// ([ServiceApplication.isTalkOver]: nineteen rounds filed and nothing to answer, or twenty), «هذه آخر جولة: اقبل السعر أو
/// ارفضه» to the side that must answer the nineteenth round's counter (the twentieth round can only be an answer), «بانتظار
/// ردك», «بانتظار رد المقاول», «بانتظار رد العميل» — or null when nobody's price waits (none yet, or after a refusal).
String? talkStateLine(ServiceApplication q, {required bool viewerIsCustomer}) {
  if (q.isAgreed) {
    final QuoteRound agreed = q.latestRound!;
    return 'تم الاتفاق على ${formatRiyals(agreed.price > 0 ? agreed.price : q.price)}';
  }
  if (q.isTalkOver) return 'انتهت جولات التفاوض';
  final RoundBy? owed = q.awaitingRoundFrom;
  if (owed == null) return null;
  if ((owed == RoundBy.customer) == viewerIsCustomer) {
    return q.canAnswer && q.rounds.length >= kMaxCounters ? kLastRoundLine : 'بانتظار ردك';
  }
  return owed == RoundBy.contractor ? 'بانتظار رد المقاول' : 'بانتظار رد العميل';
}

/// The line to the side that must answer the nineteenth round's counter: it can no longer be countered, only accepted or refused.
const String kLastRoundLine = 'هذه آخر جولة: اقبل السعر أو ارفضه';

/// «منذ 3 ساعات», or '' for a moment that does not parse.
String talkAgo(String at, {DateTime? now}) {
  final DateTime? d = DateTime.tryParse(at);
  return d == null ? '' : arabicRelativeTime(d, now: now);
}

/// The last step of the offer's path, to the reader [viewerIsCustomer] names: the customer's decision while it waits, or what
/// became of the offer — accepted, refused (and closed for good), turned out by the hire of another, or withdrawn by its
/// contractor (and closed for good). The owner, 23 Nov 2026, first-hand: «when the user refuse you have to show in the stepper
/// of each side card that the user refused the offer», and of a withdrawal: «the stepper in the user offers card should show it».
({String title, String sub, IconData icon, Color colour, bool now}) offerOutcomeStep(ServiceApplication q,
    {required bool viewerIsCustomer}) {
  switch (q.status) {
    case ServiceApplicationStatus.pending:
      return viewerIsCustomer
          ? (title: 'قرارك', sub: 'اقبل العرض أو ارفضه', icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false)
          : (title: 'قرار العميل', sub: 'يقبل العرض أو يختار غيره', icon: Icons.flag_outlined, colour: Colors.grey.shade600, now: false);
    case ServiceApplicationStatus.approved:
      return viewerIsCustomer
          ? (title: 'قبلت هذا العرض', sub: 'تواصل مع المقاول في المحادثة لبدء التنفيذ', icon: Icons.check_circle, colour: _green, now: true)
          : (title: 'العميل قبل عرضك', sub: 'تواصل مع العميل في المحادثة لبدء التنفيذ', icon: Icons.check_circle, colour: _green, now: true);
    case ServiceApplicationStatus.rejected:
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

/// The customer's words under the last step of an offer closed for good (0485, 0510).
const String kCustomerRefusedLine = 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك';
const String kCustomerNotPickedLine = 'أُغلق هذا العرض بعد قبولك عرضًا آخر';
const String kCustomerWithdrawnLine = 'لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى';

const Color _amber = Color(0xFFB26A00);
const Color _blue = Color(0xFF1565C0);
const Color _green = Color(0xFF2E7D32);
const Color _red = Color(0xFFC62828);

/// «مسار العرض» on the customer's card of an offer (the owner, 23 Nov 2026, first-hand: «The stepper looks bad in the user side
/// make it like the contractor side»): the contractor's «مسار عرضك» path ([PathStep]) — the offer sent, every move of the price
/// talk OLDEST FIRST, each a full sentence with its time and its message in a bubble, the site visit while one is in play with
/// its card in its step, and the last step: the customer's decision, or what became of the offer ([offerOutcomeStep]). Above the
/// steps, once the price was talked over, the price that stands now («السعر الحالي»), the offer's first price struck under it
/// once it moved, and where the talk stands. The viewer's answers to a price that waits on them sit in that step.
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
    this.myPhone = '',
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

  /// The reader's phone: whose proposal a visit is, where the server did not say ([ServiceApplication.visitIsMine]).
  final String myPhone;

  /// The clock the times are read on; tests pass one.
  final DateTime? now;

  @override
  Widget build(BuildContext context) {
    final ServiceApplication q = application;
    final bool talked = q.hasNegotiation;
    final ({num price, int days})? first = q.offeredTerms;
    final bool moved = talked && first != null && first.price > 0 && q.hasPrice && first.price != q.price;
    final String? state = talked ? talkStateLine(q, viewerIsCustomer: viewerIsCustomer) : null;
    final Color stateTone = q.isAgreed
        ? _green
        : state == 'بانتظار ردك' || state == kLastRoundLine
            ? _amber
            : AppTheme.textSecondary;
    final RoundBy me = viewerIsCustomer ? RoundBy.customer : RoundBy.contractor;
    // The answers sit in the last move when it is the other side's price that waits on the viewer.
    final bool answersInStep = answers != null && q.rounds.isNotEmpty && q.awaitingRoundFrom == me;

    final List<Widget> steps = <Widget>[
      PathStep(
        key: const ValueKey<String>('talkMove0'),
        title: talkOfferSentence(q, viewerIsCustomer: viewerIsCustomer, today: riyadhToday(now)),
        titleKey: const ValueKey<String>('talkSentence0'),
        sub: talkAgo(q.date, now: now),
        subKey: const ValueKey<String>('talkTime0'),
        icon: Icons.send,
        colour: AppTheme.accent,
      ),
      for (int i = 0; i < q.rounds.length; i++) _round(q, i, waits: answersInStep && i == q.rounds.length - 1),
      if (visit != null) _visit(q),
      _outcome(q),
    ];

    return Container(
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
          if (talked) ...<Widget>[
            SizedBox(height: 6.h),
            // A Wrap: at the largest text size on a small phone the price and the struck one break onto two lines rather
            // than run past the box.
            Wrap(
              spacing: 8.w,
              runSpacing: 2.h,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                if (q.hasPrice)
                  Text(
                    // After the customer refused this very price it still stands, and the card says so (LD-1).
                    'السعر الحالي: ${formatRiyals(q.price)}${viewerIsCustomer && q.customerRefusedStandingPrice ? ' (رفضته)' : ''}',
                    key: const ValueKey<String>('talkCurrent'),
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
                  ),
                if (moved)
                  Text(
                    formatRiyals(first.price),
                    key: const ValueKey<String>('talkFirstPrice'),
                    style: TextStyle(
                      fontSize: 11.5.r,
                      color: AppTheme.textFaint,
                      decoration: TextDecoration.lineThrough,
                    ),
                  ),
              ],
            ),
          ],
          if (state != null) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              state,
              key: const ValueKey<String>('talkState'),
              style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: stateTone),
            ),
          ],
          // Answers with no step to sit in (a caller's answers with no move of the other side's waiting): under the state.
          if (answers != null && !answersInStep) ...<Widget>[SizedBox(height: 8.h), answers!],
          SizedBox(height: 10.h),
          ...steps,
        ],
      ),
    );
  }

  /// Move [i] of the talk: its sentence, its time, its message, in the contractor's path's colours — the other side's price
  /// amber, the viewer's own the accent, an agreement green, a refusal of a price grey.
  Widget _round(ServiceApplication q, int i, {required bool waits}) {
    final QuoteRound r = q.rounds[i];
    final bool mine = (r.by == RoundBy.customer) == viewerIsCustomer;
    final (IconData icon, Color colour) = switch (r.kind) {
      RoundKind.counter => (Icons.forum, mine ? AppTheme.accent : _amber),
      RoundKind.accepted => (Icons.handshake_outlined, _green),
      RoundKind.declined => (Icons.do_not_disturb_on_outlined, Colors.blueGrey.shade600),
    };
    return PathStep(
      key: ValueKey<String>('talkMove${i + 1}'),
      title: talkRoundSentence(q.rounds, i, viewerIsCustomer: viewerIsCustomer),
      titleKey: ValueKey<String>('talkSentence${i + 1}'),
      sub: talkAgo(r.at, now: now),
      subKey: ValueKey<String>('talkTime${i + 1}'),
      note: r.note.trim(),
      noteKey: ValueKey<String>('talkNote${i + 1}'),
      icon: icon,
      colour: colour,
      now: waits,
      child: waits ? answers : null,
    );
  }

  /// The site visit while one is in play, its card in its step, as the contractor's path draws it.
  Widget _visit(ServiceApplication q) {
    // The visit's day on Riyadh's clock, as its card and the contractor's path say it: an instant between 21:00 and midnight
    // UTC is the next day there.
    final DateTime? instant = q.visitDateTime;
    final DateTime? at = instant == null ? null : riyadhClock(instant);
    final bool mine = q.visitIsMine(myPhone);
    final String other = viewerIsCustomer ? 'المقاول' : 'العميل';
    return PathStep(
      key: const ValueKey<String>('offerPathVisit'),
      title: switch (q.visitStatus) {
        SiteVisitStatus.confirmed => 'زيارة الموقع مؤكدة',
        SiteVisitStatus.proposed => mine ? 'اقترحت زيارة الموقع' : '$other اقترح زيارة الموقع',
        _ => 'زيارة الموقع',
      },
      sub: switch (q.visitStatus) {
        SiteVisitStatus.proposed when at != null => '${quoteDateWord(at)} — ${mine ? 'بانتظار رد $other' : 'بانتظار تأكيدك'}',
        SiteVisitStatus.confirmed when at != null => quoteDateWord(at),
        _ => '',
      },
      icon: Icons.event,
      colour: _blue,
      now: q.visitStatus == SiteVisitStatus.proposed && !mine,
      child: visit,
    );
  }

  /// The last step: the decision, or what became of the offer ([offerOutcomeStep]).
  Widget _outcome(ServiceApplication q) {
    final ({String title, String sub, IconData icon, Color colour, bool now}) o =
        offerOutcomeStep(q, viewerIsCustomer: viewerIsCustomer);
    return PathStep(
      key: const ValueKey<String>('offerPathOutcome'),
      title: o.title,
      titleKey: const ValueKey<String>('offerPathOutcomeTitle'),
      sub: o.sub,
      subKey: const ValueKey<String>('offerPathOutcomeSub'),
      icon: o.icon,
      colour: o.colour,
      now: o.now,
      last: true,
    );
  }
}
