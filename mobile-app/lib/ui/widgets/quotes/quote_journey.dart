// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/schedule_round_model.dart' show ScheduleRound, StageDate;
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../applications_section.dart' show myQuoteStatus;
import 'minute_clock.dart';
import 'offer_actions_lock.dart' show visitArrangeLock;
import 'offer_path.dart';
import 'price_talk_sheets.dart' show kResplitButton, kResplitLine, priceLabelOf;
import 'quote_terms.dart';
import 'schedule_talk.dart'
    show kScheduleOwnProposedLabel, kScheduleOwnProposedWait, offerPeriodLabel, scheduleOwnProposal, scheduleStageProposedLine;
import 'step_comment.dart' show StepFolds;
import 'talk_header.dart';

const Color _amber = Color(0xFFB26A00);

/// «28 نوفمبر».
String quoteDateWord(DateTime d) {
  const List<String> months = <String>[
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  ];
  return '${d.day} ${months[d.month - 1]}';
}

/// Whether a price talk brought the offer to a price it was not sent at: an acceptance, or the contractor's own new price, moved it
/// (0489's `application_round`; the customer's price does not move it until it is accepted). An offer whose price as sent is lost
/// ([ServiceApplication.offeredTerms] null) was moved by such a round.
bool offerPriceMoved(ServiceApplication q) {
  if (!q.hasPrice) return false;
  final bool byRound = q.rounds.any((QuoteRound r) => r.kind == RoundKind.accepted || (r.kind == RoundKind.counter && r.by == RoundBy.contractor));
  if (!byRound) return false;
  final num? sent = q.offeredTerms?.price;
  return sent == null || sent != q.price;
}

/// What «تفاصيل عرضك» calls the offer's price: «السعر المتفق عليه» once a price is agreed, «سعرك الجديد» where the contractor's own new
/// price moved it and nothing is agreed yet, else «السعر».
String offerPriceLabel(ServiceApplication q) {
  if (q.hasPrice && q.isAgreed) return 'السعر المتفق عليه';
  if (offerPriceMoved(q)) return 'سعرك الجديد';
  return 'السعر';
}

/// The banner of «تفاصيل عرضك» once the offer was brought to a new price (the owner, 7 Dec 2026: «if the user accepts a new price and
/// updated the milestones of the parts this one should follow the new price details and should have an updated banners»): it names
/// what follows the new price, the parts, the milestones, both or the offer itself, and the price. Null where nothing moved, and where
/// a list does not add up to the new price yet (it is not updated: the re-split card above says so, and the parts' own line).
String? offerUpdatedLine(ServiceApplication q) {
  if (!offerPriceMoved(q)) return null;
  final bool parts = q.hasBreakdown, stages = q.stagesPriced;
  if (parts && !amountsWithinOneRiyal(q.breakdownTotal, q.price)) return null;
  if (stages && q.stagedTotal != q.price) return null;
  final String what = parts && stages ? 'البنود والمراحل' : (parts ? 'البنود' : (stages ? 'المراحل' : 'العرض'));
  final String onto = q.isAgreed ? 'السعر المتفق عليه' : 'سعرك الجديد';
  return 'تم تحديث $what على $onto ${priceLabelOf(q.price)}';
}

/// «عرضي على هذا المشروع», design C (the owner, 16 Nov 2026: «C», of seven rendered): the offer's path first («مسار
/// عرضك»: what happened, and what waits now, with its buttons in its step; [offerPathItems], the same list the customer's card
/// draws; the doors that propose a site visit, new dates and a new price at its top, [visitPropose], [scheduleNew] and [newPrice]), then «تفاصيل عرضك» (the offer as it stands now: its price
/// and how it is priced, a line saying the offer was brought to a new price ([offerUpdatedLine]), when the work runs (with his own new dates under
/// it while they wait on the customer, [scheduleOwnProposal]), the warranty,
/// the price lines, and «تحديث التفاصيل»; the price as SENT is the path's first step, so the card «العرض كما أرسلته» that said it again
/// went, the owner, 7 Dec 2026: «there is a card below the stepper which is the offer as you sent remove it», then «offer details is
/// important and the user should see it the total price … this one should follow the new price details and should have an updated
/// banners»), the milestones with their
/// amounts as they stand now, and the contractor's message (plan §6.8). The path opens with the [TalkHeader] once the price was talked
/// over («السعر الحالي»: the customer's card has the same), its steps carry their dates and messages as Design A draws them, and the
/// dates read the clock again each minute ([MinuteClock]).
class QuoteJourney extends StatelessWidget {
  const QuoteJourney({
    super.key,
    required this.application,
    required this.project,
    required this.myPhone,
    this.answers,
    this.newPrice,
    this.scheduleAnswers,
    this.scheduleNew,
    this.visit,
    this.visitPropose,
    this.outcome,
    this.onSetPrice,
    this.onUpdateDetails,
    this.onResplit,
    this.lockLine,
    this.holdLine,
    this.detailsLine,
    this.viewerImageUrl = '',
    this.now,
  });

