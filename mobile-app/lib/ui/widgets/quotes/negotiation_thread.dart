// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicRelativeTime;
import '../project_plan/plan_widgets.dart' show formatRiyals;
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

/// Where the talk stands, to [viewerIsCustomer]: «تم الاتفاق على X ريال», «انتهت جولات التفاوض» at twenty, «بانتظار ردك»,
/// «بانتظار رد المقاول», «بانتظار رد العميل» — or null when nobody's price waits (none yet, or after a refusal).
String? talkStateLine(ServiceApplication q, {required bool viewerIsCustomer}) {
  if (q.isAgreed) {
    final QuoteRound agreed = q.latestRound!;
    return 'تم الاتفاق على ${formatRiyals(agreed.price > 0 ? agreed.price : q.price)}';
  }
  if (q.rounds.length >= kMaxQuoteRounds) return 'انتهت جولات التفاوض';
  final RoundBy? owed = q.awaitingRoundFrom;
  if (owed == null) return null;
  if ((owed == RoundBy.customer) == viewerIsCustomer) return 'بانتظار ردك';
  return owed == RoundBy.contractor ? 'بانتظار رد المقاول' : 'بانتظار رد العميل';
}

/// «منذ 3 ساعات», or '' for a moment that does not parse.
String talkAgo(String at, {DateTime? now}) {
  final DateTime? d = DateTime.tryParse(at);
  return d == null ? '' : arabicRelativeTime(d, now: now);
}

/// The price talk on an offer's card: the price that stands now («السعر الحالي»), the offer's first price struck under it
/// once it moved, where the talk stands, the viewer's answers when a price waits on them, then every move OLDEST FIRST,
/// each a full sentence with its time and the message under it in a bubble. No round counter.
///
/// This exists because the haggling was happening in the chat, where it is a scroll of sentences neither side can point at
/// afterwards; the number that ends up agreed is the number both sides have to have seen agreed.
///
/// Read-only: the actions live with the caller, which owns the write.
class NegotiationThread extends StatelessWidget {
  const NegotiationThread({
    super.key,
    required this.application,
    required this.viewerIsCustomer,
    this.answers,
    this.now,
  });

  final ServiceApplication application;

  /// Decides which side reads as «أنت». Compared on phone numbers by the
  /// caller — this is presentation, not authorisation.
  final bool viewerIsCustomer;

  /// The viewer's answers to a price that waits on them (accept, refuse, another price), drawn under where the talk stands.
  /// The caller owns the write.
  final Widget? answers;

  /// The clock the times are read on; tests pass one.
  final DateTime? now;

  static const Color _amber = Color(0xFFB26A00);
  static const Color _green = Color(0xFF2E7D32);
  static const Color _red = Color(0xFFB3261E);

  @override
  Widget build(BuildContext context) {
    final ServiceApplication q = application;
    if (!q.hasNegotiation) return const SizedBox.shrink();
    final ({num price, int days})? first = q.offeredTerms;
    final bool moved = first != null && first.price > 0 && q.hasPrice && first.price != q.price;
    final String? state = talkStateLine(q, viewerIsCustomer: viewerIsCustomer);
    final Color stateTone = q.isAgreed
        ? _green
        : state == 'بانتظار ردك'
            ? _amber
            : AppTheme.textSecondary;

    final List<({String sentence, String note, String at, IconData icon, Color tone})> moves =
        <({String sentence, String note, String at, IconData icon, Color tone})>[
      (
        sentence: talkOfferSentence(q, viewerIsCustomer: viewerIsCustomer, today: riyadhToday(now)),
        note: '',
        at: q.date,
        icon: Icons.send_outlined,
        tone: AppTheme.textSecondary,
      ),
      for (int i = 0; i < q.rounds.length; i++)
        (
          sentence: talkRoundSentence(q.rounds, i, viewerIsCustomer: viewerIsCustomer),
          note: q.rounds[i].note.trim(),
          at: q.rounds[i].at,
          icon: switch (q.rounds[i].kind) {
            RoundKind.counter => Icons.swap_horiz,
            RoundKind.accepted => Icons.check_circle_outline,
            RoundKind.declined => Icons.cancel_outlined,
          },
          tone: switch (q.rounds[i].kind) {
            RoundKind.counter => AppTheme.textSecondary,
            RoundKind.accepted => _green,
            RoundKind.declined => _red,
          },
        ),
    ];

    return Container(
      key: const ValueKey<String>('talkBox'),
      margin: EdgeInsets.only(top: 10.h),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          // A Wrap: at the largest text size on a small phone the price and the struck one break onto two lines rather
          // than run past the box.
          Wrap(
            spacing: 8.w,
            runSpacing: 2.h,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              if (q.hasPrice)
                Text(
                  'السعر الحالي: ${formatRiyals(q.price)}',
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
          if (state != null) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              state,
              key: const ValueKey<String>('talkState'),
              style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: stateTone),
            ),
          ],
          if (answers != null) ...<Widget>[SizedBox(height: 8.h), answers!],
          SizedBox(height: 6.h),
          for (int i = 0; i < moves.length; i++) _move(i, moves[i]),
        ],
      ),
    );
  }

  Widget _move(int i, ({String sentence, String note, String at, IconData icon, Color tone}) m) {
    final String ago = talkAgo(m.at, now: now);
    return Padding(
      key: ValueKey<String>('talkMove$i'),
      padding: EdgeInsets.only(top: 8.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(top: 2.h),
            child: Icon(m.icon, size: 14.r, color: m.tone),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  m.sentence,
                  key: ValueKey<String>('talkSentence$i'),
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: Colors.black87),
                ),
                if (ago.isNotEmpty)
                  Text(
                    ago,
                    key: ValueKey<String>('talkTime$i'),
                    style: TextStyle(fontSize: 10.5.r, color: AppTheme.textFaint),
                  ),
                if (m.note.isNotEmpty)
                  Container(
                    key: ValueKey<String>('talkNote$i'),
                    width: double.infinity,
                    margin: EdgeInsets.only(top: 4.h),
                    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(10.r),
                      border: BorderDirectional(start: BorderSide(color: m.tone.withValues(alpha: 0.5), width: 2.5)),
                    ),
                    child: Text(
                      '«${m.note}»',
                      style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
