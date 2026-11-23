// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/riyadh_time.dart' show riyadhClock;
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicRelativeTime;
import '../applications_section.dart' show kNotPickedClosedLine, myQuoteStatus;
import '../project_card.dart' show offersCountLabel;
import '../project_plan/plan_widgets.dart' show formatRiyals;
import 'negotiation_thread.dart' show talkRoundSentence;
import 'quote_terms.dart';

const Color _amber = Color(0xFFB26A00);
const Color _blue = Color(0xFF1565C0);
const Color _green = Color(0xFF2E7D32);
const Color _red = Color(0xFFC62828);

/// «28 نوفمبر».
String quoteDateWord(DateTime d) {
  const List<String> months = <String>[
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  ];
  return '${d.day} ${months[d.month - 1]}';
}

String _ago(String iso, {DateTime? now}) {
  final DateTime? d = DateTime.tryParse(iso);
  return d == null ? '' : arabicRelativeTime(d, now: now);
}

/// One step of [QuoteJourney]'s path.
typedef QuoteStep = ({String title, String sub, IconData icon, Color colour, bool now, Widget? child});

/// The steps of the contractor's own offer, in the order they happened, then what waits: the offer sent; each
/// exchange on the price; the site visit; and the customer's decision (or its outcome). [answers] sits in the step
/// that waits on the contractor's answer, [visit] in the visit's step, [outcome] in an accepted offer's last step.
List<QuoteStep> quoteJourneySteps(
  ServiceApplication q,
  AskedService project, {
  required DateTime now,
  required String myPhone,
  Widget? answers,
  Widget? visit,
  Widget? outcome,
}) {
  final List<QuoteStep> steps = <QuoteStep>[];
  final int others = project.applicationsCount;
  // The offer as it was sent: a talk that moved the price has moved it from this (0489), and where nobody can say what it
  // was any more, no price is said rather than the one that stands now ([ServiceApplication.offeredTerms]).
  final ({num price, int days})? sent = q.offeredTerms;
  steps.add((
    title: 'أرسلت عرضك',
    sub: <String>[
      if (sent != null && sent.price > 0) formatRiyals(sent.price),
      if (sent != null && sent.days > 0) quoteDaysLabel(sent.days),
      _ago(q.date, now: now),
      if (others > 1) 'بين ${offersCountLabel(others)}',
    ].where((String s) => s.isNotEmpty).join(' · '),
    icon: Icons.send,
    colour: AppTheme.accent,
    now: false,
    child: null,
  ));

  final bool answerWaits = q.awaitingRoundFrom == RoundBy.contractor && q.canCounter && answers != null;
  for (int i = 0; i < q.rounds.length; i++) {
    final QuoteRound r = q.rounds[i];
    final bool customer = r.by == RoundBy.customer;
    final bool last = i == q.rounds.length - 1;
    // The same sentence the customer's card says, in the contractor's words (the owner, 18 Nov 2026: «fill it with all the
    // details with proper understandable details»): who did what, at what price.
    final String title = talkRoundSentence(q.rounds, i, viewerIsCustomer: false);
    final IconData icon;
    Color colour;
    switch (r.kind) {
      case RoundKind.counter:
        icon = Icons.forum;
        colour = customer ? _amber : AppTheme.accent;
      case RoundKind.accepted:
        icon = Icons.handshake_outlined;
        colour = _green;
      case RoundKind.declined:
        icon = Icons.do_not_disturb_on_outlined;
        colour = Colors.blueGrey.shade600;
    }
    // The answers sit in the step that waits on the contractor: the customer's price, or — after a refusal, by either side —
    // the last step, where the contractor may name a new price (0489).
    final bool waits = last && ((answerWaits && customer) || (r.kind == RoundKind.declined && answers != null && q.canCounter));
    steps.add((
      title: title,
      sub: <String>[if (r.note.trim().isNotEmpty) '«${r.note.trim()}»', _ago(r.at, now: now)]
          .where((String s) => s.isNotEmpty)
          .join(' · '),
      icon: icon,
      colour: colour,
      now: waits,
      child: waits ? answers : null,
    ));
  }

  if (visit != null) {
    // The visit's day on Riyadh's clock, as its card says it ([formatVisitMoment]): an instant between 21:00 and midnight UTC
    // is the next day there.
    final DateTime? instant = q.visitDateTime;
    final DateTime? at = instant == null ? null : riyadhClock(instant);
    final bool mine = q.visitIsMine(myPhone);
    final bool waitsOnMe = q.visitStatus == SiteVisitStatus.proposed && !mine;
    steps.add((
      title: switch (q.visitStatus) {
        SiteVisitStatus.confirmed => 'زيارة الموقع مؤكدة',
        SiteVisitStatus.proposed => mine ? 'اقترحت زيارة الموقع' : 'العميل اقترح زيارة الموقع',
        _ => 'زيارة الموقع',
      },
      sub: switch (q.visitStatus) {
        SiteVisitStatus.proposed when at != null =>
          '${quoteDateWord(at)} — ${mine ? 'بانتظار رد العميل' : 'بانتظار تأكيدك'}',
        SiteVisitStatus.confirmed when at != null => quoteDateWord(at),
        _ => 'اقترح موعدًا لترى الموقع قبل التنفيذ',
      },
      icon: Icons.event,
      colour: _blue,
      now: waitsOnMe,
      child: visit,
    ));
  }

  switch (q.status) {
    // An offer never expires (the owner, 16 Nov 2026: «the offer should never expire»): a pending one
    // waits on the customer's decision however long ago it was sent.
    case ServiceApplicationStatus.pending:
      steps.add((
        title: 'قرار العميل',
        sub: 'يقبل العرض أو يختار غيره',
        icon: Icons.flag_outlined,
        colour: Colors.grey.shade600,
        now: false,
        child: null,
      ));
    case ServiceApplicationStatus.approved:
      steps.add((
        title: 'العميل قبل عرضك',
        sub: 'تواصل مع العميل في المحادثة لبدء التنفيذ',
        icon: Icons.check_circle,
        colour: _green,
        now: true,
        child: outcome,
      ));
    // Turned out by a hire of another offer, «لم يتم اختيار عرضك», or refused on its own (the owner, 17 Nov 2026, first-hand:
    // «refused or better status (not picked)»). Turned out, it is closed for good, whatever the project's state (18 Nov 2026,
    // first-hand: «all the other offers should be closed and can't be modified»; 0485). Refused on its own, sending it again is
    // offered while the project still takes offers (the owner's pick, the same day).
    case ServiceApplicationStatus.rejected:
      final bool notPicked = q.notPicked;
      steps.add((
        title: notPicked ? 'اختار العميل عرضًا آخر' : 'رفض العميل عرضك',
        sub: notPicked
            ? kNotPickedClosedLine
            : project.isOpen
                ? 'يمكنك تعديل عرضك وإرساله من جديد ما دام المشروع مفتوحًا'
                : 'لم يعد المشروع يستقبل عروضًا',
        icon: notPicked ? Icons.do_not_disturb_on_outlined : Icons.cancel_outlined,
        colour: notPicked ? Colors.grey.shade700 : _red,
        now: true,
        child: null,
      ));
    case ServiceApplicationStatus.withdrawn:
      steps.add((title: 'سحبت العرض', sub: 'لم يعد العميل يراه بين العروض', icon: Icons.undo, colour: Colors.blueGrey.shade600, now: true, child: null));
  }
  return steps;
}