  final ServiceApplication application;
  final AskedService project;

  /// The reader's phone: whose proposal a visit is, where the server did not say ([ServiceApplication.visitIsMine]).
  final String myPhone;

  /// The answers to the customer's price (accept, decline, another price): drawn in the step that waits on them.
  final Widget? answers;

  /// «سعر جديد»: the contractor's own door to a new price (S1, S2, S6; §6.4), at the top of «مسار عرضك» beside [scheduleNew] (the owner,
  /// 8 Dec 2026, first-hand: «new price too should be beside new date the button», «in the contractor app»); it was in the decision step.
  final Widget? newPrice;

  /// The answers to the customer's schedule proposal («قبول» / «رفض» / «موعد جديد»): drawn in that proposal's step.
  final Widget? scheduleAnswers;

  /// «موعد جديد» where no customer proposal waits on the contractor: at the top of «مسار عرضك», beside [visitPropose] (the owner, 8 Dec
  /// 2026); it was in the decision step, beside «سعر جديد».
  final Widget? scheduleNew;

  /// The site visit's own card ([SiteVisitCard]): drawn in the visit's step. Null: no visit step.
  final Widget? visit;

  /// The door that proposes a site visit ([SiteVisitProposeButton]), drawn at the top of «مسار عرضك» and not in the visit's step (the
  /// owner, 7 Dec 2026: «suggest a day for appointment or check should a button not in the stepper progress of the contractor should be a
  /// button on the top of the stepper card»). Null: no door now. Where it is given and no visit was ever proposed, the path draws no visit
  /// step at all: that step was only the invitation, and the door is above.
  final Widget? visitPropose;

  /// What an accepted offer still owes, drawn in its last step. Nothing passes it since the owner removed the commission on
  /// 9 Dec 2026 «till we have a plan for the payment» (legal issue 13); the slot stays for that plan.
  final Widget? outcome;

  /// «حدد السعر»: opens the sheet that sets what the offer was sent without. Null: no button (a locked offer, or the sheet is
  /// not wired). Drawn in the pseudo-step while a price or a period is owed, and, for an offer with a length and no dates, as
  /// «حدد مواعيد التنفيذ» under that length.
  final VoidCallback? onSetPrice;

  /// «تحديث التفاصيل»: opens the sheet for the message, the warranty and the names. Null: no button (and, over a locked offer,
  /// [lockLine] says why in its place).
  final VoidCallback? onUpdateDetails;

  /// The one re-split of an AGREED offer whose milestones (or parts) do not add up to the agreed price: opens its sheet. Null: the
  /// offer needs none, has had it, or is locked, and nothing is drawn.
  final VoidCallback? onResplit;

  /// Why the contractor's doors on the offer are shut (`offerActionsLock`: a project closed, taken down, a block), said in the
  /// place a button would be: the pseudo-step's, and under the length of an offer that has no dates. Null: nothing is shut.
  final String? lockLine;

  /// Why «حدد السعر» waits though nothing is locked: a counter holds the price owed (`setPriceHoldLine`). Said in the pseudo-step's place;
  /// the details stay open (0513: an open round does not block them).
  final String? holdLine;

  /// Why «تحديث التفاصيل» is not drawn though nothing is locked: the offer took all the updates it takes (`kDetailsFullLine`). Said in
  /// the button's place.
  final String? detailsLine;

