// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY DEAL over the API (S-A, migrations 0395/0396; owner, 10 Nov 2026: in the chat opened from a property
// ad, the publisher says «تم الاتفاق مع فلان» and only the person named, by «نعم، أخذت العقار», closes the ad and opens
// a rating of the publisher). The server holds the deal; this file is the client of its four routes:
//   GET  /chats/:id/deal            what the chat's strip draws: this pair's open proposal or newest deal, and the ads of
//                                   the caller's that this person contacted and that can be proposed (at most five)
//   POST /properties/:id/deal       {threadId}  the publisher proposes a property ad
//   POST /goods/:id/deal            {threadId}  the publisher proposes a goods listing (S-G2; owner, 12 Nov 2026: «goods too,
//                                               like property, with a button in the chat»): the same answers as a property's
//   POST /deals/:id/answer          {accept}    the person named says yes or no
//   POST /deals/:id/withdraw                    the publisher takes an open proposal back
//   POST /deals/:id/review      {rate, body?}   the person named rates the publisher, once per property or good (S-B, S-G2)
// A deal and a candidate carry their `kind` and exactly one pair: propertyId + propertyTitle, or goodId + goodTitle.
// Every route is signed and party-only. Its refusals are read BY CODE and, for a conflict, by REASON, in this file's own
// table first: `not_open` is the quote door's reason (D13) with a sentence of its own in api_messages.dart, and a settled
// deal's reason is `deal_settled`.
import '../models/rate__model.dart' show kMaxReviewBodyChars;
import '../text_cut.dart';
import 'api_client.dart';
import 'api_messages.dart';
import 'secure_token_store.dart';

/// How a deal stands: the server's `property_deal_state`, in its order. A word this build does not know is [unknown] and
/// draws nothing, so a state added later cannot show as a question that is not one.
enum DealPhase { proposed, confirmed, declined, withdrawn, voided, unknown }

DealPhase dealPhaseFrom(Object? wire) {
  switch (wire) {
    case 'proposed':
      return DealPhase.proposed;
    case 'confirmed':
      return DealPhase.confirmed;
    case 'declined':
      return DealPhase.declined;
    case 'withdrawn':
      return DealPhase.withdrawn;
    case 'voided':
      return DealPhase.voided;
    default:
      return DealPhase.unknown;
  }
}

/// What a deal is about: the server's `kind`. A word this build does not know is not drawn (null), because the strip and the
/// banner never ask a question about a thing they cannot name.
enum DealThing { property, good }

DealThing? dealThingFrom(Object? wire) {
  switch (wire) {
    case 'property':
      return DealThing.property;
    case 'good':
      return DealThing.good;
    default:
      return null;
  }
}

/// A deal's or a candidate's kind. ABSENT is a server from before goods (S-G2), where every deal was a property's; a word this
/// build does not know is null.
DealThing? _kindOf(Map<dynamic, dynamic> json) => json.containsKey('kind') ? dealThingFrom(json['kind']) : DealThing.property;

/// Which side of the deal the CALLER is: the ad's publisher who proposed, or the person named.
enum DealSide { owner, taker }

/// One deal as its parties read it.
class Deal {
  const Deal({
    required this.id,
    this.thing = DealThing.property,
    required this.advertId,
    required this.advertTitle,
    required this.phase,
    required this.mine,
    required this.proposedAt,
    this.answeredAt,
    this.review,
    this.canRate = false,
    this.quantity,
    this.unitKey,
    this.unitRaw,
    this.left,
    this.closes = true,
    this.rent = false,
    this.wish = false,
  });

  final String id;

  /// A property ad or a goods listing.
  final DealThing thing;

  /// The property ad's id, or the goods listing's: the pair [thing] names.
  final String advertId;

  /// The ad's title when it was proposed: a closed ad is no longer in the live view, and the strip still names it.
  final String advertTitle;
  final DealPhase phase;
  final DealSide mine;
  final DateTime proposedAt;
  final DateTime? answeredAt;

  /// The rating the person who took the property gave its publisher (S-B), as both of them read it: null until there is one.
  /// (There is no takedown or report path for a property rating, owner 11 Nov, so nothing here promises one.)
  final DealReview? review;