/// «عرضي على هذا المشروع», design C (the owner, 16 Nov 2026: «C», of seven rendered): the offer's path first («مسار
/// عرضك»: what happened, and what waits now, with its buttons in its step), then the offer as sent («العرض كما أرسلته»:
/// the price as sent and how it is priced, when the work runs, the warranty and the price lines; plan §4), the
/// milestones with their amounts as they stand now, and the contractor's message.
class QuoteJourney extends StatelessWidget {
  const QuoteJourney({
    super.key,
    required this.application,
    required this.project,
    required this.myPhone,
    this.answers,
    this.visit,
    this.outcome,
    this.now,
  });

  final ServiceApplication application;
  final AskedService project;

  /// The reader's phone: whose proposal a visit is, where the server did not say ([ServiceApplication.visitIsMine]).
  final String myPhone;

  /// The answers to the customer's price (accept, decline, another price): drawn in the step that waits on them.
  final Widget? answers;

  /// The site visit's own card ([SiteVisitCard]): drawn in the visit's step. Null: no visit step.
  final Widget? visit;

  /// An accepted offer's commission: drawn in its last step.
  final Widget? outcome;

  /// The clock the validity is read on; tests pass one.
  final DateTime? now;

  @override
  Widget build(BuildContext context) {
    final ServiceApplication q = application;
    final List<QuoteStep> steps =
        quoteJourneySteps(q, project,
            now: now ?? DateTime.now(), myPhone: myPhone, answers: answers, visit: visit, outcome: outcome);
    final String today = riyadhToday(now);
    // The offer as it was SENT (plan §1.4b-10, §14.3): a price talk moves the price (0489) and never the way it is priced, the
    // period, the warranty or the lines, so the price said here is the one sent ([ServiceApplication.offeredTerms]), and none
    // where nobody can say it any more, rather than the one that stands now.
    final ({num price, int days})? sent = q.offeredTerms;
    final num sentPrice = sent?.price ?? 0;
    final int sentDays = sent?.days ?? 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _section('مسار عرضك', Icons.route_outlined, <Widget>[
          for (int i = 0; i < steps.length; i++) _step(steps[i], last: i == steps.length - 1, index: i),
        ], key: const ValueKey<String>('quoteJourneyPath'), trailing: _status(q)),
        _section('العرض كما أرسلته', Icons.description_outlined, <Widget>[
          if (sentPrice > 0) _kv('السعر', formatRiyals(sentPrice), bold: true, key: 'quoteSentPrice'),
          // The sheet's own two words, where there are lines for the choice to be about.
          if (sentPrice > 0 && q.hasBreakdown)
            _kv('طريقة التسعير', q.priceMode == QuotePriceMode.parts ? 'سعر بالبنود' : 'سعر إجمالي',
                icon: Icons.tune, key: 'quoteSentMode'),
          if (q.hasPeriod)
            _kv('مدة التنفيذ', quotePeriodWithDays(q, today: today), icon: Icons.date_range_outlined, key: 'quoteSentPeriod')
          else if (sentDays > 0)
            _kv('مدة التنفيذ', quoteDaysLabel(sentDays), icon: Icons.timer_outlined, key: 'quoteSentPeriod'),
          _kv('أُرسل', _ago(q.date), icon: Icons.send_outlined),
          if (q.warranty.isNotEmpty)
            _block('الضمان', q.warranty, icon: Icons.verified_user_outlined, key: 'quoteSentWarranty'),
          if (q.hasBreakdown) ...<Widget>[
            Divider(height: 20.h),
            _breakdown(q),
          ],
        ], key: const ValueKey<String>('quoteJourneySent')),
        // Out of «العرض كما أرسلته» (plan §14.3): a price talk re-splits the milestones' amounts (0489), so they are drawn as
        // they stand now, each with its end date.
        if (q.isStaged)
          _section('المراحل', Icons.view_timeline_outlined, <Widget>[_stages(q, today: today)],
              key: const ValueKey<String>('quoteJourneyStages')),
        if (q.message.trim().isNotEmpty)
          _section('رسالتك', Icons.chat_outlined, <Widget>[
            Container(
              padding: EdgeInsetsDirectional.only(start: 10.w),
              decoration: BoxDecoration(
                border: BorderDirectional(start: BorderSide(color: AppTheme.accent.withValues(alpha: 0.35), width: 2.5)),
              ),
              child: Text(q.message, style: TextStyle(fontSize: 12.5.r, height: 1.6, color: AppTheme.textSecondary)),
            ),
          ], key: const ValueKey<String>('quoteJourneyMessage')),
      ],
    );
  }

  /// How the offer stands ([myQuoteStatus]), at the path's head.
  Widget _status(ServiceApplication q) {
    final ({IconData icon, String label, Color colour}) st = myQuoteStatus(q);
    return Container(
      key: const ValueKey<String>('quoteJourneyStatus'),
      padding: EdgeInsets.symmetric(horizontal: 9.w, vertical: 4.h),
      decoration: BoxDecoration(color: st.colour.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
        Icon(st.icon, size: 13.r, color: st.colour),
        SizedBox(width: 4.w),
        Text(st.label, style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w800, color: st.colour)),
      ]),
    );
  }

  Widget _section(String title, IconData icon, List<Widget> children, {Key? key, Widget? trailing}) => Container(
        key: key,
        margin: EdgeInsets.only(top: 12.h),
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
          Row(children: <Widget>[
            Icon(icon, size: 18.r, color: AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Text(title,
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
            ),
            if (trailing != null) Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: trailing)),
          ]),
          SizedBox(height: 10.h),
          ...children,
        ]),
      );

  /// One step: its dot on the start side, the line down to the next step drawn as the content's start border (not
  /// an intrinsic-height row, which a step's buttons and the visit card cannot be measured inside).
  Widget _step(QuoteStep s, {required bool last, required int index}) {
    final double dot = 30.r;
    return Stack(
      key: ValueKey<String>('quoteStep$index'),
      children: <Widget>[
        Container(
          margin: EdgeInsetsDirectional.only(start: dot / 2 - 1),
          padding: EdgeInsetsDirectional.only(start: dot / 2 + 10.w, top: 4.h, bottom: last ? 0 : 14.h),
          decoration: last
              ? null
              : const BoxDecoration(border: BorderDirectional(start: BorderSide(color: Colors.black12, width: 2))),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(s.title,
                  style: TextStyle(
                      fontSize: 13.5.r, fontWeight: FontWeight.w800, color: s.now ? s.colour : AppTheme.textPrimary)),
              if (s.sub.isNotEmpty)
                Text(s.sub, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
              if (s.now && s.child != null && s.colour == _amber)
                Padding(
                  padding: EdgeInsets.only(top: 4.h),
                  child: Text('بانتظار ردك',
                      key: const ValueKey<String>('quoteStepWaitsOnYou'),
                      style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w800, color: _amber)),
                ),
              if (s.child != null) ...<Widget>[SizedBox(height: 8.h), s.child!],
            ],
          ),
        ),
        PositionedDirectional(
          start: 0,
          top: 0,
          child: Container(
            width: dot,
            height: dot,
            decoration: BoxDecoration(color: s.now ? s.colour : Color.alphaBlend(s.colour.withValues(alpha: 0.12), Colors.white), shape: BoxShape.circle),
            child: Icon(s.icon, size: 16.r, color: s.now ? Colors.white : s.colour),
          ),
        ),
      ],
    );
  }

  Widget _kv(String k, String v, {bool bold = false, IconData? icon, String? key}) => Padding(
        key: key == null ? null : ValueKey<String>(key),
        padding: EdgeInsets.symmetric(vertical: 4.h),
        child: Row(children: <Widget>[
          if (icon != null) ...<Widget>[Icon(icon, size: 15.r, color: AppTheme.textFaint), SizedBox(width: 6.w)],
          Expanded(child: Text(k, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary))),
          SizedBox(width: 8.w),
          Flexible(
            child: Text(v,
                textAlign: TextAlign.end,
                style: TextStyle(
                    fontSize: (bold ? 14 : 12.5).r,
                    fontWeight: bold ? FontWeight.w800 : FontWeight.w700,
                    color: bold ? AppTheme.accent : AppTheme.textPrimary)),
          ),
        ]),
      );

  /// A row whose text may run long (the warranty, up to 120 characters): its name, and the text under it across the row.
  Widget _block(String k, String v, {IconData? icon, String? key}) => Padding(
        key: key == null ? null : ValueKey<String>(key),
        padding: EdgeInsets.symmetric(vertical: 4.h),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
          if (icon != null) ...<Widget>[Icon(icon, size: 15.r, color: AppTheme.textFaint), SizedBox(width: 6.w)],
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
              Text(k, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
              SizedBox(height: 2.h),
              Text(v,
                  style: TextStyle(
                      fontSize: 12.5.r, height: 1.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            ]),
          ),
        ]),
      );

  /// The colours of the price lines' bar after the first (the app's accent), in order, again from the first of them past
  /// the sixth line.
  static const List<Color> _lineColours = <Color>[
    Color(0xFF6D8B74), Color(0xFFB08D57), Color(0xFF9AA5A0), Color(0xFF5E7FA3), Color(0xFFB07A8C),
  ];

  /// The price lines as they were sent (the contractor's own, or an older offer's four), as one bar, then each line with
  /// its share; their sum where it is not the price they were sent for («سعر إجمالي» may differ: the sheet asks, 0501 takes it).
  Widget _breakdown(ServiceApplication q) {
    final List<QuotePriceLine> shown = q.shownPriceLines;
    final List<({String label, num amount, Color colour})> lines = <({String label, num amount, Color colour})>[
      for (int i = 0; i < shown.length; i++)
        (label: shown[i].label, amount: shown[i].amount, colour: i == 0 ? AppTheme.accent : _lineColours[(i - 1) % _lineColours.length]),
    ];
    final num total = q.breakdownTotal;
    return Column(
      key: const ValueKey<String>('quoteBreakdown'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: EdgeInsets.only(bottom: 8.h),
          child: Text('تفصيل السعر',
              key: const ValueKey<String>('quoteBreakdownTitle'),
              style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
        ),
        ClipRRect(
          borderRadius: BorderRadius.circular(6.r),
          child: SizedBox(
            height: 10.h,
            child: Row(children: <Widget>[
              for (final ({String label, num amount, Color colour}) l in lines)
                Expanded(flex: (l.amount * 1000 / total).round().clamp(1, 1000), child: Container(color: l.colour)),
            ]),
          ),
        ),
        SizedBox(height: 8.h),
        for (final ({String label, num amount, Color colour}) l in lines)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 3.h),
            child: Row(children: <Widget>[
              Container(
                width: 10.r,
                height: 10.r,
                decoration: BoxDecoration(color: l.colour, borderRadius: BorderRadius.circular(3.r)),
              ),
              SizedBox(width: 8.w),
              Expanded(child: Text(l.label, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary))),
              Text('${(l.amount * 100 / total).round()}%', style: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint)),
              SizedBox(width: 10.w),
              Text(formatRiyals(l.amount),
                  style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            ]),
          ),
        if (!q.breakdownMatchesPrice)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Text('مجموع البنود ${formatRiyals(total)} لا يساوي السعر',
                style: TextStyle(fontSize: 11.5.r, color: _amber)),
          ),
      ],
    );
  }

  /// The milestones as a numbered line: the title, the amount as it stands, when it ends («حتى 15 ديسمبر», or an older
  /// offer's days) and the share of the price.
  Widget _stages(ServiceApplication q, {required String today}) {
    final List<ProposedStage> st = q.proposedStages;
    final num base = q.hasPrice ? q.price : q.stagedTotal;
    final double dot = 24.r;
    return Column(children: <Widget>[
      for (int i = 0; i < st.length; i++)
        Stack(children: <Widget>[
          Container(
            margin: EdgeInsetsDirectional.only(start: dot / 2 - 1),
            padding: EdgeInsetsDirectional.only(start: dot / 2 + 10.w, top: 2.h, bottom: i < st.length - 1 ? 12.h : 0),
            decoration: i < st.length - 1
                ? BoxDecoration(
                    border: BorderDirectional(start: BorderSide(color: AppTheme.accent.withValues(alpha: 0.25), width: 2)))
                : null,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              Row(children: <Widget>[
                Expanded(
                  child: Text(st[i].title,
                      style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
                ),
                Text(formatRiyals(st[i].amount),
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w800, color: AppTheme.accent)),
              ]),
              Text(
                <String>[
                  stageEndLabel(st[i], today: today),
                  if (base > 0) '${(st[i].amount * 100 / base).round()}% من السعر',
                ].where((String s) => s.isNotEmpty).join(' · '),
                key: ValueKey<String>('quoteStageTerms$i'),
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary),
              ),
              if (st[i].note.trim().isNotEmpty)
                Text(st[i].note, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textFaint)),
            ]),
          ),
          PositionedDirectional(
            start: 0,
            top: 0,
            child: Container(
              width: dot,
              height: dot,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: AppTheme.accent, shape: BoxShape.circle),
              child: Text('${i + 1}', style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w800, color: Colors.white)),
            ),
          ),
        ]),
    ]);
  }
}
