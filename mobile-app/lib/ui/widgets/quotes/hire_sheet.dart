// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HIRE SHEET (offrw B2c, push 4b; DECISIONS-v3 §H, PLAN-v2 §14.3 item 9, cases CU44, CU45, CU47, RR15, LY18): «قبول العرض» over an offer
// on which something WAITS ON THE CUSTOMER opens this sheet instead of going straight to the hire's confirm. It lists every such item — the
// contractor's price counter, the contractor's schedule proposal — each with its answer buttons («قبول» / «رفض»: the sheet offers answers, never
// counters; those stay on the card), and the hire goes on only when none waits. The customer's OWN waiting price or schedule does not block (they
// cannot answer their own, and nothing is taken back): the sheet names it and the hire is at the current price and schedule. After the customer
// refused the contractor's price the hire button says «توظيف بـ X (السعر الذي رفضته)», and the confirm that follows names X (LD-1, CU47).
//
// The sheet reads the offer again when it opens and after each answer (RR15): the page's own read, so the page behind it is as fresh as the sheet.
// The server refuses `answer_first` since 0515 (B3), so the hire that reaches it is sent back here: the page reads the offer and opens this sheet
// over it (`ApplicationsSection._approve`), and the sheet is still right on its own, as it was before the server enforced anything.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/schedule_round_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/my_style.dart';
import '../project_plan/plan_widgets.dart' show formatRiyals;
import 'price_talk_sheets.dart' show kOfferSheetAmber, offerSheetFrame, showOfferSheet;
import 'quote_terms.dart';
import 'schedule_sheets.dart' show ScheduleCompare;
import 'schedule_talk.dart';

const String kHireSheetTitle = 'قبول العرض';
const String kHireSheetWaitsLine = 'يوجد ما ينتظر ردك من المقاول، أجب عنه ثم اقبل العرض';
const String kHireSheetClearLine = 'لا شيء ينتظر ردك، يمكنك قبول العرض';
const String kHireSheetPrice = 'اقترح المقاول سعرًا جديدًا';
const String kHireSheetSchedule = 'اقترح المقاول موعدًا جديدًا';
const String kHireButton = 'قبول العرض';

/// Whether anything the customer CAN still answer waits on them (H1): the contractor's price counter (not a legacy twentieth-round one, which
/// can never be answered: H5) or the contractor's schedule proposal (not one that reads closed).
bool hireWaitsOnCustomer(ServiceApplication a) =>
    a.isPending && ((a.canAnswer && a.awaitingRoundFrom == RoundBy.customer) || a.scheduleWaitsOnCustomer);

/// Said when the offer moved between what the hire's questions named and the read made right after the confirm (review A, F1): nothing was hired.
/// It ends with a full stop (offrw B6b; the 4b review's NIT 1): in the dialog the next sentence follows it, and without the stop the two ran together.
const String kHireOfferMovedLine = 'تغيّر العرض قبل القبول فلم يتم قبوله. راجع التغيير ثم اقبل مرة أخرى.';

/// «الموعد الحالي: من 3 ديسمبر إلى 29 ديسمبر.»: the offer's dates as they stand now, in the words the hire's other dialogs use for them
/// («الموعد الحالي» of [hireOverOwnScheduleNote], «من … إلى …» of [quotePeriodLabel]). A draft for the owner.
String hireDatesNowLine(ServiceApplication now, {required String today}) =>
    'الموعد الحالي: ${quotePeriodLabel(now.startsOn, now.endsOn, today: today)}.';

/// What the dialog says when the hire comes round again over an offer that moved after the confirm: [kHireOfferMovedLine], and where the offer's DATES
/// are not the ones the confirm named, [hireDatesNowLine] after it, so «راجع التغيير» points at something the dialog shows (the 4b review's NIT 1: a
/// price that moved is named by the confirm's own «بمبلغ X», and a date that moved was named nowhere). Said whether or not the price moved too.
String hireMovedLine(ServiceApplication named, ServiceApplication now, {required String today}) {
  final bool datesMoved = now.hasPeriod && (now.startsOn != named.startsOn || now.endsOn != named.endsOn);
  return datesMoved ? '$kHireOfferMovedLine ${hireDatesNowLine(now, today: today)}' : kHireOfferMovedLine;
}

/// Said when the read made right after the confirm failed, or did not bring the offer (the 4b review's R1, 0515): nothing was hired, because the
/// hire at a price and a schedule nobody could check is the one thing this read is for. A plain UI string, a draft for the owner.
const String kHireUncheckedLine = 'تعذر التحقق من العرض، حاول مرة أخرى';

