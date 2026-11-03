// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
  });

  final ServiceApplication application;

  /// Owner of the project this offer was made on: empty, because the API sends no customer (D19);
  /// the project is reached by [projectApiId] instead.
  final String customerPhone;

  /// The quote's own filing date — for the fallback title only.
  final String serviceDate;

  /// The project's address on the API (H5-1b-3): what D2 opens it by and D14 withdraws by.
  final String projectApiId;

  /// One offer's identity on a screen — its project's address, because every offer carries the
  /// same empty phone; the phone and date only for a row with no address.
  String get key => projectApiId.isNotEmpty ? 'api:$projectApiId' : '$customerPhone|$serviceDate';

  /// What to title the row.
  ///
  /// Prefers the excerpt copied onto the offer; falls back to a plain label for
  /// offers that predate it, rather than rendering an empty row or paying for a
  /// read to fill one line of text.
  String get title {
    final String summary = application.projectSummary.trim();
    if (summary.isNotEmpty) return summary;
    return 'مشروع بتاريخ ${riyadhDay(serviceDate)}';
  }

  /// Whether the row can show anything beyond the fallback title.
  bool get hasContext =>
      application.projectSummary.trim().isNotEmpty ||
      application.projectLocation.trim().isNotEmpty ||
      application.customerName.trim().isNotEmpty;
}

/// Which slice of their offers the contractor is looking at.
enum OfferFilter {
  all,
  pending,
  approved;

  String get label {
    switch (this) {
      case OfferFilter.all:
        return 'الكل';
      case OfferFilter.pending:
        return 'قيد المراجعة';
      case OfferFilter.approved:
        return 'مقبولة';
    }
  }

  bool matches(ServiceApplication application) {
    switch (this) {
      case OfferFilter.all:
        return true;
      case OfferFilter.pending:
        return application.isPending;
      case OfferFilter.approved:
        return application.isApproved;
    }
  }
}

/// The contractor's pipeline, in three numbers.
///
/// A contractor bidding across a dozen projects has, until now, had no way to
/// answer "how much work am I waiting on?" without opening each project one at
/// a time. Computed from the offers already loaded, so it costs nothing.
///
/// Deliberately counts only *priced* offers into the money figures. An offer
/// quoted "after a site visit" is real work in the pipeline but carries no
/// number, and silently adding zero for it would make the totals read low
/// rather than read honestly.
class OffersSummary {
  const OffersSummary({
    required this.total,
    required this.pending,
    required this.approved,
    required this.approvedValue,
    required this.pendingValue,
    required this.unpricedCount,
  });

  final int total;
  final int pending;
  final int approved;

  /// Value of the offers that were accepted. Won work.
  final num approvedValue;

  /// Value of the offers still being considered.
  final num pendingValue;

  /// Offers with no price attached, in any status.
  final int unpricedCount;

  static const OffersSummary empty = OffersSummary(
    total: 0,
    pending: 0,
    approved: 0,
    approvedValue: 0,
    pendingValue: 0,
    unpricedCount: 0,
  );

  /// The platform's 1% on the work actually won.
  num get commissionOnWon => approvedValue * kMokawlonCommissionRate;

  factory OffersSummary.of(List<MyOffer> offers) {
    if (offers.isEmpty) return empty;

    int pending = 0;
    int approved = 0;
    int unpriced = 0;
    num approvedValue = 0;
    num pendingValue = 0;

    for (final MyOffer offer in offers) {
      final ServiceApplication application = offer.application;
      if (!application.hasPrice) unpriced++;

      if (application.isApproved) {
        approved++;
        if (application.hasPrice) approvedValue += application.price;
      } else if (application.isPending) {
        pending++;
        if (application.hasPrice) pendingValue += application.price;
      }
      // Rejected offers are counted in `total` and nowhere else: they are
      // neither won work nor work still in play, and folding them into either
      // figure would overstate the pipeline.
    }

    return OffersSummary(
      total: offers.length,
      pending: pending,
      approved: approved,
      approvedValue: approvedValue,
      pendingValue: pendingValue,
      unpricedCount: unpriced,
    );
  }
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
