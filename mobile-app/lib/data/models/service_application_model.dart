// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../text_cut.dart';
import 'json_parsing.dart';
import 'offer_change_model.dart';
import 'schedule_round_model.dart';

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
/// forward under `firestore.rules`, so nothing could decrement it honestly.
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

/// Whether the quoted price includes Saudi VAT.
///
/// Three states, mirroring [QuoteMaterials] deliberately — same `.name`
/// persistence, same "legacy and unknown read as unspecified" rule. And
/// `unspecified` is the honest reading of every offer already in production:
/// the contractor did not say, and inventing an answer for them would change
/// what their number means.
///
/// The app shows none of it (the owner, 18 Nov 2026: every tax mention removed from the app). The field is still
/// read from the wire and sent back unchanged on an edit, so an offer stored before keeps its value; offers are
/// compared on [ServiceApplication.price] alone.
enum QuoteVat {
  unspecified,
  excluded,
  included;
}

QuoteVat _vatFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final QuoteVat vat in QuoteVat.values) {
    if (vat.name == raw) return vat;
  }
  return QuoteVat.unspecified;
}

/// How many milestones a contractor may propose with one offer.
///
/// Twelve. A bid broken into more than that is a schedule, not a bid, and the
/// plan it becomes caps at thirty anyway — the customer can add to it once the
/// work is theirs.
const int kMaxProposedStages = 12;

/// One milestone a contractor is offering to do the work in.
///
/// The other way to bid. A lump sum answers «كم؟» and nothing else; a customer
/// comparing two lump sums for a villa is comparing two guesses about what is
/// included. A staged bid answers «كم، ومتى، وعلى ماذا» — and it is the same
/// shape the payment plan takes after the handshake, so an accepted staged
/// offer seeds `plan/agreement` directly instead of the customer retyping a
/// schedule the contractor already wrote.
///
/// Stored as a list inside the offer document, not a subcollection: an offer is
/// read on the customer's busiest screen and a subcollection would cost a read
/// per milestone per offer. The API bounds the list and each field
/// (`PROPOSED_STAGES_IN`, quote-schema.ts); every field here is still typed and
/// clamped in [fromJson].
class ProposedStage {
  ProposedStage({
    required this.id,
    required this.title,
    this.amount = 0,
    this.durationDays = 0,
    this.note = '',
    this.endsOn = '',
  });

  /// Stable, so the plan seeded from this keeps its identity if the contractor
  /// reorders a later revision.
  final String id;

  final String title;

  /// Saudi riyals for this milestone. `0` means the contractor did not price
  /// this one separately — the same first-class "unstated" the offer's own
  /// price uses, never "free".
  final num amount;

  /// Working days for this milestone alone. `0` means unstated.
  final int durationDays;

  /// What this milestone covers, in the contractor's words. This is the field
  /// that makes two staged bids comparable: «الأساسات» against «الأساسات» tells
  /// the customer nothing, and «حفر وصب قواعد ورقاب أعمدة» tells them what they
  /// are paying for.
  final String note;

  static const int maxNoteLength = 280;

  /// The day this milestone ends (YYYY-MM-DD, a Riyadh calendar day), or '' when it has none: a milestone of an offer
  /// filed before the period (0501), whose days are [durationDays]. The owner, 20 Nov 2026: «the milestones should be
  /// the name the price and the end date». It starts the day after the one before it ends, the first on the offer's start.
  final String endsOn;

  /// A milestone's name, at most: the API's and the column's limit (0040, `title` 1–120).
  static const int maxTitleLength = 120;

  bool get hasEnd => endsOn.isNotEmpty;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'title': title,
        'amount': amount,
        'durationDays': durationDays,
        'note': note,
        'endsOn': endsOn,
      };

  factory ProposedStage.fromJson(Map<dynamic, dynamic> json) {
    final num rawAmount = asNum(json['amount']);
    final num rawDays = asNum(json['durationDays']);
    return ProposedStage(
      id: asNonEmptyString(json['id'], fallback: asString(json['title'])),
      title: asNonEmptyString(json['title'], fallback: 'مرحلة'),
      amount: rawAmount <= 0
          ? 0
          : (rawAmount > kMaxQuotePrice ? kMaxQuotePrice : rawAmount),
      durationDays: rawDays <= 0
          ? 0
          : (rawDays > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : rawDays.toInt()),
      note: clampRoundNote(asString(json['note'])),
      endsOn: quoteDay(json['endsOn']),
    );
  }
}

/// A calendar day as the API writes one (YYYY-MM-DD, a real day), or '' for anything else: null, a moment, a typo.
String quoteDay(Object? v) {
  if (v is! String || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v)) return '';
  final DateTime? d = DateTime.tryParse('${v}T00:00:00Z');
  if (d == null) return '';
  final String back = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  return back == v ? v : '';
}

/// How an offer is priced (0501; the owner, 20 Nov 2026: «two types to decide the price total or parts»): a typed total the
/// lines explain («سعر إجمالي»), or the sum of its own lines («سعر بالبنود»).
enum QuotePriceMode { total, parts }

/// One of the offer's own price lines (0501): a name of the contractor's choosing and its amount. Seen by the project's
/// customer and the contractor only (`quote_price_lines`' row policies), never by a rival.
class QuotePriceLine {
  const QuotePriceLine({required this.label, required this.amount, this.legacy = false});

  final String label;

  /// Saudi riyals, above zero once it is sent.
  final num amount;