  /// Whether the CALLER may rate now: only the person who took the property, on a confirmed deal, while they have not rated
  /// that property (a property is rated once: owner, 12 Nov 2026, "rating a property should be done only once"). The server
  /// decides, and until its S-B2 lands it still refuses a second deal of the same pair, whatever the property, with the same
  /// `already_rated`. A server that does not send it has no ratings yet, so absent reads as no.
  final bool canRate;

  /// A good's deal (goods PT1c-c): how much of the good it takes, in the unit it was proposed in ([unitKey] from the units list,
  /// or [unitRaw], the seller's own word); null for a deal that takes the whole good, and for a property's.
  final double? quantity;
  final String? unitKey;
  final String? unitRaw;

  /// A good's CONFIRMED deal: what the good had left after it (0 when it took the rest); null otherwise.
  final double? left;

  /// Whether the «نعم» closes (or closed) the ad. A property's always does; a good's does unless it takes part of the good.
  /// A server from before goods PT1c-c does not say, and then every deal closes its ad, so absent reads as yes.
  final bool closes;

  /// A good's deal (goods B10, the rent half, RT2): it was a RENTAL when it was proposed (the server's `goodRent`, the deal's own
  /// copy of its good's mode, 0561), so its words say «استئجار» where a sale's say «أخذ». A property's is never one, and a server
  /// from before RT2 does not say, so absent reads as a sale: today's words.
  final bool rent;

  /// A WANTED post's deal: a good's (goods B10, the wanted half, 0568: the server's `goodWanted`, the deal's own copy of its mode) or
  /// a «مطلوب» property's (0570, the owner's «3-a wanted propterties like wanted goods»: the server's `propertyWanted`). Its owner is
  /// the customer who asks and its taker the person who met the need; that person's «نعم» closes the post for good, and the CUSTOMER
  /// rates them. Its words say «تلبية الطلب». Absent reads as no.
  final bool wish;

  /// Who rates this deal (0568's listing_deals.rater_id): the person who took a property or a good, and on a wanted post its
  /// customer, who rates the supplier who met it.
  DealSide get rater => wish ? DealSide.owner : DealSide.taker;

  /// The server's DEAL object, or null for anything that is not one: a deal with no id, a kind this build cannot name, no ad
  /// of its kind, or a side that is neither, is not something to draw a question about.
  static Deal? tryParse(Object? json) {
    if (json is! Map) return null;
    final DealThing? thing = _kindOf(json);
    if (thing == null) return null;
    final bool good = thing == DealThing.good;
    final Object? id = json['id'], advert = good ? json['goodId'] : json['propertyId'];
    if (id is! String || id.isEmpty || advert is! String || advert.isEmpty) return null;
    final DealSide? mine = switch (json['mine']) {
      'owner' => DealSide.owner,
      'taker' => DealSide.taker,
      _ => null,
    };
    if (mine == null) return null;
    final Object? title = good ? json['goodTitle'] : json['propertyTitle'], proposed = json['proposedAt'], answered = json['answeredAt'];
    return Deal(
      id: id,
      thing: thing,
      advertId: advert,
      advertTitle: title is String ? title.trim() : '',
      phase: dealPhaseFrom(json['state']),
      mine: mine,
      proposedAt: (proposed is String ? DateTime.tryParse(proposed) : null) ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      answeredAt: answered is String ? DateTime.tryParse(answered) : null,
      review: DealReview.tryParse(json['review']),
      canRate: json['canRate'] == true,
      quantity: good ? _amount(json['goodQuantity']) : null,
      unitKey: good ? _word(json['goodUnitKey']) : null,
      unitRaw: good ? _word(json['goodUnitRaw']) : null,
      left: good ? _amountOrZero(json['goodLeft']) : null,
      closes: !good || json['goodCloses'] != false,
      rent: good && json['goodRent'] == true,
      wish: good ? json['goodWanted'] == true : json['propertyWanted'] == true,
    );
  }
}

/// An amount of a good: a number above zero, or null (anything else is no amount).
double? _amount(Object? v) => v is num && v > 0 ? v.toDouble() : null;

