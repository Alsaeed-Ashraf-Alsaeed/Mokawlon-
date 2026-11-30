// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'chat_thread_model.dart' show ChatAdvertKind;

// WHAT A CHAT CARD SAYS ABOUT ITS LISTING AND ITS PERSON (the owner, 13 Nov 2026, first-hand: «all these details should appear in the
// chats page in the cards» ~17:42; «no photos neede the card is compact but has more detaisl» ~18:10; the people tab ~18:38). J1 and
// J3 decorate each row (PLAN §6.3, §19.4): `about` names the listing a chat is about, per kind, and `person` the other party of a chat
// about no listing. Read as sent: a kind, a status or a word this build does not know reads as none, never as a neighbour (LESSONS,
// «a parser's fallback is a member of every set»), and a field the server does not send reads as absent, so a server before them
// draws the card it drew before. Never sent, and never read: a phone, an account id or any licence number.

/// The names a card's ids stand for, from the catalogues the boards already hold (the place catalogue, `PlaceNames`; the trade
/// catalogue, `TradeNames`), so a card is named with no read of its own. '' where a name is not known.
class ChatNames {
  const ChatNames({this.city = _none, this.district = _none, this.trade = _none});

  final String Function(Object? id) city;
  final String Function(Object? id) district;
  final String Function(Object? id) trade;

  static String _none(Object? _) => '';

  /// No catalogue at hand: every id unnamed.
  static const ChatNames none = ChatNames();
}

/// Where a listing a chat is about stands (PLAN §6.3), by the API's word. Each kind has its own words: a property is `closed`
/// where a good is `sold`, and a project is `open` where an advert is `live`.
enum ChatAboutStatus {
  /// A word this build does not know, or none sent: no chip.
  none(''),
  live('live'),
  reserved('reserved'),
  closed('closed'),
  sold('sold'),
  paused('paused'),
  expired('expired'),
  review('review'),
  open('open'),
  inProgress('inProgress'),
  completed('completed'),
  cancelled('cancelled'),
  withdrawn('withdrawn'),
  removed('removed');

  const ChatAboutStatus(this.wire);

  final String wire;

  /// The words each kind's `status` takes (PLAN §6.3). A word of another kind's is not this kind's.
  static const Map<ChatAdvertKind, Set<String>> _byKind = <ChatAdvertKind, Set<String>>{
    ChatAdvertKind.property: <String>{'live', 'reserved', 'closed', 'paused', 'expired', 'review', 'withdrawn', 'removed'},
    ChatAdvertKind.listing: <String>{'live', 'reserved', 'sold', 'paused', 'expired', 'review', 'withdrawn', 'removed'},
    ChatAdvertKind.request: <String>{'open', 'inProgress', 'completed', 'closed', 'cancelled', 'withdrawn', 'removed'},
    ChatAdvertKind.sponsoredAd: <String>{'live', 'paused', 'expired', 'review', 'withdrawn', 'removed'},
  };

  /// [wire] as a status of a listing of [kind]; [none] for anything else.
  static ChatAboutStatus of(ChatAdvertKind kind, Object? wire) {
    if (wire is! String || !(_byKind[kind]?.contains(wire) ?? false)) return ChatAboutStatus.none;
    for (final ChatAboutStatus s in values) {
      if (s.wire == wire) return s;
    }
    return ChatAboutStatus.none;
  }

  /// Gone from what anyone may read: the owner withdrew it, or it is hidden. Such a listing's card carries no price and no facts
  /// (PLAN §6.3, disclosure), whatever a row says.
  bool get bare => this == ChatAboutStatus.withdrawn || this == ChatAboutStatus.removed;
}

/// The deal between the chat's two people on the listing it is about (`deal: {state, mine}`, the pair's newest): the API's words.
enum ChatDealState { proposed, confirmed, declined, withdrawn, voided }

class ChatDeal {
  const ChatDeal({required this.state, required this.mine});

  final ChatDealState state;

  /// The caller asked for it (the publisher's «تم الاتفاق»).
  final bool mine;

  /// `{state, mine}`, or null: none sent, or a state this build does not know.
  static ChatDeal? fromWire(Object? json) {
    if (json is! Map) return null;
    final Object? state = json['state'];
    for (final ChatDealState s in ChatDealState.values) {
      if (s.name == state) return ChatDeal(state: s, mine: json['mine'] == true);
    }
    return null;
  }
}

/// The listing a chat is about, as its card shows it: what it is, where it stands, its facts and its price, per kind. Null on
/// a chat about no listing (the pair's general chat), and on a row from a server that sends none.
sealed class ChatAbout {
  const ChatAbout({required this.status, required this.title, required this.mine});