/// Whether the offer [now] read (once, right after the customer's confirm and before the hire) is no longer the one [named] the confirm named:
/// something waits on the customer again (the contractor filed a price or a schedule meanwhile), or the price, the rounds, the schedule's rows or
/// the dates changed. The hire is then NOT sent: this read is the app's guard against a hire at a price nobody confirmed (the server refuses
/// `answer_first` since 0515, but a price that merely changed is not that). A hire is one read more, not a listener. What the customer is told is the
/// generic sentence, with one read of the page, and nothing is reopened (the owner, 26 Nov 2026); it used to bring the sheet or the confirm back over the
/// fresh offer with [kHireOfferMovedLine].
bool hireOfferMoved(ServiceApplication named, ServiceApplication now) =>
    hireWaitsOnCustomer(now) ||
    now.price != named.price ||
    now.rounds.length != named.rounds.length ||
    now.scheduleRead != named.scheduleRead ||
    now.startsOn != named.startsOn ||
    now.endsOn != named.endsOn;

/// The customer's own price waits on the contractor and the hire is at the contractor's price (the dialog's and the sheet's one sentence).
String hireOverOwnPriceNote(num mine, num theirs) =>
    'سعرك المقترح ${formatRiyals(mine)} لم يُرد عليه بعد، سيتم القبول بسعر المقاول ${formatRiyals(theirs)}.';

/// The customer's own schedule proposal waits on the contractor and the hire is at the offer's current schedule.
String hireOverOwnScheduleNote(ScheduleRound own, ServiceApplication offer, {required String today}) =>
    'موعدك المقترح (${quotePeriodLabel(own.startsOn, own.endsOn, today: today)}) لم يُرد عليه بعد، '
    'سيتم القبول بالموعد الحالي (${quotePeriodLabel(offer.startsOn, offer.endsOn, today: today)}).';

/// The hire button's words: «قبول العرض», or, after the customer refused the contractor's price that still stands, the figure and the fact.
String hireButtonLabel(ServiceApplication a) =>
    a.customerRefusedStandingPrice ? 'توظيف بـ ${formatRiyals(a.price)} (السعر الذي رفضته)' : kHireButton;

/// What the sheet hands back: the offer as it was read last (the hire is at ITS price and schedule).
typedef HireSheetResult = ServiceApplication;

/// Opens the hire sheet over [application]. [read] is the page's own read of the offer (called when the sheet opens); [current] finds the offer
/// in what the page last read WITHOUT reading (called after an answer, whose own door already read the page). [priceAnswers] and
/// [scheduleAnswers] draw the answer buttons of an item, each wired to the page's own sheets and calling `done` once its answer is over (the
/// sheet then takes the offer the page read). Null: the customer closed the sheet, nobody is hired. [notice] says why a sheet opens again over
/// an offer that moved after the confirm (F1).
Future<HireSheetResult?> showHireSheet(
  BuildContext context, {
  required ServiceApplication application,
  required Future<ServiceApplication?> Function() read,
  required ServiceApplication? Function() current,
  required Widget Function(ServiceApplication offer, VoidCallback done) priceAnswers,
  required Widget? Function(ServiceApplication offer, VoidCallback done) scheduleAnswers,
  String? notice,
  bool readOnOpen = true,
}) =>
    showOfferSheet<HireSheetResult>(
      context,
      (BuildContext _) => HireSheet(
          application: application,
          read: read,
          current: current,
          priceAnswers: priceAnswers,
          scheduleAnswers: scheduleAnswers,
          notice: notice,
          readOnOpen: readOnOpen),
    );

class HireSheet extends StatefulWidget {
  const HireSheet({
    super.key,
    required this.application,
    required this.read,
    required this.current,
    required this.priceAnswers,
    required this.scheduleAnswers,
    this.notice,
    this.readOnOpen = true,
  });

  /// One line at the top of the sheet saying why it was opened again (the server's `answer_first` sentence, or [kHireOfferMovedLine]); null when the
  /// customer opened it. It stays only while something waits on her: once she has answered everything it is no longer true (B-L-1 of the B3 review).
  final String? notice;

  /// Whether the sheet reads the offer when it opens (RR15). False when its opener read the offer a moment ago and handed over that very copy: the
  /// second read would be the same list, asked again at once (B-L-5 of the B3 review).
  final bool readOnOpen;

  final ServiceApplication application;
  final Future<ServiceApplication?> Function() read;
  final ServiceApplication? Function() current;
  final Widget Function(ServiceApplication offer, VoidCallback done) priceAnswers;
  final Widget? Function(ServiceApplication offer, VoidCallback done) scheduleAnswers;

  @override
  State<HireSheet> createState() => _HireSheetState();
}

class _HireSheetState extends State<HireSheet> {
  late ServiceApplication _offer = widget.application;
  late final String _today = riyadhToday();

  @override
  void initState() {
    super.initState();
    // RR15: the offer is read again when the sheet opens, quietly: what it draws is what the server holds now. Not when it opens over a copy read
    // a moment ago by its opener (the hire's own checked read): that would be the same list asked twice in a row.
    if (widget.readOnOpen) WidgetsBinding.instance.addPostFrameCallback((_) => _reread());
  }

