// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// Outcome of a contractor's application to a service request.
///
/// Persisted by `.name`, not by index, so reordering this enum can never
/// relabel documents already written in production.
///
/// [withdrawn] is the contractor's own exit: an offer is a price they can be
/// held to, and a contractor whose yard has filled up since they quoted needs a
/// way to take it off the table. It is a status rather than a deletion, because
/// deleting would make the offer vanish from under a customer who was midway
/// through comparing it — and because `applicationsCount` may only ever step
/// forward under `firestore.rules`, so nothing can decrement it honestly.
///
/// Note for an old client reading a new document: an unrecognised status
/// degrades to [pending], so a build shipped before this existed will show a
/// withdrawn offer as still open. That is the cost of the enum's
/// forward-compatibility rule, and it is bounded — the customer's approve
/// action re-reads the document server-side before it commits.
enum ServiceApplicationStatus { pending, approved, rejected, withdrawn }

ServiceApplicationStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ServiceApplicationStatus status in ServiceApplicationStatus.values) {
    if (status.name == raw) return status;
  }
  // Unknown or missing values degrade to pending rather than throwing — a
  // document written by a newer build must not crash an older one.
  return ServiceApplicationStatus.pending;
}

/// Where a site visit between these two stands.
///
/// A quote of `0` on this document already means "بعد معاينة الموقع" — the
/// contractor cannot price a villa from a paragraph, so they say they need to
/// see it. Until now the app said that and stopped: arranging the visit fell
/// out of the product into a phone call, and the one step between a quote and a
/// deal was the only step with no record either side could point at.
///
/// Either side may propose. The other confirms or declines, and whoever
/// proposed may propose again — which is what a rescheduled visit actually is.
///
/// Persisted by `.name`, and an unrecognised value degrades to [none], so a
/// build shipped before this existed simply shows no visit rather than
/// misreading one.
enum SiteVisitStatus {
  none,
  proposed,
  confirmed,
  declined;

  String get label {
    switch (this) {
      case SiteVisitStatus.none:
        return 'لم تُحدد معاينة';
      case SiteVisitStatus.proposed:
        return 'بانتظار التأكيد';
      case SiteVisitStatus.confirmed:
        return 'موعد مؤكد';
      case SiteVisitStatus.declined:
        return 'تم الاعتذار عن الموعد';
    }
  }
}

SiteVisitStatus _visitStatusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final SiteVisitStatus status in SiteVisitStatus.values) {
    if (status.name == raw) return status;
  }
  return SiteVisitStatus.none;
}

/// Who pays for the materials, which in Saudi contracting is the single fact
/// that decides whether two prices are even comparable.
///
/// "عظم بالمواد" and "مصنعية فقط" are different trades in this app's own
/// service list, and their per-square-metre rates differ by roughly a factor of
/// four. A quote without this flag is a number with no unit.
///
/// Persisted by `.name`. [unspecified] is what every legacy application reads
/// back as, and it is displayed as such rather than being guessed at.
enum QuoteMaterials {
  unspecified,
  included,
  excluded;

  String get label {
    switch (this) {
      case QuoteMaterials.unspecified:
        return 'لم يحدد';
      case QuoteMaterials.included:
        return 'شامل المواد';
      case QuoteMaterials.excluded:
        return 'مصنعية فقط';
    }
  }

  /// Short form for a chip sitting beside a price.
  String get shortLabel {
    switch (this) {
      case QuoteMaterials.unspecified:
        return 'المواد غير محددة';
      case QuoteMaterials.included:
        return 'شامل المواد';
      case QuoteMaterials.excluded:
        return 'بدون مواد';
    }
  }
}

QuoteMaterials _materialsFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final QuoteMaterials materials in QuoteMaterials.values) {
    if (materials.name == raw) return materials;
  }
  return QuoteMaterials.unspecified;
}

/// The platform's cut, as stated in the usage agreement (المادة الثانية) and on
/// the commission panel: 1% of the value of the deal.
///
/// Lives here, beside the only number in the app that *is* a deal value, so the
/// rate is defined once instead of being retyped as a bare `0.01` wherever it
/// is needed.
const double kMokawlonCommissionRate = 0.01;

/// Ceilings on what a contractor may quote. Enforced here, in the apply form,
/// and again in `firestore.rules` — a price is the one field on this document
/// that other people make decisions with.
const num kMaxQuotePrice = 100000000;
const int kMaxQuoteDurationDays = 3650;