  ChatAdvertKind get kind;

  final ChatAboutStatus status;

  /// The listing's title now; '' when the server sends none (a removed listing).
  final String title;

  /// The caller published it: the other person is the one who wrote about it.
  final bool mine;

  /// J1's or J3's `about` for a chat about [advertKind]: null when there is none, when its kind is not one this build knows, and
  /// when it names another kind than the chat's own (one fact, two records: the card then says less, never the wrong thing).
  static ChatAbout? fromWire(Object? json, {required String advertKind, ChatNames names = ChatNames.none}) {
    if (json is! Map) return null;
    final ChatAdvertKind? kind = ChatAdvertKind.of(_text(json['kind']));
    if (kind == null || kind.wire != advertKind) return null;
    final ChatAboutStatus status = ChatAboutStatus.of(kind, json['status']);
    final String title = _text(json['title']).trim();
    final bool mine = json['mine'] == true;
    switch (kind) {
      case ChatAdvertKind.property:
        return ChatAboutProperty(
          status: status,
          title: title,
          mine: mine,
          propertyType: _text(json['propertyType']),
          offerType: _text(json['offerType']),
          offerGroup: _text(json['offerGroup']),
          price: _num(json['price']),
          priceNegotiable: json['priceNegotiable'] == true,
          area: _num(json['area']),
          bedrooms: _num(json['bedrooms']),
          bathrooms: _num(json['bathrooms']),
          cityId: _int(json['cityId']),
          districtId: _int(json['districtId']),
          city: names.city(_int(json['cityId'])),
          district: names.district(_int(json['districtId'])),
          deal: ChatDeal.fromWire(json['deal']),
        );
      case ChatAdvertKind.listing:
        return ChatAboutListing(
          status: status,
          title: title,
          mine: mine,
          categoryKey: _text(json['categoryKey']),
          condition: _text(json['condition']),
          price: _num(json['price']),
          priceText: _text(json['priceText']).trim(),
          priceUnit: _text(json['priceUnit']),
          // What a per-unit price is per, as the board's card says it: the catalogue's unit, else the seller's own words
          // (`listingJsonFromApi`'s `unitKey ?? unitRaw`). Without it the card read «2,990 ريال» for «2,990 ريال / طن».
          unit: _text(json['unitKey']).isNotEmpty ? _text(json['unitKey']) : _text(json['unitRaw']),
          offerType: _text(json['offerType']),
          offerGroup: _text(json['offerGroup']),
          priceNegotiable: json['priceNegotiable'] == true,
          cityId: _int(json['cityId']),
          districtId: _int(json['districtId']),
          city: names.city(_int(json['cityId'])),
          district: names.district(_int(json['districtId'])),
          deal: ChatDeal.fromWire(json['deal']),
        );
      case ChatAdvertKind.request:
        return ChatAboutRequest(
          status: status,
          title: title,
          mine: mine,
          projectTypeKey: _text(json['projectTypeKey']),
          trades: <int>[
            for (final Object? id in (json['trades'] is List ? json['trades'] as List : const <Object?>[]))
              if (id is num) id.toInt(),
          ],
          budgetMin: _num(json['budgetMin']),
          budgetMax: _num(json['budgetMax']),
          isUrgent: json['isUrgent'] == true,
          applicationsCount: _int(json['applicationsCount']) ?? 0,
          cityId: _int(json['cityId']),
          districtId: _int(json['districtId']),
          city: names.city(_int(json['cityId'])),
          district: names.district(_int(json['districtId'])),
          quote: _oneOf(json['quote'], ChatAboutRequest.quoteWords),
          hire: _oneOf(json['hire'], ChatAboutRequest.hireWords),
          // A figure above zero, or none: 0 is a hire «بعد المعاينة», and a server before it sends nothing.
          agreedPrice: (_num(json['agreedPrice']) ?? 0) > 0 ? _num(json['agreedPrice']) : null,
          milestones: ChatAboutMilestones.fromWire(json['milestones']),
          agreedPeriod: ChatAgreedPeriod.fromWire(json['agreedPeriod']),
          // A boolean `true` or nothing: the key is sent for a project a moderator's takedown cancelled and for no other card, so anything else, and a server
          // before it, is a card as it is today.
          takenDown: json['takenDown'] == true,
        );
      case ChatAdvertKind.sponsoredAd:
        return ChatAboutSponsoredAd(
          status: status,
          title: title,
          mine: mine,
          price: _num(json['price']),
          priceText: _text(json['priceText']).trim(),
          cityId: _int(json['cityId']),
          city: names.city(_int(json['cityId'])),
        );
    }
  }

