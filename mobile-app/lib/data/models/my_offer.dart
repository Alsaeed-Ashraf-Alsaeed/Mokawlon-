// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../mod_cancel_words.dart' show kModCancelChipHint;
import '../../ui/widgets/quotes/quote_terms.dart' show quoteDayLabel, riyadhToday;
import '../riyadh_time.dart';
import 'service_application_model.dart';

/// One of the signed-in contractor's offers, with the project it was made on.
///
/// D19 hands back the offer with its project's address ([projectApiId]),
/// which is enough to open the real project on tap (D2, one read) — why this
/// screen never needs to read a parent request just to draw a row.
class MyOffer {
  const MyOffer({
    required this.application,
    required this.customerPhone,
    required this.serviceDate,
    this.projectApiId = '',
    this.chip,
  });

  final ServiceApplication application;

  /// Owner of the project this offer was made on: empty, because the API sends no customer (D19);
  /// the project is reached by [projectApiId] instead.
  final String customerPhone;

  /// The quote's own filing date — for the fallback title only.
  final String serviceDate;

  /// The project's address on the API (H5-1b-3): what D2 opens it by and D14 withdraws by.
  final String projectApiId;

  /// Which of «عروضي»'s eight partitioning chips the server put this offer under (D19 `chip`, from the
  /// project's state as well as the offer's), or null from a store that sends none.
  final OfferFilter? chip;

  /// The chip the offer is drawn under: the server's, or, from a store that sends none, the nearest
  /// the offer's own status says without its project's.
  OfferFilter get standing => chip ?? OfferFilter.fromStatus(application);

  /// One offer's identity on a screen — its project's address, because every offer carries the
  /// same empty phone; the phone and date only for a row with no address.
  String get key => projectApiId.isNotEmpty ? 'api:$projectApiId' : '$customerPhone|$serviceDate';

  /// What to title the row.
  ///
  /// Prefers the excerpt copied onto the offer; falls back to a plain label for
  /// offers that predate it, rather than rendering an empty row or paying for a
  /// read to fill one line of text. Its day is the project's day in Riyadh, written as every other date on the card is
  /// («7 ديسمبر», the year only when it is not this year's): the digits «2026-12-07» were read right to left as «07-12-2026»
  /// (offrw walkfix N5, the walk of 7 Dec 2026). A value that is not a day is written as it came.
  String get title {
    final String summary = application.projectSummary.trim();
    if (summary.isNotEmpty) return summary;
    final String day = riyadhDay(serviceDate);
    return 'مشروع بتاريخ ${_isDay.hasMatch(day) ? quoteDayLabel(day, today: riyadhToday()) : day}';
  }

  static final RegExp _isDay = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  /// Whether the row can show anything beyond the fallback title.
  bool get hasContext =>
      application.projectSummary.trim().isNotEmpty ||
      application.projectLocation.trim().isNotEmpty ||
      application.customerName.trim().isNotEmpty;
}

/// «عروضي»'s chips (the owner, 16 Nov 2026, first-hand: «add a lof of filters like all, open, closed , acccepted , done ,
/// there should be all the filters …»), each the server's own question (D19 `filter`, the same names), with the names
/// and the seventh state the owner chose on 17 Nov 2026 (first-hand: «1-the user applies and the contractor did not pick
/// any so the offer should be active only 2-… accepted and going 3-… accepted and completed 4-… refused check more
/// cases …», then, of the nine cases and seven names put to them, «go on and do your picks»), and the eighth, [notPicked], the
/// same day (first-hand: «all the other offer states gets a notification as refused or better status (not picked)»): an offer a
/// hire of another turned out, where [notAccepted] is one the customer refused on its own. The eight after [all] partition the
/// offers, so an offer is under exactly one of them ([MyOffer.standing]), and [all] is every offer.
///
/// The server's names are the ones older builds send: [open] is «نشط», waiting only (an older build's «نشطة», D19
/// `active`, held the accepted too, and is no chip of this build).
enum OfferFilter {
  all,
  open,
  accepted,
  done,
  notPicked,
  notAccepted,
  withdrawn,
  cancelled,
  closed;