/// One contractor applying to one service request, with their offer.
///
/// Stored at `users/{customerPhone}/askedServices/{date}/applications/{contractorPhone}`.
/// The contractor's phone **is** the document id, which is what structurally
/// guarantees one application per contractor per request — re-applying updates
/// the existing document instead of spamming the customer with duplicates.
///
/// The contractor's name and photo are denormalised onto the application on
/// purpose. Without them, rendering ten applications would cost ten extra user
/// reads every time the customer opens the list, and Firestore reads are a live
/// cost concern on this project.
///
/// ## The quote
///
/// [price], [durationDays] and [materials] are the offer. They live on this
/// same document rather than in a subcollection, so capturing the number the
/// whole marketplace turns on costs **zero** additional reads: the customer's
/// applications list already fetches these documents.
///
/// A quote is **optional**, and that is deliberate rather than a soft default.
/// A general contractor genuinely cannot price a villa from a paragraph of
/// text; forcing a number out of them produces a fictional one, and a
/// comparison built on fiction is worse than no comparison. [price] of `0`
/// means "after a site visit" and is displayed as exactly that — never as
/// "0 ريال", and never sorted as if it were the cheapest offer.
class ServiceApplication {
  ServiceApplication({
    required this.contractorPhone,
    required this.contractorName,
    required this.contractorImageUrl,
    required this.message,
    required this.date,
    this.status = ServiceApplicationStatus.pending,
    this.price = 0,
    this.durationDays = 0,
    this.materials = QuoteMaterials.unspecified,
    this.validDays = 0,
    this.projectSummary = '',
    this.projectLocation = '',
    this.customerName = '',
    this.visitAt = '',
    this.visitStatus = SiteVisitStatus.none,
    this.visitProposedBy = '',
  });

  final String contractorPhone;
  final String contractorName;
  final String contractorImageUrl;

  /// The contractor's pitch to the customer.
  final String message;

  /// ISO-ish timestamp string, matching how the rest of this app stores dates.
  final String date;

  /// Mutable: the cubit updates it in place *after* the server write lands.
  ServiceApplicationStatus status;

  /// Total quoted for the job, in Saudi riyals.
  ///
  /// `0` means no price was given — either the contractor wants to see the site
  /// first, or the application predates this field. Both read the same way to
  /// the customer, and neither is treated as a price of zero.
  final num price;

  /// Working days the contractor expects to need. `0` means unstated.
  final int durationDays;

  /// Whether [price] covers materials. See [QuoteMaterials].
  final QuoteMaterials materials;

  /// How many days the quoted price is held for, from [date]. `0` = open-ended.
  ///
  /// This is not bureaucracy, it is the material reality of the trade this app
  /// serves. `build_cost.dart` records the Saudi Contractors Authority putting
  /// rebar up **24.9%–28.5% between January and May 2026**, and steel and
  /// concrete are 35–45% of shell cost. A price quoted in March is not a price
  /// in July, and a contractor who has no way to say so is choosing between
  /// honouring a number that now loses them money and looking like they went
  /// back on their word.
  ///
  /// Open-ended is still the default, because plenty of small jobs genuinely
  /// are — this gives contractors the option, it does not impose a deadline.
  final int validDays;

  // --------------------------------------------------------- project context
  //
  // An excerpt of the project this offer is for, copied onto the offer when it
  // is filed.
  //
  // This is the same denormalisation the contractor's name and photo already
  // get, and for the same reason — but pointing the other way. "عروضي" lists a
  // contractor's offers with a `collectionGroup` query, which returns
  // application documents and nothing else; without these, rendering twenty
  // offers would mean twenty extra reads of twenty different parent requests,
  // every time the screen opened.
  //
  // Offers filed before this shipped carry none of it. The screen falls back to
  // the request's path — which it can always recover — rather than showing a
  // blank row, and tapping through still opens the real project.

  /// A short excerpt of the request's details.
  final String projectSummary;

  /// The city the request was posted in.
  final String projectLocation;

  /// The customer who posted the request.
  final String customerName;

  // ------------------------------------------------------------- site visit
  //
  // Kept on the offer rather than in a subcollection of its own, for the same
  // reason the quote is: the screens that need it — the customer's offer list
  // and the contractor's "عروضي" — already read this document, so a visit
  // costs zero extra reads and cannot get out of step with the offer it
  // belongs to. There is at most one live visit per (project, contractor),
  // which is what makes one set of fields enough.

  /// When the visit is (or is proposed) for, as an ISO-8601 string like every
  /// other timestamp in this app. Empty when no visit has been proposed.
  ///
  /// Mutable, like [status] and for the same reason: the cubit writes the
  /// server first and mirrors onto the object the list is already holding, so
  /// the card updates without re-reading every offer on the project.
  String visitAt;

  SiteVisitStatus visitStatus;

  /// Phone of whoever proposed the current [visitAt]. Empty on legacy offers.
  ///
  /// This is what decides which of the two sides is shown "بانتظار الرد" and
  /// which is shown the accept/decline pair — without it, both sides would be
  /// asked to confirm their own proposal.
  String visitProposedBy;

  /// The proposed or agreed moment, or `null` when there is no visit or the
  /// stored value will not parse.
  DateTime? get visitDateTime =>
      visitAt.isEmpty ? null : DateTime.tryParse(visitAt);

  bool get hasVisit =>
      visitStatus != SiteVisitStatus.none && visitDateTime != null;

  /// Whether the agreed visit is still ahead of [now].
  bool get visitIsUpcoming {
    final DateTime? at = visitDateTime;
    return at != null && at.isAfter(DateTime.now());
  }

  /// Whether [phone] is the side waiting on the *other* one to answer.
  bool awaitingReplyFrom(String phone) =>
      visitStatus == SiteVisitStatus.proposed &&
      visitProposedBy.isNotEmpty &&
      visitProposedBy != phone;