  static String _text(Object? value) => value is String ? value : '';
  static num? _num(Object? value) => value is num && value.isFinite ? value : null;
  static int? _int(Object? value) => value is num && value.isFinite ? value.toInt() : null;
  static String _oneOf(Object? value, Set<String> words) => value is String && words.contains(value) ? value : '';
}

/// A property (PLAN §6.3): its type, how it is offered, its price, area and rooms, and where.
class ChatAboutProperty extends ChatAbout {
  const ChatAboutProperty({
    required super.status,
    required super.title,
    required super.mine,
    this.propertyType = '',
    this.offerType = '',
    this.offerGroup = '',
    this.price,
    this.priceNegotiable = false,
    this.area,
    this.bedrooms,
    this.bathrooms,
    this.cityId,
    this.districtId,
    this.city = '',
    this.district = '',
    this.deal,
  });

  @override
  ChatAdvertKind get kind => ChatAdvertKind.property;

  /// A key of the property catalogue, as sent.
  final String propertyType;

  /// The offer and its group, as sent (the property schema's names).
  final String offerType;
  final String offerGroup;

  /// Null: no price stated («على السوم»).
  final num? price;
  final bool priceNegotiable;
  final num? area;
  final num? bedrooms;
  final num? bathrooms;
  final int? cityId;
  final int? districtId;

  /// [cityId] and [districtId] named by the place catalogue; '' where it does not know them.
  final String city;
  final String district;
  final ChatDeal? deal;
}

/// A good of the market (PLAN §6.3): its category, condition, price and its unit, and where.
class ChatAboutListing extends ChatAbout {
  const ChatAboutListing({
    required super.status,
    required super.title,
    required super.mine,
    this.categoryKey = '',
    this.condition = '',
    this.price,
    this.priceText = '',
    this.priceUnit = '',
    this.unit = '',
    this.offerType = '',
    this.offerGroup = '',
    this.priceNegotiable = false,
    this.cityId,
    this.districtId,
    this.city = '',
    this.district = '',
    this.deal,
  });

  @override
  ChatAdvertKind get kind => ChatAdvertKind.listing;

  /// A key of the market catalogue, as sent.
  final String categoryKey;

  /// The API's word (`isNew`, `likeNew`, `used`, `refurbished`, `scrap`, `unstated`), as sent.
  final String condition;
  final num? price;

  /// The seller's own words for the price, verbatim; '' for none.
  final String priceText;

  /// The API's word for what the price is per (`total`, `perUnit`, …), as sent.
  final String priceUnit;

  /// What a per-unit price is per («طن»), the catalogue's unit or the seller's own words; '' for none.
  final String unit;

  /// How the good is offered, as sent (`sale`, `rent`, `wantedBuy`, …) and its board (`sale`, `rent`, `wanted`); '' only from an older server
  /// that sends none (the chat `about` names both since the goods P3 follow-up). The card reads them like the board does, so a sale that kept a
  /// time unit stays «45 ريال» and «متاح», and a wish to rent stays a wish. With none named it guesses: a price per a period is a rent's, any
  /// other a sale's (`chat_card.dart`, `_offerGroupOfListing`).
  final String offerType;
  final String offerGroup;
  final bool priceNegotiable;
  final int? cityId;
  final int? districtId;
  final String city;
  final String district;
  final ChatDeal? deal;
}

/// A project (PLAN §6.3): its type, its budget, how many have quoted, whether it is urgent, where, and where the contractor of
/// this chat stands on it.
class ChatAboutRequest extends ChatAbout {
  const ChatAboutRequest({
    required super.status,
    required super.title,
    required super.mine,
    this.projectTypeKey = '',
    this.trades = const <int>[],
    this.budgetMin,
    this.budgetMax,
    this.isUrgent = false,
    this.applicationsCount = 0,
    this.cityId,
    this.districtId,
    this.city = '',
    this.district = '',
    this.quote = '',
    this.hire = '',
    this.agreedPrice,
    this.milestones,
    this.agreedPeriod,
    this.takenDown = false,
  });

  @override
  ChatAdvertKind get kind => ChatAdvertKind.request;

  /// A key of the project catalogue, as sent.
  final String projectTypeKey;

  /// The trade ids, in the customer's order.
  final List<int> trades;
  final num? budgetMin;
  final num? budgetMax;
  final bool isUrgent;
  final int applicationsCount;
  final int? cityId;
  final int? districtId;
  final String city;
  final String district;

