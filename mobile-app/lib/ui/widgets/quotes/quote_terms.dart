// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// An offer's terms in words, the same on the sheet that sends them and on every card that shows them (the owner, 20-21 Nov
// 2026, «تقديم عرض سعر»; plan .git/mokawlon-2a/phone/PLAN-offer-form.md §1.2, §4, §5): the Riyadh calendar days the API
// writes, the period «من 1 ديسمبر إلى 31 ديسمبر», the days counted, and when a milestone ends.
import '../../../data/models/service_application_model.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted, arabicMonth;

/// «يوم واحد», «يومان», «5 أيام», «21 يومًا».
String quoteDaysLabel(int n) => arabicCounted(n, const <String>['يوم واحد', 'يومان', 'أيام', 'يومًا']);

// ---------------------------------------------------------------------------------------------------------------------------
// Days: Riyadh calendar days as the API writes them, YYYY-MM-DD
// ---------------------------------------------------------------------------------------------------------------------------

/// [day] (YYYY-MM-DD) as a date at midnight UTC, the only clock the arithmetic below uses.
DateTime quoteDate(String day) => DateTime.utc(int.parse(day.substring(0, 4)), int.parse(day.substring(5, 7)),
    int.parse(day.substring(8, 10)));

/// [d] as YYYY-MM-DD.
String quoteDayOf(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The phone's clock, in one place a test can set (a phone on UTC at 23:30 is already tomorrow in Riyadh: LY11). Production never
/// changes it.
DateTime Function() quoteNow = DateTime.now;

/// Today in Riyadh (UTC+3 all year), YYYY-MM-DD: the day the server's checks count from, whatever zone the phone is set to.
String riyadhToday([DateTime? now]) => quoteDayOf((now ?? quoteNow()).toUtc().add(const Duration(hours: 3)));

/// [day] moved by [days].
String quoteDayPlus(String day, int days) => quoteDayOf(quoteDate(day).add(Duration(days: days)));

/// How many days a period holds, both ends included (0501's duration_days).
int quotePeriodDays(String from, String to) => quoteDate(to).difference(quoteDate(from)).inDays + 1;

/// «1 ديسمبر», with the year where it is not [today]'s.
String quoteDayLabel(String day, {required String today}) {
  final DateTime d = quoteDate(day);
  final String dm = '${d.day} ${arabicMonth(d.month)}';
  return d.year == quoteDate(today).year ? dm : '$dm ${d.year}';
}

// ---------------------------------------------------------------------------------------------------------------------------
// The offer's period and its milestones' ends, as the cards say them (plan §4, §5)
// ---------------------------------------------------------------------------------------------------------------------------

/// «من 1 ديسمبر إلى 31 ديسمبر»: the sheet's summary line, the offer's sentence in the price talk.
String quotePeriodLabel(String from, String to, {required String today}) =>
    'من ${quoteDayLabel(from, today: today)} إلى ${quoteDayLabel(to, today: today)}';

/// The offer's period with its days, «من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا», or '' for an offer with none (its period
/// waits for the visit, or it was filed before the period, 0501, and its length is its days alone).
String quotePeriodWithDays(ServiceApplication a, {required String today}) =>
    a.hasPeriod ? quoteSpanWithDays(a.startsOn, a.endsOn, today: today) : '';

/// A period from [from] to [to] with its days, «من 5 ديسمبر إلى 25 ديسمبر · 21 يومًا»: the offer's own ([quotePeriodWithDays]) and a proposal's
/// of the schedule talk say it alike.
String quoteSpanWithDays(String from, String to, {required String today}) {
  final String period = quotePeriodLabel(from, to, today: today);
  final int days = quotePeriodDays(from, to);
  return days > 0 ? '$period · ${quoteDaysLabel(days)}' : period;
}

/// Beside a date the hire moved (an offer accepted after its start, 0503; the owner, 20 Nov 2026, first-hand: «keep it but add
/// a hint beside it shifted to this date because the offer is accepted at this time»): «نُقل إلى هذا التاريخ لأن العرض قُبل في
/// 10 ديسمبر», [hiredOn] being the hire's day in Riyadh. The same words on the chat's card of the offer's milestones, the
/// milestones page and the chat's top card.
String offerMovedHint(String hiredOn, {required String today}) =>
    'نُقل إلى هذا التاريخ لأن العرض قُبل في ${quoteDayLabel(hiredOn, today: today)}';

/// When a milestone ends, as its row says it: «حتى 15 ديسمبر»; for one filed before the end dates (0501), its days
/// («7 أيام»); '' where it says neither.
String stageEndLabel(ProposedStage s, {required String today}) {
  if (s.hasEnd) return 'حتى ${quoteDayLabel(s.endsOn, today: today)}';
  return s.durationDays > 0 ? quoteDaysLabel(s.durationDays) : '';
}