  /// The chip's word, and the word on each offer's card under it ([cardLabel]).
  String get label => switch (this) {
        OfferFilter.all => 'الكل',
        OfferFilter.open => 'نشط',
        OfferFilter.accepted => 'مقبول - جارٍ',
        OfferFilter.done => 'مقبول - مكتمل',
        OfferFilter.notPicked => 'لم يُختر',
        OfferFilter.notAccepted => 'مرفوض',
        OfferFilter.withdrawn => 'مسحوب',
        OfferFilter.cancelled => 'ملغي',
        OfferFilter.closed => 'مغلق',
      };

  /// What the chip holds, in a line, said under the chips: the owner's cases, in their words where they gave them.
  String get hint => switch (this) {
        OfferFilter.all => 'كل عروضك على المشاريع',
        OfferFilter.open => 'أرسلت عرضك ولم يختر العميل أحدًا بعد',
        OfferFilter.accepted => 'قبل العميل عرضك والعمل جارٍ',
        OfferFilter.done => 'قبل العميل عرضك واكتمل المشروع',
        OfferFilter.notPicked => 'اختار العميل عرضًا آخر',
        OfferFilter.notAccepted => 'رفض العميل عرضك',
        OfferFilter.withdrawn => 'سحبت عرضك',
        // W4 (offrw's modcancel plan, MC-APP-OFFERS; the owner approved the words 30 Nov 2026), S19's two causes (27 and 28 Nov: an accepted offer whose project the customer
        // cancelled, an offer his block ended) and the third: a moderator cancelled the project.
        OfferFilter.cancelled => kModCancelChipHint,
        OfferFilter.closed => 'أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا',
      };

  /// What the list says when the chip holds nothing. Its own sentence for each: the singular words on the chips do
  /// not follow «عروض» («لا توجد عروض نشط» is not Arabic). Under [all], that no offer was ever filed.
  String get emptyLine => switch (this) {
        OfferFilter.all => 'لم تقدم أي عرض حتى الآن',
        OfferFilter.open => 'لا توجد عروض نشطة',
        OfferFilter.accepted => 'لا توجد عروض مقبولة قيد التنفيذ',
        OfferFilter.done => 'لا توجد عروض مكتملة بعد',
        OfferFilter.notPicked => 'لا توجد عروض لم يخترها العميل',
        OfferFilter.notAccepted => 'لا توجد عروض مرفوضة',
        OfferFilter.withdrawn => 'لا توجد عروض مسحوبة',
        OfferFilter.cancelled => 'لا توجد عروض ملغاة',
        OfferFilter.closed => 'لا توجد عروض مغلقة',
      };

  /// The word on one offer's card: its chip's own word (the owner's names are the offer's states). [all] is never
  /// an offer's chip ([chipFromWire]).
  String get cardLabel => label;

  /// The server's name for it (D19 `filter`, `chip` and `counts`).
  String get wire => name;

  /// The chip the server named, or null for a name this build does not know.
  static OfferFilter? fromWire(Object? value) {
    for (final OfferFilter f in OfferFilter.values) {
      if (f.wire == value) return f;
    }
    return null;
  }

  /// The chip an offer is under, as the server named it (D19 `chip`): one of the eight, or null for anything else,
  /// `all` included, which holds every offer and is nobody's own, and `active`, an older build's two-in-one.
  static OfferFilter? chipFromWire(Object? value) {
    final OfferFilter? f = fromWire(value);
    return f == OfferFilter.all ? null : f;
  }

  /// The nearest chip the offer's own status says, for a row with no `chip`: its project's state is unknown, so a
  /// waiting offer reads as «نشط» and an accepted one as «مقبول - جارٍ». A rejected one is «لم يُختر» when a hire of another
  /// turned it out ([ServiceApplication.notPicked]), «مرفوض» when it was refused on its own, and «ملغي» when the customer's block ended it
  /// ([ServiceApplication.blockClosed], BL1: no new chip, the one a cancelled project's offer is under) or a moderator's cancel of the project
  /// did ([ServiceApplication.modCancelled]: the hired offer too, which stays approved with the mark, so the mark is asked BEFORE the status).
  static OfferFilter fromStatus(ServiceApplication application) {
    if (application.modCancelled) return OfferFilter.cancelled;
    if (application.isApproved) return OfferFilter.accepted;
    if (application.blockClosed) return OfferFilter.cancelled;
    if (application.notPicked) return OfferFilter.notPicked;
    if (application.isRejected) return OfferFilter.notAccepted;
    if (application.isWithdrawn) return OfferFilter.withdrawn;
    return OfferFilter.open;
  }

