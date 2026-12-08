// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/schedule_round_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import 'price_talk_sheets.dart' show priceLabelOf;
import 'offer_path.dart' show kVisitEndedTitle, offerPeriodOwed, offerPriceOwed;
import 'quote_terms.dart' show quoteDaysLabel, quotePeriodLabel, riyadhToday;
import 'schedule_talk.dart';
import 'site_visit_card.dart' show formatVisitMoment;

/// How an update on a contractor's offer card reads: [owed] is the contractor's move (amber, and the card's border with
/// it), [good] something agreed, [plain] news that asks nothing of them.
enum OfferUpdateTone { owed, good, plain }

/// One thing that happened on a contractor's offer, as «عروضي»'s card says it (the owner, 18 Nov 2026, first-hand: «if
/// the user did anything like modify offer price or the offer set a time for the contractor to come you have to display
/// this in the outer offer card of the contractor not in the details page only»).
class OfferUpdate {
  const OfferUpdate({required this.what, required this.icon, required this.title, this.detail = '', this.tag = '', required this.tone});

  /// `negotiation`, `schedule` or `visit`: which of the three the line is about, and its key's last part.
  final String what;
  final IconData icon;
  final String title;

  /// The number or the moment, or '' where the title says it all.
  final String detail;

  /// «بانتظار ردك» and the like: whose move it is, or '' when nobody owes one.
  final String tag;
  final OfferUpdateTone tone;
}

/// «حدد السعر بعد المعاينة»: the contractor still owes this offer its price or its period (it was sent after a visit was to settle
/// them), the offer is pending and its project open (offrw B2, plan §13.1 item 13, case CO43, APP-OFFERS-OWED). Tapping the card
/// opens the offer, where «حدد السعر» is; the card carries the reminder and no second door. The pseudo-step's own rule: a price
/// blank, or neither dates nor days. Where ONLY the period is owed (the offer is priced) the door he opens is «حدد مواعيد التنفيذ», and
/// so the line says «حدد مواعيد التنفيذ بعد المعاينة» ([kOfferOwedDatesLine]), as the button, the sheet and the customer's notice do
/// (review B, L-1); wherever the price is owed, alone or with the period, it is [kOfferOwedLine]. An offer with a length and no dates
/// (filed before the period) states its days, owes nothing and keeps «حدد مواعيد التنفيذ» on its page. Null where nothing is owed, the
/// offer is decided, or the project is shut.
OfferUpdate? offerOwedUpdate(ServiceApplication a, {required bool projectOpen}) {
  if (!a.isPending || !projectOpen) return null;
  if (!offerPriceOwed(a) && !offerPeriodOwed(a)) return null;
  return OfferUpdate(
    what: 'owed',
    icon: Icons.edit_calendar_outlined,
    title: offerPriceOwed(a) ? kOfferOwedLine : kOfferOwedDatesLine,
    tone: OfferUpdateTone.owed,
  );
}

/// The line's words where the price is owed (alone, or with the period).
const String kOfferOwedLine = 'حدد السعر بعد المعاينة';

/// … and where only the period is owed on a priced offer.
const String kOfferOwedDatesLine = 'حدد مواعيد التنفيذ بعد المعاينة';

/// What the card says happened on [a], the contractor's own offer: the latest move in the price talks while the offer
/// is still undecided (a decided one says so in its pill, and its price is already the agreed one), and the site visit
/// in the state it is in. Whose move it is comes first. Nothing when nothing happened.
///
/// [locked]: the card's doors are shut: the offer is pending but its project is no longer open (closed, completed, cancelled, taken down:
/// the chip is not «نشط», the rule [offerOwedUpdate] asks as `projectOpen`). Nobody can answer a price or a schedule proposal there, so the
/// price line and the schedule line drop «بانتظار ردك» and the amber and keep the rest of what they say: «بانتظار ردك» above doors that are
/// shut asks for an answer nobody can give (offrw B6b; B2c's review B, L-2, which fixed the offer's own page and left this card). An offer
/// that is not pending draws neither line at all. (A block between the two cannot be seen from here: «عروضي» reads no project.)
///
/// [visitLocked] is the visit line's OWN lock (offrw B7 review B, MEDIUM-3): the server takes a visit on a pending offer of an OPEN project and on the HIRED offer of a project
/// under way, so «عروضي» passes false for both («نشط» and «مقبول - جارٍ») and true for every other standing. Left null it follows [locked], the price talk's lock, which a
/// hired offer always trips (its standing is never «نشط»): that read a hired offer's visit as shut and took its «بانتظار ردك» away.
List<OfferUpdate> offerUpdatesFor(ServiceApplication a, {bool locked = false, bool? visitLocked}) {
  final List<OfferUpdate> out = <OfferUpdate>[
    if (_negotiation(a, locked: locked) case final OfferUpdate n) n,
    if (_schedule(a, locked: locked) case final OfferUpdate d) d,
    if (_visit(a, locked: visitLocked ?? locked) case final OfferUpdate v) v,
  ];
  out.sort((OfferUpdate x, OfferUpdate y) => (x.tone == OfferUpdateTone.owed ? 0 : 1) - (y.tone == OfferUpdateTone.owed ? 0 : 1));
  return out;
}