  /// The contractor party's quote on it (the API's application status), '' for none.
  final String quote;

  /// The contractor party's hire on it: 'hired', 'done' or 'cancelled', '' for none.
  final String hire;

  /// The price the customer accepted for that hire (the API's `agreedPrice`, as the hire wrote it), null with none.
  final num? agreedPrice;

  /// The milestones of THIS pair's hire (`about.milestones`, 0482), which the room's top card draws in place of the offer row;
  /// null with no hire, and from a server before milestones.
  final ChatAboutMilestones? milestones;

  /// The period of THIS pair's hire (`about.agreedPeriod`, 0503): the accepted offer's, moved forward when it was accepted after
  /// its start. Null with no hire, for a hire whose offer had no period, and from a server before it.
  final ChatAgreedPeriod? agreedPeriod;

  /// The wire flag `about.takenDown` (modcancel plan v2.4, MC-S1): the project was cancelled by a moderator's takedown, and the server stripped the card to its title,
  /// its `cancelled` status, `mine` and (for a pair that was hired) `hire`, whatever else the card would carry. Sent for such a card only; false for every other, and
  /// for a server before it, so the card is read as it is today. What it decides in the app: the offer row is not drawn ([chatOfferLabel]), the project's page being
  /// gone to both sides, and the room says the project was cancelled.
  final bool takenDown;

  static const Set<String> quoteWords = <String>{'pending', 'approved', 'rejected', 'withdrawn'};
  static const Set<String> hireWords = <String>{'hired', 'done', 'cancelled'};
}

/// A hire's period as the room's top card says it (`about.agreedPeriod`, 0503): from the day to the day, both `YYYY-MM-DD` as the
/// wire writes them; how many days the hire moved the offer's dates (0: none); and the hire's day, which the hint
/// «نُقل إلى هذا التاريخ لأن العرض قُبل في …» names.
class ChatAgreedPeriod {
  const ChatAgreedPeriod({required this.startsOn, required this.endsOn, this.shiftDays = 0, this.hiredOn = ''});

  final String startsOn;
  final String endsOn;
  final int shiftDays;

  /// '' when none was sent: no hint is drawn without the day it names.
  final String hiredOn;

  /// The dates moved: the hint is drawn beside them.
  bool get moved => shiftDays > 0 && hiredOn.isNotEmpty;

  /// `{startsOn, endsOn, shiftDays, hiredOn}`, or null: none sent, or a day that is no day.
  static ChatAgreedPeriod? fromWire(Object? json) {
    if (json is! Map) return null;
    final Object? starts = json['startsOn'], ends = json['endsOn'], shift = json['shiftDays'], hired = json['hiredOn'];
    if (ChatAboutMilestones._day(starts) == null || ChatAboutMilestones._day(ends) == null) return null;
    return ChatAgreedPeriod(
      startsOn: starts! as String,
      endsOn: ends! as String,
      shiftDays: shift is num && shift.isFinite && shift > 0 ? shift.toInt() : 0,
      hiredOn: ChatAboutMilestones._day(hired) == null ? '' : hired! as String,
    );
  }
}

/// The milestone the hire is at (`about.milestones.current`): the earliest agreed one not done, else the earliest proposal.
class ChatMilestoneNow {
  const ChatMilestoneNow({required this.id, required this.title, required this.startsOn, required this.endsOn, required this.agreed});

  final String id;
  final String title;
  final DateTime startsOn;
  final DateTime endsOn;

  /// Agreed by both (`active`); false: still a proposal (`proposed`).
  final bool agreed;
}

/// A project chat's milestones row (`about.milestones`, 0482; the owner, 18 Nov 2026: design D): the milestone at hand, whether
/// every one is done, and whether the other side asked something the caller has not answered. Never a count.
class ChatAboutMilestones {
  const ChatAboutMilestones({this.current, this.allDone = false, this.waitsForMe = false});

  final ChatMilestoneNow? current;

  /// There are milestones, and every one is done.
  final bool allDone;

  /// «طلب بانتظارك»: a milestone, a change, a removal, «تم الإنجاز» or the close waits on the caller's answer.
  final bool waitsForMe;

