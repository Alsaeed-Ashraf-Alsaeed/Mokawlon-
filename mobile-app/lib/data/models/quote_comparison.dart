// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'service_application_model.dart';

/// How the customer wants the offers on their project ordered.
///
/// Persisted nowhere — this is a view preference that lives as long as the
/// screen. Naming the constants rather than passing a comparator around keeps
/// the sort testable without a widget.
enum QuoteSort {
  /// Newest offer first. The order the list has always had, and still the
  /// default: a customer opening their project wants to see what has just
  /// arrived, not to be re-ranked without asking.
  newest,

  /// Cheapest first.
  cheapest,

  /// Shortest stated duration first.
  fastest,

  /// «الأفضل تقييماً» (the owner, 17 Nov 2026: «add the best rated»): the contractor's stars as the board ranks them, by
  /// the fair score ([ServiceApplication.contractorFair]), so twenty ratings at 4.9 come before five at 5.0; a contractor
  /// with no rating after every rated one.
  bestRated;

  String get label {
    switch (this) {
      case QuoteSort.newest:
        return 'الأحدث';
      case QuoteSort.cheapest:
        return 'الأقل سعرًا';
      case QuoteSort.fastest:
        return 'الأسرع تنفيذًا';
      case QuoteSort.bestRated:
        return 'الأفضل تقييماً';
    }
  }
}

/// What the offers on one project add up to, for the bar above the list.
///
/// Every field is derived only from applications that actually carry the value
/// in question. An offer priced "after a site visit" is not a cheap offer, and
/// letting it fall into [lowestPrice] as a zero would make the headline number
/// on the customer's screen a lie.
class QuoteSummary {
  const QuoteSummary({
    required this.total,
    required this.quotedCount,
    required this.lowestPrice,
    required this.highestPrice,
    required this.averagePrice,
    required this.shortestDurationDays,
    this.vatMixed = false,
    this.breakdownCount = 0,
    this.ratedCount = 0,
    this.bestFair,
    this.timedCount = 0,
  });

  /// Every **live** offer on the project, priced or not. Withdrawn and
  /// rejected offers are excluded — see [QuoteSummary.of].
  final int total;

  /// How many of them named a price.
  final int quotedCount;

  final num lowestPrice;
  final num highestPrice;
  final num averagePrice;

  /// `0` when nobody stated a duration.
  final int shortestDurationDays;

  /// Whether the live priced offers disagree about VAT.
  ///
  /// The summary bar's numbers are payable figures, so they are already
  /// comparable — but the customer is looking at the raw prices on the cards
  /// beside them, and if some include VAT and some do not, the cards are not
  /// telling them the same kind of thing. Saying so is cheaper than making
  /// them work it out.
  final bool vatMixed;

  /// How many live offers broke their price down. The «قارن البنود» affordance
  /// appears at two, matching [isComparable]: one breakdown is not a
  /// comparison.
  final int breakdownCount;

  /// How many live offers come from a contractor with a rating ([ServiceApplication.contractorRated]). The
  /// «الأفضل تقييماً» mark appears at two, as the others do: one rated contractor is not the best of anything.
  final int ratedCount;

  /// The highest fair score among the live rated offers, or null with none: the «الأفضل تقييماً» mark's bar.
  final double? bestFair;

  /// How many live offers state a duration: what the «الأسرع تنفيذًا» order has to order.
  final int timedCount;

  /// Whether the offers can be put in another order than the newest: two live offers to rank by at least one of the
  /// orders — priced, timed or rated. Short of that the sort is a control that changes nothing, and is not drawn.
  bool get canSort => quotedCount >= 2 || timedCount >= 2 || ratedCount >= 2;

  /// Whether there is enough here to be worth showing a comparison bar.
  ///
  /// One priced offer is a price, not a comparison — the bar would just restate
  /// the single card underneath it.
  bool get isComparable => quotedCount >= 2;

  /// The spread between the cheapest and the dearest offer.
  ///
  /// This is the number that tells a customer whether they are looking at a
  /// market rate or at an outlier, and it is the reason the bar exists.
  num get spread => highestPrice - lowestPrice;

  static const QuoteSummary empty = QuoteSummary(
    total: 0,
    quotedCount: 0,
    lowestPrice: 0,
    highestPrice: 0,
    averagePrice: 0,
    shortestDurationDays: 0,
  );