/// The latest round, from the contractor's side.
OfferUpdate? _negotiation(ServiceApplication a, {required bool locked}) {
  final QuoteRound? last = a.latestRound;
  if (last == null || !a.isPending) return null;
  final bool customer = last.by == RoundBy.customer;
  switch (last.kind) {
    case RoundKind.counter:
      // «مدة جديدة» only for a round that carries days, which only a round filed before the period (0501) does: a round is
      // about the price (plan §6), and the offer's period never moves in one.
      final String title = last.hasPrice
          ? (customer ? 'العميل اقترح سعرًا جديدًا' : 'اقترحت سعرًا جديدًا')
          : last.durationDays > 0
              ? (customer ? 'العميل اقترح مدة جديدة' : 'اقترحت مدة جديدة')
              : (customer ? 'ردّ العميل على عرضك' : 'أرسلت ردك للعميل');
      final List<String> parts = <String>[
        if (last.hasPrice)
          // Against what the contractor asks now: the customer's number beside the one it would replace.
          customer && a.hasPrice && a.price != last.price
              ? '${priceLabelOf(last.price)} بدل ${priceLabelOf(a.price)}'
              : priceLabelOf(last.price),
        // In the words the offer card says its own days in («مدة التنفيذ 20 يومًا»).
        if (last.durationDays > 0) 'مدة التنفيذ ${quoteDaysLabel(last.durationDays)}',
      ];
      // His answer is owed only where he can give it: not over a project whose doors are shut.
      final RoundBy? owed = a.awaitingRoundFrom;
      final bool mine = owed == RoundBy.contractor && !locked;
      return OfferUpdate(
        what: 'negotiation',
        icon: Icons.price_change_outlined,
        title: title,
        detail: parts.join(' · '),
        tag: mine ? 'بانتظار ردك' : owed == RoundBy.customer ? 'بانتظار رد العميل' : '',
        tone: mine ? OfferUpdateTone.owed : OfferUpdateTone.plain,
      );
    case RoundKind.accepted:
      final num agreed = last.hasPrice ? last.price : a.price;
      return OfferUpdate(
        what: 'negotiation',
        icon: Icons.handshake_outlined,
        title: customer ? 'وافق العميل على السعر المقترح' : 'وافقت على سعر العميل',
        detail: agreed > 0 ? priceLabelOf(agreed) : '',
        tone: OfferUpdateTone.good,
      );
    case RoundKind.declined:
      return OfferUpdate(
        what: 'negotiation',
        icon: Icons.do_not_disturb_on_outlined,
        title: customer ? 'لم يوافق العميل على السعر المقترح' : 'اعتذرت عن سعر العميل',
        tone: OfferUpdateTone.plain,
      );
  }
}