/// What a good has left: zero or more, or null.
double? _amountOrZero(Object? v) => v is num && v >= 0 ? v.toDouble() : null;

/// A unit's key or the seller's word for it: trimmed text, or null when there is none.
String? _word(Object? v) {
  if (v is! String) return null;
  final String t = v.trim();
  return t.isEmpty ? null : t;
}

/// The rating the person who took the property gave its publisher (S-B).
class DealReview {
  const DealReview({required this.id, required this.rate, required this.body});

  final String id;

  /// One to five, in halves.
  final double rate;

  /// The rater's words; empty when they wrote none.
  final String body;

  /// Null for anything that is not a rating: no id, no number, or a score outside one to five.
  static DealReview? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'], rate = json['rate'], body = json['body'];
    if (id is! String || id.isEmpty || rate is! num) return null;
    final double stars = rate.toDouble();
    if (!(stars >= 1 && stars <= 5)) return null;
    return DealReview(id: id, rate: stars, body: body is String ? body.trim() : '');
  }
}

/// An ad of the caller's that this thread's other party contacted and that can be proposed now: a property ad or a goods
/// listing.
class DealCandidate {
  const DealCandidate({
    this.thing = DealThing.property,
    required this.advertId,
    required this.title,
    this.wholeOnly = true,
    this.free,
    this.quantity,
    this.unitKey,
    this.unitRaw,
    this.decimals,
    this.priceClears = false,
    this.priceIsText = false,
    this.rent = false,
    this.wish = false,
  });

  final DealThing thing;
  final String advertId;
  final String title;

  /// What the seller's dialog asks about a good (goods PT1c-c; the dialog is goods PT2). [wholeOnly]: the deal closes the whole
  /// ad, as a property's does; a server from before PT1c-c does not say, and then every deal is whole, so absent reads as yes.
  final bool wholeOnly;

  /// A good taken in parts: how much of it no open proposal holds; null for one taken whole.
  final double? free;

  /// A good taken in parts: how much of it the ad has now (goods PT2a), so the seller's dialog says whether an amount is all of it (its
  /// yes closes the ad) and what is left; null for one taken whole, and from a server before PT2a (the dialog is then today's).
  final double? quantity;

  /// The good's unit ([unitKey] from the units list, or [unitRaw], the seller's own word), and the places an amount of it may
  /// have: 0 for a counted unit, 3 for a measured one, null for a unit the list does not know.
  final String? unitKey;
  final String? unitRaw;
  final int? decimals;

  /// A part take clears the good's price to «السعر عند الطلب» (a total, unstated or unit-less price, or one in words).
  final bool priceClears;

  /// The good's price is written in words.
  final bool priceIsText;

  /// The good is on offer for RENT (goods B10, RT2), so the seller's dialog asks «تأكيد استئجار السلعة». A property is never one, and
  /// a server from before RT2 does not say, so absent reads as a sale: today's words.
  final bool rent;

  /// The good or the property is a WANTED post, the caller its customer (goods B10, the wanted half, 0568; a «مطلوب» property since
  /// 0570): the dialog asks «تأكيد تلبية الطلب», and the yes of the person asked closes the post for good. Absent reads as no.
  final bool wish;
}

/// What the chat strip needs about one thread.
class ThreadDeal {
  const ThreadDeal({this.deal, this.candidates = const <DealCandidate>[]});

  /// The most the server sends, newest contact first (core's deals.ts, LIMIT 5); a longer list is cut here too.
  static const int maxCandidates = 5;

  /// The pair's open proposal if there is one, else its newest deal; null when they have none.
  final Deal? deal;
  final List<DealCandidate> candidates;