  /// The contractor's OWN photograph: the picture of the bubbles they wrote. The customer's bubble carries her first name and the
  /// photograph [project] carries for her (the one the project page draws for every reader: the owner's decision of 25 Nov 2026), the
  /// stock picture where there is none; nothing else of her is passed to the path.
  final String viewerImageUrl;

  /// The clock the validity is read on; tests pass one. Each minute shown moves it on a minute ([MinuteClock]).
  final DateTime? now;

  @override
  Widget build(BuildContext context) => MinuteClock(now: now, builder: _drawn);

  Widget _drawn(BuildContext context, DateTime clock) {
    final ServiceApplication q = application;
    final List<OfferPathItem> steps = offerPathItems(
      q,
      viewerIsCustomer: false,
      now: clock,
      myPhone: myPhone,
      customerName: project.posterFirstName,
      // The picture the project page draws for the poster, to every reader (S-C3a's `posterImageUrl`): the owner's decision of 25 Nov 2026.
      customerImageUrl: project.customerImageUrl,
      viewerImageUrl: viewerImageUrl,
      others: project.applicationsCount,
      projectClosed: !project.isOpen,
      // A block the contractor put on the customer (the project's reading carries it) ended the pair's visits: the step says so (B7 review B, MEDIUM-5), and with the
      // card's own rule [visitArrangeLock] it says no «بانتظار تأكيدك» and invites no visit where the server takes none (MEDIUM-3).
      pairBlocked: project.customerBlockedByCaller,
      visitShut: visitArrangeLock(q, project) != null,
      answers: answers,
      visit: visitPropose != null && q.visitStatus == SiteVisitStatus.none && q.visitDateTime == null ? null : visit,
      outcome: outcome,
      // «سعر جديد» is at the top of the path too, beside «موعد جديد» (8 Dec 2026): no step draws it.
      // The lone «موعد جديد» is at the top of the path, beside «اقترح موعد معاينة» (8 Dec 2026); a waiting proposal's answers stay in its step.
      scheduleAnswers: scheduleAnswers,
      onSetPrice: onSetPrice,
      lockLine: lockLine,
      holdLine: holdLine,
    );
    // The day the page's words are said against: the clock handed in, else the app's own (`quoteNow`, which a test may pin).
    final String today = riyadhToday(now == null ? null : clock);
    final String? updated = offerUpdatedLine(q);
    // What the reader unfolded stays with its step across the minute redraw and the page's re-read ([StepFolds]).
    return StepFolds(child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _section('مسار عرضك', Icons.route_outlined, <Widget>[
          // The contractor's doors that propose, side by side at the top (the owner, 8 Dec 2026, first-hand: «the button of newe dates has to
          // be on top beside the other suggent a check date in the contractor offer card», then «new price too should be beside new date the
          // button», «in the contractor app»): the site visit's, the work's dates, the price. Each as wide as its words, a door under the
          // others where the line has no room; a little less padding at their sides than a button's own, so the three share one line on a
          // phone at its usual text size.
          if (visitPropose != null || scheduleNew != null || newPrice != null) ...<Widget>[
            OutlinedButtonTheme(
              data: OutlinedButtonThemeData(
                style: OutlinedButton.styleFrom(padding: EdgeInsets.symmetric(horizontal: 10.w))
                    .merge(Theme.of(context).outlinedButtonTheme.style),
              ),
              child: Wrap(
                key: const ValueKey<String>('quoteJourneyTopDoors'),
                spacing: 6.w,
                runSpacing: 8.h,
                children: <Widget>[
                  if (visitPropose != null) IntrinsicWidth(child: visitPropose!),
                  if (scheduleNew != null) IntrinsicWidth(child: scheduleNew!),
                  if (newPrice != null) IntrinsicWidth(child: newPrice!),
                ],
              ),
            ),
            SizedBox(height: 10.h),
          ],
          if (TalkHeader.isShownFor(q)) ...<Widget>[
            // The step that waits holds «بانتظار ردك» beside the answers: the header leaves that to it.
            TalkHeader(
              application: q,
              viewerIsCustomer: false,
              waitsSaidBelow: answers != null && offerAnswersWait(q, viewerIsCustomer: false),
              // His doors shut (the project closed or taken down, a block): no answer to ask for; the lock line below says why.
              answerable: lockLine == null,
            ),
            SizedBox(height: 10.h),
          ],
          ...offerPathStepWidgets(steps, contractorPage: true),
        ], key: const ValueKey<String>('quoteJourneyPath'), trailing: _status(q)),
        if (onResplit != null) _resplitCard(),
        // «تفاصيل عرضك» (plan §6.8): the offer as it stands now, its price first. A price talk, a «تحديث التفاصيل» or a «حدد السعر»
        // changes these; the price as sent is the path's first step.
        _section('تفاصيل عرضك', Icons.list_alt_outlined, <Widget>[
          if (updated != null) _updatedBanner(updated),
          _kv(offerPriceLabel(q), q.hasPrice ? priceLabelOf(q.price) : 'بعد المعاينة', bold: q.hasPrice, key: 'quoteOfferPrice'),
          // The sheet's own two words, where there are lines for the choice to be about.
          if (q.hasPrice && q.hasBreakdown)
            _kv('طريقة التسعير', q.priceMode == QuotePriceMode.parts ? 'سعر بالبنود' : 'سعر إجمالي', icon: Icons.tune, key: 'quoteOfferMode'),
          if (q.hasPeriod) ...<Widget>[
            // The offer's own dates: «مدة التنفيذ المتفق عليها» once the schedule talk agreed. His own «موعد جديد» that waits on the customer is
            // under them, as his own new price is «سعرك الجديد» above (the owner, 8 Dec 2026: «if the contracto changes the dates the details card
            // shoud change too»); the offer keeps its own until she accepts.
            _kv(offerPeriodLabel(q), quotePeriodWithDays(q, today: today), icon: Icons.date_range_outlined, key: 'quoteSentPeriod'),
            if (scheduleOwnProposal(q) case final ScheduleRound p) _proposedPeriod(p, today: today),
          ]
          else if (offerHasLengthOnly(q)) ...<Widget>[
            // An offer filed before the period (0501): its length, and, for its contractor, the way to give it dates (CO38).
            _lengthRow(q),
            if (onSetPrice == null && q.isPending && lockLine != null) _lengthLock(lockLine!),
          ]
          else
            _kv('مدة التنفيذ', 'بعد المعاينة', icon: Icons.date_range_outlined, key: 'quoteSentPeriod'),
          if (q.warranty.isNotEmpty)
            _block('الضمان', q.warranty, icon: Icons.verified_user_outlined, key: 'quoteSentWarranty'),
          if (q.hasBreakdown) ...<Widget>[
            Divider(height: 20.h),
            _breakdown(q),
          ],
          // The details' lock line, in its button's place: once. An offer with a length and no dates already draws the lock under that
          // length, and says the same thing.
          if (onUpdateDetails == null && q.isPending && lockLine != null && !(offerHasLengthOnly(q) && onSetPrice == null))
            Padding(
              padding: EdgeInsets.only(top: 8.h),
              child: OfferLockLine(lockLine!, key: const ValueKey<String>('quoteDetailsLock')),
            ),
          if (onUpdateDetails == null && q.isPending && lockLine == null && detailsLine != null)
            Padding(
              padding: EdgeInsets.only(top: 8.h),
              child: OfferLockLine(detailsLine!, key: const ValueKey<String>('quoteDetailsFull')),
            ),
          if (onUpdateDetails != null) ...<Widget>[
            SizedBox(height: 8.h),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: OutlinedButton.icon(
                key: const ValueKey<String>('quoteUpdateDetails'),
                onPressed: onUpdateDetails,
                icon: Icon(Icons.edit_note_outlined, size: 17.r),
                label: Text(kUpdateDetailsButton, style: TextStyle(fontSize: 12.r)),
              ),
            ),
          ],
        ], key: const ValueKey<String>('quoteJourneyDetails')),
        // A price talk re-splits the milestones' amounts (0489, 0545), so they are drawn as they stand now, each with its end date.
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
    ));
  }

  /// The agreed offer's amounts do not add up to its price (a customer's acceptance is never refused for sums): one amber line and
  /// the button to the re-split sheet, once.
  Widget _resplitCard() => Container(
        key: const ValueKey<String>('quoteResplit'),
        margin: EdgeInsets.only(top: 12.h),
        padding: EdgeInsets.all(12.r),
        decoration: BoxDecoration(
          color: _amber.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: _amber.withValues(alpha: 0.35)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Icon(Icons.warning_amber_rounded, size: 17.r, color: _amber),
            SizedBox(width: 6.w),
            Expanded(
              child: Text(kResplitLine,
                  key: const ValueKey<String>('quoteResplitLine'),
                  style: TextStyle(fontSize: 12.5.r, height: 1.5, color: _amber, fontWeight: FontWeight.w700)),
            ),
          ]),
          SizedBox(height: 4.h),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              key: const ValueKey<String>('quoteResplitButton'),
              onPressed: onResplit,
              child: Text(kResplitButton, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
            ),
          ),
        ]),
      );

  /// «المدة: 21 يومًا», and under it «حدد مواعيد التنفيذ» for the contractor.
  Widget _lengthRow(ServiceApplication q) => Padding(
        key: const ValueKey<String>('quoteSentPeriod'),
        padding: EdgeInsets.symmetric(vertical: 4.h),
        child: Row(children: <Widget>[
          Icon(Icons.timer_outlined, size: 15.r, color: AppTheme.textFaint),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(offerLengthLine(q.durationDays),
                key: const ValueKey<String>('quoteLengthOnly'),
                style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
          ),
          if (onSetPrice != null)
            TextButton(
              key: const ValueKey<String>('quoteSetDates'),
              onPressed: onSetPrice,
              child: Text(kSetDatesButton, style: TextStyle(fontSize: 12.r)),
            ),
        ]),
      );

  /// The lock under the length of an offer with no dates, where its «حدد مواعيد التنفيذ» would be.
  Widget _lengthLock(String line) => Padding(
        padding: EdgeInsets.only(top: 4.h, bottom: 4.h),
        child: OfferLockLine(line, key: const ValueKey<String>('quoteSetDatesLock')),
      );

  /// The line that says the offer was brought to a new price, in the colours of the page, above its price.
  Widget _updatedBanner(String line) => Container(
        key: const ValueKey<String>('quoteOfferUpdated'),
        margin: EdgeInsets.only(bottom: 8.h),
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: AppTheme.accent.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: AppTheme.accent.withValues(alpha: 0.30)),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
          Icon(Icons.check_circle_outline, size: 16.r, color: AppTheme.accent),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(line, style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
          ),
        ]),
      );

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

  /// The contractor's own new dates while they wait on the customer ([scheduleOwnProposal]), under the offer's own, and whose answer they wait on.
  Widget _proposedPeriod(ScheduleRound p, {required String today}) => Column(
        key: const ValueKey<String>('quoteProposedPeriod'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _kv(kScheduleOwnProposedLabel, quoteSpanWithDays(p.startsOn, p.endsOn, today: today), icon: Icons.edit_calendar_outlined),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: Text(kScheduleOwnProposedWait,
                key: const ValueKey<String>('quoteProposedPeriodWait'),
                style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.w700, color: _amber)),
          ),
        ],
      );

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
              Text(priceLabelOf(l.amount),
                  style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            ]),
          ),
        if (!q.breakdownMatchesPrice)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Text('مجموع البنود ${priceLabelOf(total)} لا يساوي السعر',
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
    // His own «موعد جديد» waiting on the customer moves each milestone too: the new end under the one it has now, where they differ.
    final Map<String, String> proposed = <String, String>{
      for (final StageDate d in scheduleOwnProposal(q)?.stageDates ?? const <StageDate>[]) d.stageKey: d.endsOn,
    };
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
                Text(priceLabelOf(st[i].amount),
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
              if (proposed[st[i].id] case final String end when end != st[i].endsOn)
                Text(scheduleStageProposedLine(end, today: today),
                    key: ValueKey<String>('quoteStageProposed$i'),
                    style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w700, color: _amber)),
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