/// The schedule talk's latest move, from the contractor's side. A proposal that waits (the owner, 23 Nov 2026: «customer and contractor both can
/// suggest a starting and ending time and the other side should approve it»; B review, L-3): the customer's «موعد جديد» is the contractor's to
/// answer, as a price counter is, so it carries «بانتظار ردك» and draws the card amber; his own waits on the customer and leaves the card plain.
/// An ANSWER says what it was, as the price talk's answers are said by [_negotiation] (the owner, 8 Dec 2026, first-hand: «anything the user
/// chanegs on the stepper should be refelcted every where else»): an acceptance with the dates it agreed, a refusal; neither asks anything of him.
/// Only while the offer is pending: a closed offer owes nobody an answer, and a hired one says so in its pill.
OfferUpdate? _schedule(ServiceApplication a, {required bool locked}) {
  if (!a.isPending) return null;
  final ScheduleRound? last = a.latestSchedule;
  if (last == null) return null;
  final bool customer = last.by == RoundBy.customer;
  switch (last.kind) {
    case ScheduleKind.proposed:
      final RoundBy? owed = a.scheduleAwaiting;
      if (owed == null) return null;
      final bool mine = owed == RoundBy.contractor && !locked;
      return OfferUpdate(
        what: 'schedule',
        icon: Icons.date_range_outlined,
        title: customer ? 'العميل اقترح موعدًا جديدًا' : 'اقترحت موعدًا جديدًا',
        detail: last.hasDates ? quotePeriodLabel(last.startsOn, last.endsOn, today: riyadhToday()) : '',
        // Where the doors are shut a proposal that waits on him asks nothing of him: no tag, and the card stays plain.
        tag: mine ? kScheduleWaitsOnYouLine : owed == RoundBy.contractor ? '' : 'بانتظار رد العميل',
        tone: mine ? OfferUpdateTone.owed : OfferUpdateTone.plain,
      );
    case ScheduleKind.accepted:
      // The acceptor: the customer accepted HIS dates, or he accepted hers. The dates are the ones the acceptance left (after any shift).
      return OfferUpdate(
        what: 'schedule',
        icon: Icons.event_available_outlined,
        title: customer ? kScheduleAcceptedByCustomerLine : kScheduleAcceptedByContractorLine,
        detail: last.hasDates ? quotePeriodLabel(last.startsOn, last.endsOn, today: riyadhToday()) : '',
        tone: OfferUpdateTone.good,
      );
    case ScheduleKind.refused:
      return OfferUpdate(
        what: 'schedule',
        icon: Icons.event_busy_outlined,
        title: customer ? kScheduleRefusedByCustomerLine : kScheduleRefusedByContractorLine,
        tone: OfferUpdateTone.plain,
      );
  }
}

/// The schedule talk's answers on «عروضي»'s card, in the price talk's own words for its answers («وافق العميل على السعر المقترح», «وافقت على
/// سعر العميل», «لم يوافق العميل على السعر المقترح», «اعتذرت عن سعر العميل»); the customer's two are the notice he got (0514). Drafts, the owner's to
/// change.
const String kScheduleAcceptedByCustomerLine = 'وافق العميل على الموعد الجديد';
const String kScheduleAcceptedByContractorLine = 'وافقت على موعد العميل';
const String kScheduleRefusedByCustomerLine = 'لم يوافق العميل على الموعد الجديد';
const String kScheduleRefusedByContractorLine = 'اعتذرت عن موعد العميل';