  /// Tolerant, as the other readers here are: a row with no ad id of its kind, or a kind this build cannot name, is dropped,
  /// never the whole answer.
  factory ThreadDeal.fromJson(Map<String, dynamic> json) {
    final Object? rows = json['candidates'];
    final List<DealCandidate> candidates = <DealCandidate>[];
    if (rows is List) {
      for (final Object? row in rows) {
        if (row is! Map) continue;
        final DealThing? thing = _kindOf(row);
        if (thing == null) continue;
        final bool good = thing == DealThing.good;
        final Object? id = good ? row['goodId'] : row['propertyId'], title = row['title'];
        if (id is! String || id.isEmpty) continue;
        final Object? decimals = row['decimals'];
        candidates.add(DealCandidate(
          thing: thing,
          advertId: id,
          title: title is String ? title.trim() : '',
          wholeOnly: !good || row['wholeOnly'] != false,
          free: good ? _amountOrZero(row['free']) : null,
          quantity: good ? _amount(row['quantity']) : null,
          unitKey: good ? _word(row['unitKey']) : null,
          unitRaw: good ? _word(row['unitRaw']) : null,
          decimals: good && decimals is int && decimals >= 0 ? decimals : null,
          priceClears: good && row['priceClears'] == true,
          priceIsText: good && row['priceIsText'] == true,
          rent: good && row['rent'] == true,
          wish: row['wanted'] == true,
        ));
        if (candidates.length == maxCandidates) break;
      }
    }
    return ThreadDeal(deal: Deal.tryParse(json['deal']), candidates: candidates);
  }
}

/// The deal's four routes as a seam, so the strip's cubit is driven by a store of a test's own.
abstract class DealStore {
  Future<ThreadDeal> threadDeal(String chatId);

  /// The publisher proposes [pick] (a property ad or a goods listing) to the other party of [chatId]; answers the new deal. [quantity]:
  /// how much of a good taken in parts the other party took, in its unit (goods PT2a); null is the whole good, and a property sends none.
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity});

  /// The person named answers; answers the deal as it now stands (confirmed or declined).
  Future<Deal> answer(String dealId, {required bool accept});

  /// The publisher takes an open proposal back; answers the deal as it now stands (withdrawn).
  Future<Deal> withdraw(String dealId);

  /// The person who took the property or the good rates its publisher, once per property or good (S-B, S-G2); answers the deal
  /// as it now stands, with its review.
  Future<Deal> review(String dealId, {required double rate, String body = ''});
}

class DealApi implements DealStore {
  DealApi(this._client);

  factory DealApi.fromEnvironment() => DealApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async =>
      ThreadDeal.fromJson(await _client.getJson('/chats/${Uri.encodeComponent(chatId)}/deal', auth: true));

  /// Each kind has its own door, with the same body and the same answers. A good's door also takes how much of it was taken
  /// (`quantity`, sent only when there is one: without it the take is the whole good, as before goods PT1c-b).
  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity}) async => _deal(switch (pick.thing) {
        DealThing.property => await _client.postJson(
            '/properties/${Uri.encodeComponent(pick.advertId)}/deal',
            <String, dynamic>{'threadId': chatId},
            auth: true,
          ),
        DealThing.good => await _client.postJson(
            '/goods/${Uri.encodeComponent(pick.advertId)}/deal',
            <String, dynamic>{'threadId': chatId, if (quantity != null) 'quantity': quantity},
            auth: true,
          ),
      });

  @override
  Future<Deal> answer(String dealId, {required bool accept}) async => _deal(await _client.postJson(
        '/deals/${Uri.encodeComponent(dealId)}/answer',
        <String, dynamic>{'accept': accept},
        auth: true,
      ));

  @override
  Future<Deal> withdraw(String dealId) async =>
      _deal(await _client.postJson('/deals/${Uri.encodeComponent(dealId)}/withdraw', <String, dynamic>{}, auth: true));

  @override
  Future<Deal> review(String dealId, {required double rate, String body = ''}) async {
    // The route refuses more than 400 CODE POINTS (kMaxReviewBodyChars) with a 400. The rating sheet stops the words there
    // already; whatever else reaches this door is cut here, between letters, so a rating is never lost to a count.
    final String words = cutTextToCodePoints(body.trim(), kMaxReviewBodyChars);
    return _deal(await _client.postJson(
      '/deals/${Uri.encodeComponent(dealId)}/review',
      <String, dynamic>{'rate': rate, if (words.isNotEmpty) 'body': words},
      auth: true,
    ));
  }

  /// A 200 that does not carry a deal is not an answer the person can act on: read as a failed call, so the strip says
  /// so and reads the thread again instead of drawing a state nobody sent.
  Deal _deal(Map<String, dynamic> json) {
    final Deal? deal = Deal.tryParse(json['deal']);
    if (deal == null) throw const ApiException(0, 'network');
    return deal;
  }
}