  /// A line READ from the old four-way `cost_*` columns of an offer with no line rows (0513's `priceLines[].legacy`): drawn
  /// read only, and nothing is ever sent for it — the server ignores `lineLabels` and `lineAmounts` for such an offer, so a
  /// sheet that sent one would loop on `lines_changed`. A real line is never legacy. Not part of [toJson]: that is the shape
  /// the offer sheet SENDS, and the API's body refuses a key it does not know.
  final bool legacy;

  /// A line's name, at most: the API's limit (PRICE_LINES_IN, 60).
  static const int maxLabelLength = 60;

  Map<String, dynamic> toJson() => <String, dynamic>{'label': label, 'amount': amount};

  factory QuotePriceLine.fromJson(Map<dynamic, dynamic> json) {
    final num raw = asNum(json['amount']);
    return QuotePriceLine(
      label: asString(json['label']),
      amount: raw <= 0 ? 0 : (raw > kMaxQuotePrice ? kMaxQuotePrice : raw),
      legacy: json['legacy'] == true,
    );
  }
}

/// The most price lines an offer carries: the API's (0501, `too_many_lines`).
const int kMaxPriceLines = 20;

/// The most steps one offer's `changes` carries: twenty details steps, TWO «حدد السعر» (an offer re-filed to no price or no period by an
/// older build is given what it lacks once more; 0515) and the one re-split (the ordinal CHECK is 1..23). A list longer than that came from a
/// server this build does not know, and is cut rather than drawn.
const int kMaxOfferChanges = 23;

/// A warranty line's length, at most: the API's and the column's (0501, 120 code points).
const int kMaxWarrantyLength = 120;

/// How many rounds one negotiation may run to: twenty (0489; the owner, 18 Nov 2026, «… and so on till one agrees», with
/// twenty as the bound picked for it). The round door refuses a twenty-first round of ANY kind (`rounds_full`), an
/// acceptance or a refusal included, so at twenty nothing more is offered.
const int kMaxQuoteRounds = 20;

/// How many COUNTERS the talk may carry: nineteen (0512). The twentieth round can only be an ANSWER — an acceptance or a
/// refusal — because a counter there would leave the other side nothing to do with it (an answer needs a counter, and the
/// twenty-first round is refused whatever it is). So «سعر جديد», «سعر مقابل» and «سعر آخر» are offered while fewer than
/// nineteen rounds are filed, and the answers while fewer than twenty are ([ServiceApplication.canCounter],
/// [ServiceApplication.canAnswer]).
const int kMaxCounters = 19;

/// Who moved.
enum RoundBy { customer, contractor }

/// What the move was.
///
/// Deliberately NOT a status: a round never touches
/// [ServiceApplication.status]. That kept the never-self-approve clause in
/// `firestore.rules` exactly as written — the clause that makes an approved
/// application, and therefore the hire record, and therefore the right to write
/// a review, mean something.
///
/// So a contractor "accepting" the customer's number is them re-filing their
/// own offer at that price, still `pending`, with an [accepted] round attached;
/// the customer accepting is the existing approval batch, untouched.
enum RoundKind { counter, accepted, declined }

/// One move in a negotiation.
///
/// Stored as a list inside the offer document rather than as a subcollection,
/// for the same reason the retired payment plan's stages were: a subcollection would cost one
/// billed read per round, on every offer, on the customer's busiest screen.
/// Eight short maps was nowhere near Firestore's 1 MB ceiling.
///
/// `firestore.rules` could bound the list's LENGTH and nothing else — it could
/// not look inside an element — so everything below is enforced here, on read
/// and on write; the API's rounds door checks each round's price and duration
/// too (request-routes.ts).
class QuoteRound {
  QuoteRound({
    required this.by,
    required this.kind,
    required this.at,
    this.price = 0,
    this.durationDays = 0,
    this.note = '',
  });

  static const int maxNoteLength = 280;

  final RoundBy by;
  final RoundKind kind;

  /// The number proposed in this round. `0` means the round moved something
  /// else — a duration, or nothing but a sentence.
  final num price;

  /// `0` means unchanged.
  final int durationDays;

  /// What was said when the number moved. Truncated on read AND write, exactly
  /// as the retired payment plan's stage note was, because the rules cannot do it.
  final String note;

  /// ISO-ish timestamp string, as every other date in this app.
  final String at;

  bool get hasPrice => price > 0;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'by': by.name,
        'kind': kind.name,
        'price': price,
        'durationDays': durationDays,
        'note': note,
        'at': at,
      };

  factory QuoteRound.fromJson(Map<dynamic, dynamic> json) {
    final num rawPrice = asNum(json['price']);
    final num rawDuration = asNum(json['durationDays']);
    return QuoteRound(
      by: _roundByFrom(json['by']),
      kind: _roundKindFrom(json['kind']),
      price: rawPrice <= 0
          ? 0
          : (rawPrice > kMaxQuotePrice ? kMaxQuotePrice : rawPrice),
      durationDays: rawDuration <= 0
          ? 0
          : (rawDuration > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : rawDuration.toInt()),
      note: clampRoundNote(asString(json['note'])),
      at: asString(json['at']),
    );
  }
}

/// Bounds a note to [QuoteRound.maxNoteLength], collapsing whitespace.
///
/// Counted in CODE POINTS, as the round door counts it (0489's `round_note_long`, Ajv's `maxLength`): cut in UTF-16 units,
/// a message of 280 that carried an emoji lost its last letter on the way out.
String clampRoundNote(String raw) {
  final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
  return cutTextToCodePoints(trimmed, QuoteRound.maxNoteLength);
}

RoundBy _roundByFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final RoundBy v in RoundBy.values) {
    if (v.name == raw) return v;
  }
  // An unknown side reads as the contractor: the customer's moves are the ones
  // that can close a negotiation, and guessing in that direction would be the
  // expensive guess.
  return RoundBy.contractor;
}