  /// Folds a list of applications into one summary. Pure, allocation-light, and
  /// cheap enough to recompute on every rebuild rather than cache.
  /// [now] decides which offers have lapsed; it defaults to the wall clock and
  /// exists so a whole screen can be judged against one instant.
  factory QuoteSummary.of(List<ServiceApplication> applications,
      {DateTime? now}) {
    if (applications.isEmpty) return empty;
    final DateTime at = now ?? DateTime.now();

    num lowest = 0;
    num highest = 0;
    num sum = 0;
    int quoted = 0;
    int shortest = 0;
    int live = 0;
    int breakdowns = 0;
    int rated = 0;
    int timed = 0;
    double? best;
    final Set<QuoteVat> vats = <QuoteVat>{};

    for (final ServiceApplication application in applications) {
      // Withdrawn, rejected and lapsed offers are history. Any of them setting
      // the floor of the range would leave the customer comparing live bids
      // against a price nobody is willing to honour any more.
      if (!application.isActionableAt(at)) continue;
      live++;
      if (application.hasPrice) {
        // `payablePrice`, not `price`. Two offers are only comparable once VAT
        // is on the same side of both of them: 100,000 excluding it and 110,000
        // including it are the same money, and a range built from the raw
        // figures reports a spread that does not exist.
        final num price = application.payablePrice;
        if (quoted == 0 || price < lowest) lowest = price;
        if (price > highest) highest = price;
        sum += price;
        quoted++;
        vats.add(application.vat);
      }
      if (application.hasBreakdown) breakdowns++;
      if (application.hasDuration) {
        timed++;
        final int days = application.durationDays;
        if (shortest == 0 || days < shortest) shortest = days;
      }
      final double? fair = application.contractorFair;
      if (application.contractorRated && fair != null) {
        rated++;
        if (best == null || fair > best) best = fair;
      }
    }

    return QuoteSummary(
      total: live,
      quotedCount: quoted,
      lowestPrice: lowest,
      highestPrice: highest,
      // Guarded: an all-unpriced list must not divide by zero. A stored NaN has
      // already poisoned an `orderBy` in this codebase once.
      averagePrice: quoted == 0 ? 0 : sum / quoted,
      shortestDurationDays: shortest,
      // Only a *disagreement* counts. Every offer saying `unspecified` — which
      // is the whole back catalogue — is not a mixture, it is a platform that
      // never asked.
      vatMixed:
          vats.where((QuoteVat v) => v != QuoteVat.unspecified).length > 1,
      breakdownCount: breakdowns,
      ratedCount: rated,
      bestFair: best,
      timedCount: timed,
    );
  }
}

/// Orders [applications] for display, without mutating the caller's list.
///
/// Two rules hold for every sort:
///
/// * an approved offer is pinned to the top. Once somebody is hired, the list
///   stops being a shortlist and becomes a record of who was hired, and burying
///   them under a cheaper offer they beat is just confusing;
/// * a withdrawn, rejected or lapsed offer sinks beneath every live one, in
///   every sort — it is still worth seeing, but it is not a bid any more;
/// * an offer missing the field being sorted on sinks to the bottom rather than
///   being dropped. It is still a real application from a real contractor, and
///   hiding it because they want to see the site first would quietly punish the
///   most honest answer a contractor can give.
///
/// Ties fall back to newest-first so the order is total and stable — two offers
/// at the same price must not swap places between rebuilds.
List<ServiceApplication> sortApplications(
  List<ServiceApplication> applications,
  QuoteSort sort, {
  DateTime? now,
}) {
  final DateTime at = now ?? DateTime.now();
  final List<ServiceApplication> ordered =
      List<ServiceApplication>.from(applications);

  ordered.sort((ServiceApplication a, ServiceApplication b) {
    if (a.isApproved != b.isApproved) return a.isApproved ? -1 : 1;

    // Anything the customer can no longer act on falls beneath everything they
    // can, whatever the sort. It stays in the list — the customer may well want
    // to see that a bid was made and withdrawn, or that a price has lapsed —
    // but never above an offer that still stands.
    final bool aLive = a.isActionableAt(at);
    final bool bLive = b.isActionableAt(at);
    if (aLive != bLive) return aLive ? -1 : 1;

    switch (sort) {
      case QuoteSort.cheapest:
        if (a.hasPrice != b.hasPrice) return a.hasPrice ? -1 : 1;
        // Ranked on what the customer pays, not on what was typed. Ordering on
        // the raw figure puts a VAT-exclusive offer above a VAT-inclusive one
        // that costs the same and prints «الأقل سعراً» on it — a badge that
        // lies, on the one screen where the number is the whole point.
        if (a.hasPrice && a.payablePrice != b.payablePrice) {
          return a.payablePrice.compareTo(b.payablePrice);
        }
        break;
      case QuoteSort.fastest:
        if (a.hasDuration != b.hasDuration) return a.hasDuration ? -1 : 1;
        if (a.hasDuration && a.durationDays != b.durationDays) {
          return a.durationDays.compareTo(b.durationDays);
        }
        break;
      case QuoteSort.bestRated:
        // The board's own order (0456): the fair score, highest first, and a contractor with no rating after every
        // rated one. Ties fall to the newest, as in every order here.
        final double? fa = a.contractorRated ? a.contractorFair : null;
        final double? fb = b.contractorRated ? b.contractorFair : null;
        if ((fa != null) != (fb != null)) return fa != null ? -1 : 1;
        if (fa != null && fb != null && fa != fb) return fb.compareTo(fa);
        break;
      case QuoteSort.newest:
        break;
    }

    // Dates are the app-wide `DateTime.now().toString()` format, which is
    // lexicographically ordered, so comparing the strings is comparing the
    // instants — and it cannot throw on a malformed one the way `parse` can.
    return b.date.compareTo(a.date);
  });

  return ordered;
}