/// The site visit, from the contractor's side: who asked for it, and whose answer it waits on.
OfferUpdate? _visit(ServiceApplication a, {required bool locked}) {
  final DateTime? at = a.visitDateTime;
  // 0521 (offrw B7, case 5.3): a closing (a refusal, a withdrawal, a project closed or taken down) ENDS a booked visit and keeps its moment: the card says it was cancelled,
  // where it would have said it was proposed or confirmed. A block is one only through the offer it ends (offrw's block batch, BL1): the customer's block leaves a pending offer
  // `rejected`, the contractor's `withdrawn`, so the line above draws for it as for any closed offer. A block that has ended no offer leaves nothing here to read («عروضي» reads
  // no block, [offerUpdatesFor]'s note), so a pending offer of an open project that a block left alone (a pair the loader brought in) says nothing of a visit.
  if (a.visitStatus == SiteVisitStatus.none && at != null && (!(a.isPending || a.isApproved) || locked)) {
    return OfferUpdate(
        what: 'visit', icon: Icons.event_busy_outlined, title: kVisitEndedTitle, detail: formatVisitMoment(at), tone: OfferUpdateTone.plain);
  }
  if (!a.hasVisit || at == null) return null;
  // The server says who proposed it relative to the reader: true, the contractor; false, the customer; null, not said.
  final bool? mine = a.visitProposedByMe;
  final String moment = formatVisitMoment(at);
  // An offer that is out of the running owes nobody an answer about a visit.
  final bool live = a.isPending || a.isApproved;
  switch (a.visitStatus) {
    case SiteVisitStatus.none:
      return null;
    case SiteVisitStatus.proposed:
      // 0521 (case 9.1): his answer is owed only where he can give it, as the price line's and the schedule line's are: not over a closed project (the server: `project_open`).
      final bool owed = live && mine == false && !locked;
      return OfferUpdate(
        what: 'visit',
        icon: Icons.event_outlined,
        title: mine == false ? 'العميل طلب معاينة للموقع' : mine == true ? 'اقترحت موعد معاينة' : 'موعد معاينة مقترح',
        detail: moment,
        tag: !live ? '' : owed ? 'بانتظار ردك' : mine == true ? 'بانتظار تأكيد العميل' : locked ? '' : 'بانتظار التأكيد',
        tone: owed ? OfferUpdateTone.owed : OfferUpdateTone.plain,
      );
    case SiteVisitStatus.confirmed:
      return OfferUpdate(
          what: 'visit', icon: Icons.event_available_outlined, title: 'معاينة مؤكدة', detail: moment, tone: OfferUpdateTone.good);
    case SiteVisitStatus.declined:
      // The one who answered is the one who did not propose.
      return OfferUpdate(
        what: 'visit',
        icon: Icons.event_busy_outlined,
        title: mine == true ? 'اعتذر العميل عن موعد المعاينة' : mine == false ? 'اعتذرت عن موعد المعاينة' : 'تم الاعتذار عن الموعد',
        detail: moment,
        tone: OfferUpdateTone.plain,
      );
  }
}

const Color _owedInk = Color(0xFFB07A05);
const Color _owedGround = Color(0xFFFFF6E0);
const Color _plainGround = Color(0xFFF4F5F6);

/// The ink an update is written in.
Color offerUpdateInk(OfferUpdateTone tone) => switch (tone) {
      OfferUpdateTone.owed => _owedInk,
      OfferUpdateTone.good => AppTheme.accent,
      OfferUpdateTone.plain => AppTheme.textSecondary,
    };

/// The card's updates, one tinted line each, keyed `offerUpdate:<offer>:<what>`. Nothing at all when there are none.
class OfferUpdatesBox extends StatelessWidget {
  const OfferUpdatesBox({super.key, required this.offerKey, required this.updates});

  final String offerKey;
  final List<OfferUpdate> updates;

  @override
  Widget build(BuildContext context) {
    if (updates.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        for (int i = 0; i < updates.length; i++) ...<Widget>[
          if (i > 0) SizedBox(height: 6.h),
          _line(updates[i]),
        ],
      ],
    );
  }

  Widget _line(OfferUpdate u) {
    final Color ink = offerUpdateInk(u.tone);
    final Color ground = switch (u.tone) {
      OfferUpdateTone.owed => _owedGround,
      OfferUpdateTone.good => AppTheme.accent.withValues(alpha: 0.08),
      OfferUpdateTone.plain => _plainGround,
    };
    return Container(
      key: ValueKey<String>('offerUpdate:$offerKey:${u.what}'),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(color: ground, borderRadius: BorderRadius.circular(10.r)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(top: 1.h),
            child: Icon(u.icon, size: 16.r, color: ink),
          ),
          SizedBox(width: 7.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  u.title,
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: ink, height: 1.4),
                ),
                if (u.detail.isNotEmpty)
                  Text(
                    u.detail,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary, height: 1.5),
                  ),
              ],
            ),
          ),
          if (u.tag.isNotEmpty) ...<Widget>[
            SizedBox(width: 6.w),
            Container(
              key: ValueKey<String>('offerUpdateTag:$offerKey:${u.what}'),
              padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 2.h),
              decoration: BoxDecoration(
                color: u.tone == OfferUpdateTone.owed ? _owedInk : Colors.white,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                u.tag,
                style: TextStyle(
                  fontSize: 10.r,
                  fontWeight: FontWeight.bold,
                  color: u.tone == OfferUpdateTone.owed ? Colors.white : AppTheme.textSecondary,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