RoundKind _roundKindFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final RoundKind v in RoundKind.values) {
    if (v.name == raw) return v;
  }
  return RoundKind.counter;
}

/// Where the negotiation stands. Persisted by `.name`, unknown reads as [none].
enum NegotiationStatus { none, countered, agreed, declined }

NegotiationStatus _negotiationFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final NegotiationStatus v in NegotiationStatus.values) {
    if (v.name == raw) return v;
  }
  return NegotiationStatus.none;
}

/// The Saudi standard rate. A ceiling here rather than a constant on the model,
/// because the stored `vatRate` is what the contractor typed and this bounds it.
const num kMaxVatRate = 15;

QuoteMaterials _materialsFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final QuoteMaterials materials in QuoteMaterials.values) {
    if (materials.name == raw) return materials;
  }
  return QuoteMaterials.unspecified;
}

/// [amounts] added up in whole halalas and divided once: 1000.20 + 2000.40 in doubles is 3000.6000000000004, which is not the 3000.60 the
/// offer's price says, so a total compared with a price (or drawn under the rows it adds up) is added this way (offrw MONEY B4, the way
/// the milestones page's sum line is added). A whole amount adds to the same whole amount.
num sumOfAmounts(Iterable<num> amounts) {
  int halalas = 0;
  for (final num a in amounts) {
    halalas += (a * 100).round();
  }
  return halalas / 100;
}

/// Whether [a] and [b] are within one riyal of each other (one riyal apart still counts), compared in whole halalas (offrw A2, B4 review F2):
/// `(a - b).abs() <= 1` on doubles says «differs» for 2.18 and 1.18 (they are 1.0000000000000002 apart) and for 4095.60 and 4096.60, though both
/// pairs are exactly one riyal apart. Every «within one riyal» the offer card says goes through here, so the one-riyal tolerance (a display
/// decision, not an enforced one) is the same rule in every place and exact at every size.
bool amountsWithinOneRiyal(num a, num b) => ((a * 100).round() - (b * 100).round()).abs() <= 100;

/// The platform's 1% of the value of a deal. Nothing charges it, states it or draws it since 9 Dec 2026: the owner
/// removed the commission from the terms and from the app «till we have a plan for the payment» (legal issue 13).
/// It is kept, with [ServiceApplication.commission] and its tests, for the day a payment plan brings it back.
///
/// Lives here, beside the only number in the app that *is* a deal value, so the
/// rate is defined once instead of being retyped as a bare `0.01` wherever it
/// is needed.
const double kMokawlonCommissionRate = 0.01;