  /// `{current, allDone, waitsForMe}`, or null: none sent. A current milestone this build cannot read (a state it does not know,
  /// a day that is no day) is none, and the rest still reads.
  static ChatAboutMilestones? fromWire(Object? json) {
    if (json is! Map) return null;
    final Object? c = json['current'];
    ChatMilestoneNow? current;
    if (c is Map) {
      final Object? id = c['id'], title = c['title'], state = c['state'];
      final DateTime? starts = _day(c['startsOn']), ends = _day(c['endsOn']);
      if (id is String && id.isNotEmpty && title is String && title.trim().isNotEmpty && starts != null && ends != null &&
          (state == 'active' || state == 'proposed')) {
        current = ChatMilestoneNow(id: id, title: title.trim(), startsOn: starts, endsOn: ends, agreed: state == 'active');
      }
    }
    return ChatAboutMilestones(current: current, allDone: json['allDone'] == true, waitsForMe: json['waitsForMe'] == true);
  }

  /// `YYYY-MM-DD` as a local date; null for anything else (the milestones model's own reader, kept here so this file reads no
  /// other model).
  static DateTime? _day(Object? wire) {
    if (wire is! String) return null;
    final RegExpMatch? m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(wire);
    if (m == null) return null;
    final int y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
    final DateTime day = DateTime(y, mo, d);
    return day.year == y && day.month == mo && day.day == d ? day : null;
  }

  /// The same row, drawn the same: the room draws again only when what it says changed.
  bool sameAs(ChatAboutMilestones? other) =>
      other != null &&
      allDone == other.allDone &&
      waitsForMe == other.waitsForMe &&
      current?.id == other.current?.id &&
      current?.title == other.current?.title &&
      current?.startsOn == other.current?.startsOn &&
      current?.endsOn == other.current?.endsOn &&
      current?.agreed == other.current?.agreed;
}

/// A sponsored ad (PLAN §6.3, §19.4): a people chat's card names it in one line, with its status.
class ChatAboutSponsoredAd extends ChatAbout {
  const ChatAboutSponsoredAd({
    required super.status,
    required super.title,
    required super.mine,
    this.price,
    this.priceText = '',
    this.cityId,
    this.city = '',
  });

  @override
  ChatAdvertKind get kind => ChatAdvertKind.sponsoredAd;

  final num? price;
  final String priceText;
  final int? cityId;
  final String city;
}

/// The other person of a chat about no property, good or project (PLAN §19.4): what their own public profile already shows
/// the caller, from the same door the room's header opens (`public_profile('thread', …)`). Null on every other chat, for a
/// person deleted or suspended, and from a server that sends none.
class ChatPerson {
  const ChatPerson({
    required this.contractor,
    this.city = '',
    this.verified = false,
    this.nafathVerified = false,
    this.falVerified = false,
    this.ratingAvg,
    this.ratingCount = 0,
    this.trades = const <String>[],
  });

  /// `kind` is 'contractor', that exact word; anything else is a customer («صاحب مشروع أو عقار»).
  final bool contractor;
  final String city;
  final bool verified;
  final bool nafathVerified;

  /// «مرخّص من فال»: their FAL is verified at REGA and current, as their profile shows it (0488). A badge, never the number.
  final bool falVerified;

  /// The combined rating the profile's own card shows; null with no ratings.
  final double? ratingAvg;
  final int ratingCount;

  /// A contractor's trades, at most three, in the server's order, named by the trade catalogue (an id it does not know is
  /// left out). A customer has none.
  final List<String> trades;

  static const int maxTrades = 3;

  /// J1's or J3's `person`, or null.
  static ChatPerson? fromWire(Object? json, {ChatNames names = ChatNames.none}) {
    if (json is! Map) return null;
    final bool contractor = json['kind'] == 'contractor';
    final Object? rating = json['rating'];
    final num? avg = rating is Map && rating['avg'] is num ? rating['avg'] as num : null;
    final num? count = rating is Map && rating['count'] is num ? rating['count'] as num : null;
    final bool rated = avg != null && avg.isFinite && count != null && count > 0;
    final List<String> trades = <String>[];
    if (contractor && json['trades'] is List) {
      for (final Object? t in json['trades'] as List) {
        if (trades.length >= maxTrades) break;
        final Object? id = t is Map ? t['tradeId'] : null;
        final String label = id is num ? names.trade(id.toInt()).trim() : '';
        if (label.isNotEmpty && !trades.contains(label)) trades.add(label);
      }
    }
    final Object? city = json['city'];
    return ChatPerson(
      contractor: contractor,
      city: city is String ? city.trim() : '',
      verified: json['verified'] == true,
      nafathVerified: json['nafathVerified'] == true,
      falVerified: json['falVerified'] == true,
      ratingAvg: rated ? avg.toDouble() : null,
      ratingCount: rated ? count.toInt() : 0,
      trades: List<String>.unmodifiable(trades),
    );
  }
}