  Future<void> _reread() async {
    final ServiceApplication? fresh = await widget.read();
    if (!mounted || fresh == null) return;
    setState(() => _offer = fresh);
  }

  /// After an answer, the page's own door has read the page: the sheet takes the offer from it.
  void _afterAnswer() {
    final ServiceApplication? fresh = widget.current();
    if (mounted && fresh != null) setState(() => _offer = fresh);
  }

  @override
  Widget build(BuildContext context) {
    final ServiceApplication a = _offer;
    final bool priceWaits = a.isPending && a.canAnswer && a.awaitingRoundFrom == RoundBy.customer;
    final bool scheduleWaits = a.isPending && a.scheduleWaitsOnCustomer;
    final bool waits = priceWaits || scheduleWaits;
    final QuoteRound? ownRound = a.latestRound;
    final bool ownPrice = a.isPending && a.canAnswer && a.awaitingRoundFrom == RoundBy.contractor && ownRound != null && ownRound.hasPrice;
    final bool ownSchedule = a.scheduleOwnWaitsOnContractor;
    final ScheduleRound? proposal = a.latestSchedule;
    // The days a proposal whose start has passed would move every date by, were it accepted today (H4): 0 while the start stands.
    final int shift = scheduleWaits && proposal != null ? scheduleShiftDays(a, proposal, today: _today) : 0;
    final Widget? scheduleButtons = scheduleWaits ? widget.scheduleAnswers(a, _afterAnswer) : null;
    return offerSheetFrame(
      context,
      title: kHireSheetTitle,
      line: waits ? kHireSheetWaitsLine : kHireSheetClearLine,
      children: <Widget>[
        if (widget.notice != null && waits) _warning(const ValueKey<String>('hireMovedNotice'), widget.notice!),
        if (priceWaits)
          _item(
            const ValueKey<String>('hireItemPrice'),
            title: '$kHireSheetPrice: ${formatRiyals(a.standingPrice)}',
            note: a.latestRound?.note ?? '',
            body: widget.priceAnswers(a, _afterAnswer),
          ),
        if (scheduleWaits && proposal != null)
          _item(
            const ValueKey<String>('hireItemSchedule'),
            title: '$kHireSheetSchedule: ${quotePeriodLabel(proposal.startsOn, proposal.endsOn, today: _today)}',
            note: proposal.note,
            compare: ScheduleCompare(offer: a, proposal: proposal, today: _today, stages: false, shift: shift),
            // «المقترح» in the compare is what the acceptance will LEAVE, as it is in the answer sheet «قبول الموعد» opens (H4): the compare is given the shift,
            // so the proposed start has passed it shows the shifted dates, and this hint says why, in the same words. The item's own title still says the
            // proposal as he filed it. One meaning for the word in both (the 4b review's NIT 2; offrw B6b; the shift in the compare the lead's pick after it).
            hint: shift > 0
                ? Text(scheduleShiftHint(shift),
                    key: const ValueKey<String>('hireItemShiftHint'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber, height: 1.5))
                : null,
            body: scheduleButtons,
          ),
        if (ownPrice)
          _warning(const ValueKey<String>('hireOwnPrice'), hireOverOwnPriceNote(ownRound.price, a.price)),
        if (ownSchedule && proposal != null)
          _warning(const ValueKey<String>('hireOwnSchedule'), hireOverOwnScheduleNote(proposal, a, today: _today)),
      ],
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('hireSheetButton'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: waits ? null : () => Navigator.of(context).pop<HireSheetResult>(a),
          child: Text(hireButtonLabel(a), textAlign: TextAlign.center, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }

  Widget _item(Key key, {required String title, String note = '', Widget? compare, Widget? hint, Widget? body}) => Container(
        key: key,
        margin: EdgeInsets.only(bottom: 10.h),
        padding: EdgeInsets.all(10.r),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12.r), border: Border.all(color: kOfferSheetAmber.withValues(alpha: 0.5))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
          Text(title, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w800, color: Colors.black87)),
          if (note.isNotEmpty) Padding(padding: EdgeInsets.only(top: 4.h), child: Text('«$note»', style: TextStyle(fontSize: 11.5.r, height: 1.5, color: Colors.black54))),
          if (compare != null) Padding(padding: EdgeInsets.only(top: 6.h), child: compare),
          if (hint != null) Padding(padding: EdgeInsets.only(top: 6.h), child: hint),
          if (body != null) Padding(padding: EdgeInsets.only(top: 8.h), child: body),
        ]),
      );

  Widget _warning(Key key, String line) => Padding(
        padding: EdgeInsets.only(bottom: 8.h),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
          Padding(padding: EdgeInsets.only(top: 2.h), child: Icon(Icons.info_outline, size: 15.r, color: kOfferSheetAmber)),
          SizedBox(width: 6.w),
          Expanded(child: Text(line, key: key, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: kOfferSheetAmber))),
        ]),
      );
}