  bool get isPending => status == ServiceApplicationStatus.pending;
  bool get isApproved => status == ServiceApplicationStatus.approved;
  bool get isRejected => status == ServiceApplicationStatus.rejected;
  bool get isWithdrawn => status == ServiceApplicationStatus.withdrawn;

  /// Whether this offer is still something the customer could act on.
  ///
  /// The one predicate that decides whether an offer belongs in the price
  /// comparison, in the "الأقل سعرًا" badge, and in the customer's shortlist at
  /// all. A withdrawn or rejected offer is a historical record, and letting one
  /// set the floor of the range would have the customer negotiating against a
  /// price nobody is offering.
  bool get isLive =>
      status == ServiceApplicationStatus.pending ||
      status == ServiceApplicationStatus.approved;

  /// When the quoted price stops being held, or `null` for an open-ended offer
  /// (and for one whose [date] will not parse).
  DateTime? get validUntil {
    if (validDays <= 0) return null;
    final DateTime? filed = DateTime.tryParse(date);
    if (filed == null) return null;
    return filed.add(Duration(days: validDays));
  }

  /// Whether the held price has lapsed as of [now].
  ///
  /// Takes [now] rather than reading the clock itself, so the whole screen can
  /// be judged against one instant and so this is testable without waiting.
  bool isExpiredAt(DateTime now) {
    final DateTime? until = validUntil;
    if (until == null) return false;
    return now.isAfter(until);
  }

  /// Whether the customer can still act on this offer as of [now].
  ///
  /// The predicate that governs the price comparison, the "الأقل سعرًا" badge
  /// and the accept button. An expired offer is treated exactly like a
  /// withdrawn one: still visible, because the customer should see that a bid
  /// was made, but never setting the floor of a range they are about to
  /// negotiate against.
  bool isActionableAt(DateTime now) => isLive && !isExpiredAt(now);

  /// Whether the contractor may still take this offer back.
  ///
  /// Only while nobody has acted on it. Once the customer has accepted, walking
  /// away silently through a status flip is not the honest move — that is a
  /// conversation in the chat the acceptance opened.
  bool get canWithdraw => status == ServiceApplicationStatus.pending;

  /// Whether this offer carries a number the customer can compare.
  bool get hasPrice => price > 0;

  bool get hasDuration => durationDays > 0;

  /// Whether the contractor filled in any part of the quote at all.
  bool get hasQuote =>
      hasPrice || hasDuration || materials != QuoteMaterials.unspecified;

  /// The platform's 1% on this offer, or `0` when it carries no price.
  ///
  /// Shown to both sides once an offer is accepted, so the commission stops
  /// being a number the contractor has to remember to compute for themselves in
  /// a calculator on another screen.
  num get commission => hasPrice ? price * kMokawlonCommissionRate : 0;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'contractorPhone': contractorPhone,
        'contractorName': contractorName,
        'contractorImageUrl': contractorImageUrl,
        'message': message,
        'date': date,
        'status': status.name,
        'price': price,
        'durationDays': durationDays,
        'materials': materials.name,
        'validDays': validDays,
        'projectSummary': projectSummary,
        'projectLocation': projectLocation,
        'customerName': customerName,
        'visitAt': visitAt,
        'visitStatus': visitStatus.name,
        'visitProposedBy': visitProposedBy,
      };

  /// Tolerates missing and wrong-typed fields — one malformed application must
  /// never take down the whole list.
  ///
  /// The quote fields are clamped rather than trusted. They arrive from an
  /// unauthenticated client (this app has no Firebase Auth), and a negative or
  /// absurd price would otherwise flow straight into the sort order, the
  /// summary bar and the seeded payment plan.
  factory ServiceApplication.fromJson(Map<String, dynamic> json) {
    final num rawPrice = asNum(json['price']);
    final num rawDuration = asNum(json['durationDays']);

    return ServiceApplication(
      contractorPhone: asString(json['contractorPhone']),
      contractorName: asString(json['contractorName'], fallback: 'مقاول'),
      contractorImageUrl: asString(json['contractorImageUrl']),
      message: asString(json['message']),
      date: asString(json['date']),
      status: _statusFrom(json['status']),
      price: rawPrice <= 0 ? 0 : (rawPrice > kMaxQuotePrice ? kMaxQuotePrice : rawPrice),
      durationDays: rawDuration <= 0
          ? 0
          : (rawDuration > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : rawDuration.toInt()),
      materials: _materialsFrom(json['materials']),
      validDays: _validDays(asNum(json['validDays'])),
      projectSummary: asString(json['projectSummary']),
      projectLocation: asString(json['projectLocation']),
      customerName: asString(json['customerName']),
      visitAt: asString(json['visitAt']),
      visitStatus: _visitStatusFrom(json['visitStatus']),
      visitProposedBy: asString(json['visitProposedBy']),
    );
  }
}

/// Bounds a validity window. Negative or absurd values read as open-ended.
int _validDays(num raw) {
  if (raw <= 0) return 0;
  return raw > kMaxQuoteDurationDays
      ? kMaxQuoteDurationDays
      : raw.toInt();
}