  /// Whether [offer] is under this chip.
  bool matches(MyOffer offer) => this == OfferFilter.all || offer.standing == this;
}

/// «عروضي»'s orders (the owner, 16 Nov 2026: «add sorting too and the default should be the latest»), each the server's
/// own (D19 `sort`, the same names). [latest] is the default.
enum OfferSort {
  latest,
  oldest,
  priceHigh,
  priceLow;

  String get label => switch (this) {
        OfferSort.latest => 'الأحدث',
        OfferSort.oldest => 'الأقدم',
        OfferSort.priceHigh => 'الأعلى سعرًا',
        OfferSort.priceLow => 'الأقل سعرًا',
      };

  String get wire => name;
}

/// How many of the contractor's offers each chip holds (D19's first page `counts`): every offer of theirs, never a
/// page's.
class OfferCounts {
  const OfferCounts(this._byChip);

  final Map<OfferFilter, int> _byChip;

  /// The server's counts, or null when it sent none (a later page, or a store that counts nothing).
  static OfferCounts? fromJson(Object? json) {
    if (json is! Map) return null;
    final Map<OfferFilter, int> by = <OfferFilter, int>{};
    for (final OfferFilter f in OfferFilter.values) {
      final Object? n = json[f.wire];
      if (n is num) by[f] = n.toInt();
    }
    return OfferCounts(by);
  }

  /// The chip's count, or null when the server did not say.
  int? of(OfferFilter filter) => _byChip[filter];
}

/// What a contractor has quoted before, for reference while they quote again.
///
/// Contractors price from memory, and memory drifts: the tenth quote of the
/// month tends to be anchored on the last one rather than on the work. Having
/// their own recent range in front of them while the form is open is the
/// cheapest correction available — and it is *their own* data, not a market
/// average the app is in no position to compute honestly.
///
/// Derived from the offers already loaded for "عروضي", so it costs nothing and
/// is simply absent until that screen has been opened.
///
/// Deliberately excludes withdrawn and rejected offers from the **won** figure
/// but keeps them in the range: what you asked for is the useful history, and
/// what got accepted is the useful benchmark. Both are worth seeing, and they
/// answer different questions.
class BidHistory {
  const BidHistory({
    required this.pricedCount,
    required this.lowest,
    required this.highest,
    required this.median,
    required this.wonCount,
    required this.wonLowest,
    required this.wonHighest,
  });

  final int pricedCount;
  final num lowest;
  final num highest;

  /// Median rather than mean: one villa among ten bathroom refits would drag an
  /// average somewhere no real quote has ever been.
  final num median;

  final int wonCount;
  final num wonLowest;
  final num wonHighest;

  static const BidHistory empty = BidHistory(
    pricedCount: 0,
    lowest: 0,
    highest: 0,
    median: 0,
    wonCount: 0,
    wonLowest: 0,
    wonHighest: 0,
  );

  /// Two priced offers is the minimum that says anything about a range.
  bool get isUseful => pricedCount >= 2;

  bool get hasWon => wonCount > 0;

  factory BidHistory.of(List<MyOffer> offers) {
    final List<num> priced = <num>[];
    final List<num> won = <num>[];

    for (final MyOffer offer in offers) {
      final ServiceApplication application = offer.application;
      if (!application.hasPrice) continue;
      priced.add(application.price);
      if (application.isApproved) won.add(application.price);
    }

    if (priced.isEmpty) return empty;
    priced.sort();

    // Even counts take the lower of the two middles rather than averaging, so
    // every figure shown is a price this contractor actually quoted.
    final num median = priced[(priced.length - 1) ~/ 2];

    won.sort();
    return BidHistory(
      pricedCount: priced.length,
      lowest: priced.first,
      highest: priced.last,
      median: median,
      wonCount: won.length,
      wonLowest: won.isEmpty ? 0 : won.first,
      wonHighest: won.isEmpty ? 0 : won.last,
    );
  }
}