/// The sentences of the deal's refusals, by the conflict's REASON (propose: the first five, and a good's amount:
/// `stock_short`, `whole_only`, `bad_quantity`; answer: `deal_settled`, `voided`, `stock_gone`; withdraw: `deal_settled`;
/// review: `not_confirmed`, `already_rated`). A person's own ad and own thread are all these name, so each says what to do.
const Map<String, String> kDealReasonMessages = <String, String>{
  'wanted': 'لا يُغلق إعلان «مطلوب» بهذه الطريقة، أغلقه من إعلاناتي',
  'not_live': 'هذا الإعلان لم يعد منشورًا، فلا يمكن تأكيد الاتفاق عليه',
  'taker_gone': 'تعذّر إتمام الاتفاق، فحساب الطرف الآخر لم يعد متاحًا',
  'already_proposed': 'أرسلت طلب تأكيد لهذا الإعلان من قبل، وهو بانتظار الرد',
  'declined_recently': 'رفض الطرف الآخر هذا الطلب قبل قليل، حاول مرة أخرى بعد يوم',
  // goods PT1c-b (0556): the amount of a good a proposal takes. More than is free of it now (another buyer was asked meanwhile);
  // an amount for a good that is taken whole; an amount its unit cannot have.
  'stock_short': 'الكمية المتوفرة الآن أقل مما كتبت، افتح «تم الاتفاق» من جديد لترى المتوفر الآن',
  'whole_only': 'هذا الإعلان يُغلق كله عند الاتفاق',
  'bad_quantity': 'اكتب كمية أكبر من صفر: عددًا صحيحًا لما يُباع بالعدد، وبثلاث خانات عشرية على الأكثر لما يُباع بالوزن أو القياس',
  'deal_settled': 'سبق الرد على هذا الطلب',
  'voided': 'هذا الإعلان لم يعد منشورًا، فأُلغي طلب التأكيد',
  // goods PT1c-a (0555): a «نعم» to more of a good than is left; the proposal is voided and the seller told.
  'stock_gone': 'لم تعد الكمية المطلوبة متوفرة، فأُلغي طلب التأكيد',
  'not_confirmed': 'لا يمكن التقييم إلا بعد تأكيد أخذ العقار',
  'already_rated': 'سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى',
};

/// The two reasons that name the thing, said of a GOOD (S-G2); every other reason says «الإعلان» and serves both kinds.
const Map<String, String> kDealGoodReasonMessages = <String, String>{
  'not_confirmed': 'لا يمكن التقييم إلا بعد تأكيد أخذ السلعة',
  'already_rated': 'سبق تقييم هذه السلعة، ولا يمكن تقييمها مرة أخرى',
};

/// A deal that is not there for the caller (404): an ad or a thread that is not theirs, or a person who never contacted this ad.
const String kDealNotFound = 'تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى';

/// The budget of proposals (429): ten an hour and thirty a day per publisher, three a day per person named.
const String kDealRateLimited = 'أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا';

/// What a person reads when one of the calls fails, about a deal on [thing]. The deal's own reasons first (a good's own words
/// where they differ), then the API's table by code (a block, the network, a session that ended), and the general line for
/// anything else.
String dealFailureText(Object error, {DealThing thing = DealThing.property}) {
  if (error is! ApiException) return kApiGenericMessage;
  if (error.code == 'conflict') {
    final String? reason = error.reason;
    final String? said = reason == null
        ? null
        : (thing == DealThing.good ? kDealGoodReasonMessages[reason] : null) ?? kDealReasonMessages[reason];
    if (said != null) return said;
  }
  if (error.code == 'not_found') return kDealNotFound;
  if (error.code == 'rate_limited') return kDealRateLimited;
  return apiMessage(error);
}