/// Ceilings on what a contractor may quote. Enforced here, in the apply form,
/// and again by the API (D13, request-routes.ts) — a price is the one field on this document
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
/// reads every time the customer opens the list.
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
    this.costLabour = 0,
    this.costMaterials = 0,
    this.costEquipment = 0,
    this.costOther = 0,
    this.vat = QuoteVat.unspecified,
    this.vatRate = 0,
    List<QuoteRound>? rounds,
    this.negotiation = NegotiationStatus.none,
    List<ProposedStage>? proposedStages,
    this.apiId = '',
    this.contractorId = '',
    this.visitProposedByMe,
    this.contractorRating,
    this.contractorRatingCount = 0,
    this.contractorFair,
    this.lostToHire = false,
    this.closedByBlock = false,
    this.cancelledByModerator = false,
    this.filedPrice = 0,
    this.filedDurationDays = 0,
    this.priceMode = QuotePriceMode.total,
    this.startsOn = '',
    this.endsOn = '',
    List<QuotePriceLine>? priceLines,
    this.warranty = '',
    List<OfferChange>? changes,
    List<ScheduleRound>? schedule,
    this.unreadSchedule = 0,
  })  : priceLines = <QuotePriceLine>[...(priceLines ?? const <QuotePriceLine>[]).take(kMaxPriceLines)],
        changes = <OfferChange>[...(changes ?? const <OfferChange>[]).take(kMaxOfferChanges)],
        schedule = <ScheduleRound>[...(schedule ?? const <ScheduleRound>[]).take(kMaxScheduleRows)],
        proposedStages = <ProposedStage>[
          ...(proposedStages ?? const <ProposedStage>[])
              .take(kMaxProposedStages),
        ],
        rounds = <QuoteRound>[
          ...(rounds ?? const <QuoteRound>[]).take(kMaxQuoteRounds),
        ];

  final String contractorPhone;
  final String contractorName;
  final String contractorImageUrl;

  /// The quote's own address on the API (H5-1b-3) — what D16 decides it by. Read by `fromJson`,
  /// never written by [toJson].
  final String apiId;

  /// The contractor's account on the API, where a quote carries no phone. Read by `fromJson`,
  /// never written by [toJson].
  final String contractorId;

  /// The contractor's stars as their card draws them (the server's `overall`, 0456): one to five, one decimal, or null
  /// with no rating yet, which the offer card calls «جديد», never 0.0. The offers page draws them on each offer (the
  /// owner, 17 Nov 2026: design C). Read by `fromJson`, never written by [toJson].
  final double? contractorRating;

  /// How many ratings [contractorRating] is made of; 0 with none.
  final int contractorRatingCount;

  /// The order «الأفضل تقييمًا» sorts by: the board's own fair score (`rating_fair`, the Bayesian average of the
  /// overall), so twenty ratings at 4.9 come before five at 5.0. Null with no rating: such an offer sorts after every
  /// rated one. Never drawn. Read by `fromJson`, never written by [toJson].
  final double? contractorFair;

  /// Whether a hire of ANOTHER quote turned this one out (0479's `lost_to_hire_at`, the API's `lostToHire`; the owner, 17 Nov
  /// 2026, first-hand: «all the other offer states gets a notification as refused or better status (not picked)»): such a quote
  /// is «لم يُختر», where one the customer refused alone is «مرفوض». Asked through [notPicked], which holds it to a rejected
  /// quote. Mutable with [status]: the cubit marks the rivals of a hire it just made. Read by `fromJson`, never written by
  /// [toJson].
  bool lostToHire;

  /// Whether this quote was not picked: rejected by a hire of another one, not refused on its own.
  bool get notPicked => isRejected && lostToHire;

  /// Whether the customer's BLOCK ended this offer (BL1's `closed_by_block_at`, the API's `closedByBlock`; offrw's block plan, the owner's rule 2 of
  /// 27 Nov 2026: a block ends the blocked contractor's waiting offers and tells both): the offer is `rejected` and closed for good, and an unblock brings nothing
  /// back. A boolean or nothing: anything else, and a server before BL1, is an offer no block ended. Asked through [blockClosed], which holds it
  /// to a rejected offer. Read by `fromJson`, never written by [toJson].
  final bool closedByBlock;

  /// Whether a block ended this offer: rejected by the customer's block, not refused on its own and not turned out by a hire of another.
  bool get blockClosed => isRejected && closedByBlock;

  /// Whether a MODERATOR's takedown of the project ended this offer (modcancel plan v2.4's `applications.cancelled_by_moderator_at`, the API's
  /// `cancelledByModerator`): a pending offer is `rejected` with the mark, and the hired one stays `approved` with it, both closed for good and
  /// neither changing again. A boolean or nothing: anything else, and a server before the mark, is an offer no moderator's cancel ended, so the
  /// offer is drawn as it is today. Asked through [modCancelled], which holds it to the two states the server's own CHECK allows. Read by `fromJson`,
  /// never written by [toJson].
  final bool cancelledByModerator;

  /// Whether a moderator's cancel of the project ended this offer: the mark on a rejected or an approved offer, and never on a pending, a
  /// withdrawn or a block-closed one (the server's three marks exclude one another, and a flag on a status it cannot hold is read as no flag).
  bool get modCancelled => cancelledByModerator && !blockClosed && !lostToHire && (isRejected || isApproved);

  /// The price and days the offer was FILED at, before any round moved them, where the server says so (`filedPrice`,
  /// `filedDurationDays`); 0 where it does not. Today's server (0489) keeps only the price that stands, so a talk that
  /// moved it has lost the first one: the card then strikes nothing rather than a wrong number ([offeredTerms]). Read by
  /// `fromJson`, never written by [toJson].
  final num filedPrice;
  final int filedDurationDays;

  /// How the price is set (0501): a typed total its [priceLines] explain, or their sum.
  final QuotePriceMode priceMode;

  /// When the work runs (0501): two Riyadh calendar days (YYYY-MM-DD), both or neither; '' and '' for an offer whose
  /// period waits for the visit, and for one filed before the period, whose length is [durationDays] alone.
  final String startsOn;
  final String endsOn;

  /// The offer's own price lines (0501), in their order; an older offer's four cost lines read as lines by the server.
  final List<QuotePriceLine> priceLines;

  /// «الضمان» (0501; the owner, 21 Nov 2026: «3-yes»): one line of what is guaranteed and for how long, or ''.
  final String warranty;

  bool get hasPeriod => startsOn.isNotEmpty && endsOn.isNotEmpty;

  /// The offer's own terms as filed, or null where nobody can say any more: the server's [filedPrice] when it sent one,
  /// else the price that stands while no round has moved it — the contractor's own new price, or any price agreed, moves
  /// it (0489's `application_round`); the customer's price does not.
  ({num price, int days})? get offeredTerms {
    if (filedPrice > 0) return (price: filedPrice, days: filedDurationDays);
    final bool moved = rounds.any((QuoteRound r) =>
        r.kind == RoundKind.accepted || (r.kind == RoundKind.counter && r.by == RoundBy.contractor));
    return moved ? null : (price: price, days: durationDays);
  }

  /// Whether the contractor has a rating to draw and to rank by.
  bool get contractorRated => contractorRating != null && contractorRatingCount > 0;

  /// This quote's key in a list — the API's address when it has one, else the contractor's phone,
  /// as Firestore addressed a quote. What a page marks "busy" by (H5-1d): every quote from the API carries
  /// the same empty phone, so a mark by phone would mark them all.
  String get quoteKey => apiId.isNotEmpty ? 'api:$apiId' : contractorPhone;

  /// Whether [other] is this same quote: by the API's address when either carries one, else by the
  /// contractor's phone, as Firestore addressed a quote. A quote from the API carries no phone, so comparing
  /// phones would call every API quote the same one.
  bool isSameQuoteAs(ServiceApplication other) => apiId.isNotEmpty || other.apiId.isNotEmpty
      ? apiId == other.apiId
      : contractorPhone == other.contractorPhone;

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
  ///
  /// Mutable: a price talk moves it (0489's `application_round`: the contractor's own new price, or any price agreed), and
  /// the cubit mirrors the round onto it once the server took it.
  num price;

  /// Working days the contractor expects to need. `0` means unstated. Moved by a price talk as [price] is.
  int durationDays;

  /// The quote, broken into the four lines a customer can actually argue with.
  ///
  /// Four named numbers rather than a list, and the reason was the rules:
  /// `firestore.rules` could not iterate a list, so a list of lines would have
  /// been unvalidatable at the boundary, while four fields were bounded by the
  /// `isNumberInRange` helper that already existed. The categories are a closed
  /// set — anything else is `costOther`.
  ///
  /// **Advisory, not authoritative.** [price] remains the number the customer
  /// compares, sorts by and is billed commission on; these explain it. The form
  /// derives [price] from them as the contractor types, which is why they
  /// normally agree, but a contractor may override the total and a legacy offer
  /// has none of this at all. Where they disagree, [breakdownMatchesPrice] is
  /// false and the card says so rather than silently preferring one.
  ///
  /// `0` means "not broken out", never "free". An offer filed in the sheet of 0501 has its own [priceLines] instead, and
  /// these are 0; the cards draw either through [shownPriceLines].
  final num costLabour;
  final num costMaterials;
  final num costEquipment;
  final num costOther;

  /// Whether [price] includes VAT. See [QuoteVat].
  final QuoteVat vat;

  /// The rate stored on the offer, 0–[kMaxVatRate]: read and sent back as it came, never shown.
  final num vatRate;

  /// The negotiation, oldest first.
  ///
  /// Empty on every offer written before this shipped, and on every offer
  /// nobody haggled over — which is most of them.
  final List<QuoteRound> rounds;

  /// The offer's other steps, oldest first (B4a, 0513): «حدد السعر», «تحديث التفاصيل» and the one re-split. NOT rounds of the
  /// price talk — they never spend its twenty and never decide whose turn it is ([awaitingRoundFrom] reads [rounds] alone) —
  /// so an old build that does not know them still reads the talk right. Empty on an offer nobody changed, and on one read
  /// from a server before 0513. The cubit mirrors a step the server took. The ordinals skip (a void step is hidden and
  /// keeps its number): key on [OfferChange.ordinal], never on a position.
  final List<OfferChange> changes;

  /// The offer's schedule talk, oldest first (B4b, 0514's `schedule_rounds`): each side's «موعد جديد» proposals and the answers, at most ten.
  /// Independent of [rounds] (the price talk) and of [changes]: it never decides whose price turn it is. Empty on an offer nobody proposed a
  /// schedule for, and on one read from a server before 0514. The cubit mirrors the rows a door answered. The state and the doors are
  /// `schedule_talk.dart`'s (`ScheduleTalkOf`).
  final List<ScheduleRound> schedule;

  /// Rows the wire carried that this build cannot draw (a kind or side it does not know): not in [schedule], but counted by [scheduleRead],
  /// because the door compares `seenRounds` with every row it holds.
  final int unreadSchedule;

  /// How many rows of the schedule talk the page has read: what the door's `seenRounds` is (another number under its lock is `schedule_moved`).
  int get scheduleRead => schedule.length + unreadSchedule;

  /// Where the haggling stands, denormalised so a card can say so without
  /// walking [rounds]. Mutable: the cubit mirrors a round the server took.
  NegotiationStatus negotiation;

  /// The milestones this offer proposes doing the work in, or empty for a lump
  /// sum. See [ProposedStage].
  final List<ProposedStage> proposedStages;

  /// Whether [price] covers materials. See [QuoteMaterials].
  final QuoteMaterials materials;

  /// How many days the quoted price is held for, from [date]. `0` = open-ended.
  ///
  /// This is not bureaucracy, it is the material reality of the trade this app
  /// serves. The Saudi Contractors Authority put
  /// rebar up **24.9%–28.5% between January and May 2026** (the figure the
  /// app's removed building-cost estimator carried), and steel and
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

  /// Whether the VIEWER proposed the current visit, as the API answers it (`proposedByMe`,
  /// H5-1d) — relative to whoever read it, so no account id is needed to ask. `null` when it was
  /// not answered; a Firestore document carried the proposer's phone in [visitProposedBy] instead. Mutable with the
  /// other visit fields: the cubit mirrors a proposal it just made.
  bool? visitProposedByMe;

  /// Whether the visit on the table is [myPhone]'s own proposal: the server's answer where it gave
  /// one, else the phone comparison a Firestore document allowed. The one question both the card and
  /// [awaitingReplyFrom] ask, so they cannot disagree.
  bool visitIsMine(String myPhone) =>
      visitProposedByMe ?? (visitProposedBy.isNotEmpty && visitProposedBy == myPhone);

  /// The proposed or agreed moment, or `null` when there is no visit or the
  /// stored value will not parse. An INSTANT (the API's is UTC): drawn on
  /// Riyadh's clock by `formatVisitMoment`, never by reading its fields.
  DateTime? get visitDateTime =>
      visitAt.isEmpty ? null : DateTime.tryParse(visitAt);

  bool get hasVisit =>
      visitStatus != SiteVisitStatus.none && visitDateTime != null;

  /// Whether the agreed visit is still ahead of [now].
  bool get visitIsUpcoming {
    final DateTime? at = visitDateTime;
    return at != null && at.isAfter(DateTime.now());
  }

  /// Whether a reply to the proposed visit is owed by [phone] — the other side proposed it.
  bool awaitingReplyFrom(String phone) =>
      visitStatus == SiteVisitStatus.proposed &&
      (visitProposedByMe != null || visitProposedBy.isNotEmpty) &&
      !visitIsMine(phone);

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

  /// Whether the customer can still act on this offer as of [now]: while it is live (pending or
  /// accepted). An offer never expires (the owner, 16 Nov 2026, first-hand: «the offer should never
  /// expire»): the «السعر ساري لمدة» it once carried is no longer asked, and one an older version sent
  /// is not read as a deadline, so an offer on the table today can be accepted today however old it is.
  ///
  /// The predicate that governs the price comparison, the "الأقل سعرًا" badge and the accept button.
  /// [now] stays so the whole screen is still judged against one instant if a rule of time comes back.
  bool isActionableAt(DateTime now) => isLive;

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

  /// Whether this offer is broken into milestones rather than a lump sum.
  bool get isStaged => proposedStages.isNotEmpty;

  /// The milestones added up, in whole halalas ([sumOfAmounts]). `0` when none carry a figure.
  num get stagedTotal => sumOfAmounts(proposedStages.map((ProposedStage s) => s.amount));

  /// The longest the staged work runs, when every milestone named a duration.
  int get stagedDurationDays =>
      proposedStages.fold<int>(0, (int n, ProposedStage s) => n + s.durationDays);

  /// Whether the milestones add up to the stated total, within one riyal.
  /// Said on the card, never enforced — the same call the cost breakdown makes.
  bool get stagedMatchesPrice =>
      !isStaged || !hasPrice || amountsWithinOneRiyal(stagedTotal, price);

  /// The last move, or null when nobody has haggled.
  QuoteRound? get latestRound => rounds.isEmpty ? null : rounds.last;

  bool get hasNegotiation => rounds.isNotEmpty;

  /// Whether the offer is still open to haggling: PENDING, and nothing else.
  ///
  /// Firebase let a rejected offer keep negotiating; the round door (D15,
  /// 0262's `application_round`) refuses every round on a quote that is not
  /// pending, «the negotiation closed when the quote was rejected». There a
  /// rejected quote is re-filed first (D13, back to pending) and negotiates
  /// after. Counted open here, a rejected quote drew «أوافق…», «لا أستطيع» and
  /// «ردّ على السعر», and the door refused each press (rev11's FR17 T-a on the
  /// site; the site's fix is the same: open = pending).
  bool get _negotiable => status == ServiceApplicationStatus.pending;

  /// Whether the price is agreed: the latest round is an acceptance. An agreement ends the talk (0489, `round_agreed`): the
  /// agreed price stands until the customer hires on it or refuses the offer.
  bool get isAgreed => latestRound?.kind == RoundKind.accepted;

  /// The customer refused the price that stands (offrw B2, LD-1; DECISIONS B1): the latest round is the customer's refusal of the
  /// contractor's counter, and the number does not move on a refusal (0512, H2), so the contractor's price is still the offer's.
  /// The card says «السعر الحالي X (رفضته)» and the hire asks to confirm, naming it: the customer must never discover afterwards
  /// that «قبول» was at the price they had turned down.
  bool get customerRefusedStandingPrice {
    if (!_negotiable || !hasPrice || rounds.length < 2) return false;
    final QuoteRound last = rounds.last;
    final QuoteRound before = rounds[rounds.length - 2];
    return last.kind == RoundKind.declined &&
        last.by == RoundBy.customer &&
        before.kind == RoundKind.counter &&
        before.by == RoundBy.contractor &&
        before.price == price;
  }

  /// Whether the milestones carry amounts, so a price the contractor proposes or anyone agrees must be met by them (0489,
  /// `stages_mismatch`: the door asks only when they sum above zero).
  bool get stagesPriced => isStaged && stagedTotal > 0;

  /// Whether another COUNTER may be filed at all: pending, under nineteen rounds ([kMaxCounters]), not agreed, and the offer
  /// carries a price. An offer sent without one («السعر بعد المعاينة») has nothing to counter until the contractor's «حدد السعر»
  /// gives it one (`price_not_set`, the owner's Q13: no price from the customer first).
  ///
  /// This is the gate of «سعر جديد», «سعر مقابل» and «سعر آخر» ONLY. An answer — «قبول» or «رفض» — is [canAnswer]: the twentieth
  /// round can still be one, and a waiting counter on a priceless offer, filed before the rule, can still be answered.
  bool get canCounter => rounds.length < kMaxCounters && _negotiable && !isAgreed && hasPrice;

  /// Whether the latest counter may still be ANSWERED (accepted or refused): pending, the latest round is a counter, and fewer
  /// than twenty rounds are filed — the twentieth round can be an answer, never a counter (0512, [kMaxCounters]). NOT gated on
  /// the offer having a price: a counter that waits on a priceless offer (filed before `price_not_set`) is still answerable.
  /// Which SIDE may answer is [awaitingRoundFrom]'s.
  bool get canAnswer => _negotiable && rounds.length < kMaxQuoteRounds && latestRound?.kind == RoundKind.counter;

  /// Whether no move remains in the price talk: a pending, priced offer, not agreed, on which nobody may counter ([canCounter]
  /// is false: nineteen rounds are filed) and nothing waits to be answered ([canAnswer] is false). Reached with the nineteenth
  /// round a refusal, or the twentieth round whatever it was. An agreed talk is not «over»: it ended in an agreement
  /// ([isAgreed]); an offer with no price has not started; a closed offer is told by its outcome step, not by the talk.
  bool get isTalkOver => _negotiable && hasPrice && !isAgreed && !canCounter && !canAnswer;

  /// Whether [side] may file the next counter: only when nobody owes a reply,
  /// or it is [side] that owes one. The side that countered last waits for the
  /// other's answer; offered regardless, the customer filed two counters in a
  /// row and the round door took both (rev22, API-ONLY O-3).
  bool canCounterAs(RoundBy side) {
    final RoundBy? owed = awaitingRoundFrom;
    return canCounter && (owed == null || owed == side);
  }

  /// Whose move it is, or null when nobody owes one.
  ///
  /// The other side always owes the reply to a `counter`; an `accepted` or
  /// `declined` round ends the exchange, and so does the offer leaving the
  /// open states — an approved quote no longer waits on anybody (O-3).
  RoundBy? get awaitingRoundFrom {
    if (!_negotiable) return null;
    final QuoteRound? last = latestRound;
    if (last == null || last.kind != RoundKind.counter) return null;
    return last.by == RoundBy.customer ? RoundBy.contractor : RoundBy.customer;
  }

  /// The number on the table: the latest counter that named one, or the offer's
  /// own price. This is what an acceptance is accepting.
  num get standingPrice {
    for (final QuoteRound round in rounds.reversed) {
      if (round.hasPrice) return round.price;
    }
    return price;
  }

  /// The lines a card lists (plan §4, §5): the offer's own [priceLines] (0501), or, for an offer filed before them that
  /// reached the app without them, its four cost lines in the old form's words, as the server reads them (core's
  /// `priceLinesOf`). A line of zero is left out: it means "not broken out", never "free".
  List<QuotePriceLine> get shownPriceLines => <QuotePriceLine>[
        if (priceLines.isNotEmpty)
          ...priceLines.where((QuotePriceLine l) => l.amount > 0)
        else
          for (final (String, num) l in <(String, num)>[
            ('المصنعية', costLabour),
            ('المواد', costMaterials),
            ('المعدات', costEquipment),
            ('أخرى', costOther),
          ])
            if (l.$2 > 0) QuotePriceLine(label: l.$1, amount: l.$2),
      ];

  /// The lines, summed in whole halalas ([sumOfAmounts]). `0` when none were given.
  num get breakdownTotal => sumOfAmounts(shownPriceLines.map((QuotePriceLine l) => l.amount));

  /// Whether the contractor broke the price down at all.
  bool get hasBreakdown => breakdownTotal > 0;

  /// Whether the lines are the split of the price that STANDS, within one riyal: they sum to it. A contractor's own new price
  /// re-splits the parts to it in the same call (0512), so a new offer's lines always do; an older offer's, or one a talk never
  /// re-split, do not.
  bool get _linesMakeThePrice => hasBreakdown && hasPrice && amountsWithinOneRiyal(breakdownTotal, price);

  /// Whether the lines still explain the price AS SENT and not the one that stands (offrw B2, M-6; 0501's `filedPrice` beside
  /// the price that stands): a talk moved the price and the lines were not re-split to it, so the cards say «تفصيل السعر كما
  /// أُرسل» (plan §6). Where the lines sum to the price that stands — re-split by a round, or a talk that landed on their very
  /// sum — they are the current split, and nothing is «as sent»: no wrong header, no false amber warning.
  bool get priceMovedSinceSent => filedPrice > 0 && hasPrice && filedPrice != price && !_linesMakeThePrice;

  /// The price the lines explain: the price as sent where they are still its split ([priceMovedSinceSent]), else the price that
  /// stands.
  num get linesPrice => priceMovedSinceSent ? filedPrice : price;

  /// Whether the lines add up to the price they were sent for, within one riyal.
  ///
  /// «سعر إجمالي» lets the lines differ from a typed total: the sheet asks («مجموع البنود لا يساوي المبلغ المعلن», «إرسال
  /// كما هو») and the server takes it (0501), so the card says it rather than silently preferring one. «سعر بالبنود» is
  /// their sum by the door's own rule. Rounding is real, so this is a tolerance rather than an equality, and a *display*
  /// decision.
  bool get breakdownMatchesPrice =>
      !hasBreakdown || linesPrice <= 0 || amountsWithinOneRiyal(breakdownTotal, linesPrice);

  /// The platform's 1% on this offer, to the halala, or `0` when it carries no price.
  ///
  /// Drawn nowhere since 9 Dec 2026 (see [kMokawlonCommissionRate]); until then it was shown to both sides once an
  /// offer was accepted.
  ///
  /// It is drawn exact (the owner, 6 Dec 2026: «1-a»): 1,050 riyals is «10.50 ريال», not «11». The price is read in whole halalas first
  /// (`(price * 100).round()`, the way [sumOfAmounts] and [amountsWithinOneRiyal] read a stored amount), and 1% of THAT is rounded to the
  /// nearest halala, half up, HERE: a halala is the smallest unit of money, so this is the one place a figure with more digits than money
  /// has is cut (1,234.56 is 12.3456, so 12.35), and every reader draws what it is given through `priceLabelOf`. The product is exact at
  /// a half (`0.01` as a double sits a hair above 0.01, so a product that is half a halala is never rounded below it: checked against
  /// integer half-up over every price up to 3,000,000 riyals and every half-halala up to the 100,000,000 ceiling), so 14.50 is 0.145,
  /// 15 halalas, «0.15 ريال» (a product left on doubles reads 0.14).
  num get commission => hasPrice ? ((price * 100).round() * kMokawlonCommissionRate).round() / 100 : 0;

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
        'costLabour': costLabour,
        'costMaterials': costMaterials,
        'costEquipment': costEquipment,
        'costOther': costOther,
        'vat': vat.name,
        'vatRate': vatRate,
        'rounds': <Map<String, dynamic>>[
          for (final QuoteRound round in rounds) round.toJson(),
        ],
        'negotiation': negotiation.name,
        'proposedStages': <Map<String, dynamic>>[
          for (final ProposedStage s in proposedStages) s.toJson(),
        ],
        'priceMode': priceMode.name,
        'startsOn': startsOn,
        'endsOn': endsOn,
        'priceLines': <Map<String, dynamic>>[
          for (final QuotePriceLine l in priceLines) <String, dynamic>{...l.toJson(), if (l.legacy) 'legacy': true},
        ],
        'warranty': warranty,
        'changes': <Map<String, dynamic>>[
          for (final OfferChange c in changes) c.toJson(),
        ],
        'schedule': <Map<String, dynamic>>[
          for (final ScheduleRound r in schedule) r.toJson(),
        ],
      };

  /// Tolerates missing and wrong-typed fields — one malformed application must
  /// never take down the whole list.
  ///
  /// The quote fields are clamped rather than trusted. A Firestore document
  /// came from an unauthenticated client (that build had no Firebase Auth), and
  /// a negative or absurd price would otherwise flow straight into the sort order, the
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
      // Clamped like every other money field here: a Firestore document came
      // from a client with no Firebase Auth, and a negative line would flow into a total the
      // customer reads as a discount.
      costLabour: _money(json['costLabour']),
      costMaterials: _money(json['costMaterials']),
      costEquipment: _money(json['costEquipment']),
      costOther: _money(json['costOther']),
      vat: _vatFrom(json['vat']),
      vatRate: _rate(asNum(json['vatRate'])),
      // Elements are typed here because the rules cannot: `isBoundedList`
      // checks a length and nothing else, so anything that is not a map is
      // dropped rather than reaching a widget.
      rounds: <QuoteRound>[
        for (final dynamic raw in asList(json['rounds']))
          if (raw is Map) QuoteRound.fromJson(raw),
      ],
      negotiation: _negotiationFrom(json['negotiation']),
      proposedStages: <ProposedStage>[
        for (final dynamic raw in asList(json['proposedStages']))
          if (raw is Map) ProposedStage.fromJson(raw),
      ],
      apiId: asString(json['apiId']),
      contractorId: asString(json['contractorId']),
      visitProposedByMe: json['visitProposedByMe'] is bool ? json['visitProposedByMe'] as bool : null,
      // The stars only with the count they are made of, as the server's own CHECK holds them (0456): a rating with no
      // count, or out of one to five, is none, so the card says «جديد» rather than draw a number nobody gave.
      contractorRating: _stars(json['contractorRating'], json['contractorRatingCount']),
      contractorRatingCount: _stars(json['contractorRating'], json['contractorRatingCount']) == null
          ? 0
          : asNum(json['contractorRatingCount']).toInt(),
      contractorFair: _stars(json['contractorRating'], json['contractorRatingCount']) == null
          ? null
          : _finite(json['contractorFair']),
      // A boolean or nothing: anything else, from a server before 0479 too, is a quote nobody's hire turned out.
      lostToHire: json['lostToHire'] == true,
      closedByBlock: json['closedByBlock'] == true,
      cancelledByModerator: json['cancelledByModerator'] == true,
      filedPrice: asNum(json['filedPrice']) <= 0
          ? 0
          : (asNum(json['filedPrice']) > kMaxQuotePrice ? kMaxQuotePrice : asNum(json['filedPrice'])),
      filedDurationDays: asNum(json['filedDurationDays']) <= 0
          ? 0
          : (asNum(json['filedDurationDays']) > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : asNum(json['filedDurationDays']).toInt()),
      priceMode: json['priceMode'] == 'parts' ? QuotePriceMode.parts : QuotePriceMode.total,
      // Both or neither, as the server keeps them (0501's applications_period_both).
      startsOn: quoteDay(json['startsOn']).isEmpty || quoteDay(json['endsOn']).isEmpty ? '' : quoteDay(json['startsOn']),
      endsOn: quoteDay(json['startsOn']).isEmpty || quoteDay(json['endsOn']).isEmpty ? '' : quoteDay(json['endsOn']),
      priceLines: <QuotePriceLine>[
        for (final dynamic raw in asList(json['priceLines']))
          if (raw is Map) QuotePriceLine.fromJson(raw),
      ],
      // The server holds it to 120 code points (0501's applications_warranty_length).
      warranty: asString(json['warranty']).trim(),
      // Whatever cannot be drawn is dropped, a void step and an unknown kind among it.
      changes: offerChangesFrom(json['changes']),
      // The schedule talk (0514): a row this build cannot draw is dropped but counted, so `seenRounds` is the server's count. A missing or
      // null list is an offer with no talk.
      schedule: scheduleRoundsFrom(json['schedule']),
      unreadSchedule: scheduleRowsIn(json['schedule']) - scheduleRoundsFrom(json['schedule']).length,
    );
  }
}

/// A rating of one to five carried with a count above zero, else null (no rating).
double? _stars(Object? rating, Object? count) {
  if (rating is! num || count is! num || count < 1) return null;
  final double r = rating.toDouble();
  return r.isFinite && r >= 1 && r <= 5 ? r : null;
}

/// A finite number, else null.
double? _finite(Object? v) => v is num && v.toDouble().isFinite ? v.toDouble() : null;

/// Bounds a validity window. Negative or absurd values read as open-ended.
int _validDays(num raw) {
  if (raw <= 0) return 0;
  return raw > kMaxQuoteDurationDays
      ? kMaxQuoteDurationDays
      : raw.toInt();
}

/// One breakdown line as the app will trust it: finite, non-negative, capped.
num _money(dynamic value) {
  final num parsed = asNum(value);
  if (parsed <= 0) return 0;
  return parsed > kMaxQuotePrice ? kMaxQuotePrice : parsed;
}

/// A VAT rate the app will trust: 0..[kMaxVatRate].
num _rate(num value) {
  if (value <= 0) return 0;
  return value > kMaxVatRate ? kMaxVatRate : value;
}
