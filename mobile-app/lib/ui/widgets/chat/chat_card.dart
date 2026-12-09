// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/listings_api.dart' show listingJsonFromApi;
import '../../../data/api/places_api.dart' show PlaceCity, PlaceDistrict, PlaceNames;
import '../../../data/marketplace/listing_schema.dart' show ListingOfferType;
import '../../../data/marketplace/listing_words.dart' show ListingMode, ListingModeInfo, ListingParties, listingModeOf, listingParties;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/chat_about_model.dart';
import '../../../data/models/chat_tab.dart';
import '../../../data/models/chat_thread_model.dart';
import '../../../data/models/listing_model.dart';
import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../../pages/public_profile_page.dart' show kPublicContractor, kPublicCustomer;
import '../asked_service_status.dart' show askedServiceStatusColor;
import '../badges/official_badge.dart';
import '../home/animations.dart';
import '../home/remote_image.dart';
import '../notifications/arabic_relative_time.dart';
import '../quotes/minute_clock.dart' show MinuteClock;
import '../properties/property_card.dart' show closedAdWord, propertyPriceLabel;
import '../request/budget_chip.dart';
import '../sponsored/sponsored_card.dart' show SponsoredPalette;
import 'chat_about.dart';

// ONE CONVERSATION'S CARD ON THE CHATS PAGE (the owner, 13 Nov 2026, first-hand: «all these details should appear in the chats page
// in the cards» ~17:42; «3-no photos neede the card is compact but has more detaisl» ~18:10; «good the compact looks good» ~18:13;
// the people tab ~18:38). The approved compact card (PLAN §18, §19.5; m2m3/chats-plan/preview/compact-*.png and people/people-*.png),
// cut down on 14 Nov 2026 (the owner, first-hand: «for the chat cards page the cards holds all the details about the listing , the
// name and the proce in hte middle of the same row and the status are engoht»): the conversation first (who, their role, when, the
// last message, unread), then what it is about in ONE row: a listing's kind and title, its price in the middle, its status at the
// end. No facts or place, no deal or hire, no closed footer: the room's top card still says the deal, and the room itself whether
// the chat goes on. For a chat about no listing, the person in one quiet line (city, rating, trades), a sponsored ad's one line, or
// a loaded chat's old label. No photo. Every word of a listing comes from the board cards' own helpers, and nothing a card shows is
// read for it: J1 and J3 carry it. Never a phone or a licence.
//
// Its look, the same day (the owner, first-hand: «chat card on the chat page look bad can you improve it»): green had been laid on
// green three deep (a washed card, a washed panel inside it, a washed chip inside that) and the price floated in whatever the row
// left. Now the card is white with a hairline; unread says itself in the count, the bold name, the darker last message and the
// green time (and, since the owner's «should be on top and should be highlighted» the same evening, in a light green wash and a
// green edge, the list putting it first: J1, ChatCubit's order). The role is a quiet grey word; the listing sits in a light grey panel, the price
// right after its title and the status at the end, so the status's colour is the one colour the panel holds. A larger avatar.
//
// Its kind, the same day (the owner, first-hand: «every chat card should have an icon representing if this is a a good a project or
// aproperty so if the user opened the chats page all they can differentiate between them»): «الكل» mixes every kind, and the panel's
// small green icon, the same green on every card, did not tell them apart. Every card now wears its kind on its avatar, a badge of
// the kind's own icon in the kind's own colour ([chatKindMark]): a property, a project, a good, a sponsored ad, and the pair's own
// chat, which is about no listing. The avatar is in the same place on every card, so the badges line up down the list.

/// The deal's greens and red, the room's top card's (deal_strip.dart `_confirmedInk`, `_declinedInk`), copied rather than shared
/// while the room is phone's batch (PLAN §11.1); a test pins the copies to the originals.
const Color kChatConfirmedInk = Color(0xFF2F8F5B);
const Color kChatDeclinedInk = Color(0xFFB3402B);

/// The amber of a wait (a reservation, a review, a quote not yet answered): the project lifecycle's «قيد المراجعة».
Color get _amber => askedServiceStatusColor(AskedServiceStatus.pending);

/// A chip of the card: a word in [ink] on [ink] at a tenth, with an [icon] before it when there is one.
@immutable
class ChatCardChip {
  const ChatCardChip(this.label, this.ink, {this.icon});

  final String label;
  final Color ink;
  final IconData? icon;

  @override
  bool operator ==(Object other) => other is ChatCardChip && other.label == label && other.ink == ink && other.icon == icon;

  @override
  int get hashCode => Object.hash(label, ink, icon);

  @override
  String toString() => 'ChatCardChip($label)';
}

/// What kind of conversation a card is (the owner, 14 Nov 2026: «every chat card should have an icon representing if this is a good
/// a project or a property»): the badge on its avatar, an [icon] in white on [ink], and its [label] for a screen reader.
@immutable
class ChatKindMark {
  const ChatKindMark(this.icon, this.ink, this.label);

  final IconData icon;
  final Color ink;
  final String label;

  @override
  bool operator ==(Object other) => other is ChatKindMark && other.icon == icon && other.ink == ink && other.label == label;

  @override
  int get hashCode => Object.hash(icon, ink, label);

  @override
  String toString() => 'ChatKindMark($label)';
}

/// The kind of the conversation about [advertKind] (the API's word, [ChatThreadModel.advertKind]), each in its own icon and its own
/// colour, so that no two kinds look alike: the filled twin of the kind's icon everywhere else in the app ([chatAboutIcon], the
/// chips' empty pages), in the inbox's palette (notification_tile.dart) and, for a sponsored ad, the sponsored amber
/// ([SponsoredPalette.ink]) every ad wears. The pair's own chat ('') is about no listing and says so; a kind this build does not
/// know claims neither a listing nor a person.
ChatKindMark chatKindMark(String advertKind) {
  switch (ChatAdvertKind.of(advertKind)) {
    case ChatAdvertKind.property:
      return const ChatKindMark(Icons.home_work, Color(0xFF2E6FA8), 'عقار');
    case ChatAdvertKind.request:
      return const ChatKindMark(Icons.assignment, Color(0xFF7A5AA8), 'مشروع');
    case ChatAdvertKind.listing:
      return const ChatKindMark(Icons.storefront, Color(0xFFC1612B), 'سلعة');
    case ChatAdvertKind.sponsoredAd:
      return const ChatKindMark(Icons.campaign, SponsoredPalette.ink, 'إعلان');
    case null:
      return advertKind.isEmpty
          ? const ChatKindMark(Icons.person, Color(0xFF1F7A8C), 'محادثة مباشرة')
          : const ChatKindMark(Icons.chat_bubble, Color(0xFF5B6B60), 'محادثة');
  }
}

/// Who the other person is to the caller, in one word (PLAN §7, §19.5): on a property or a good, «المعلن» who published it, or
/// «مهتم» who wrote about the caller's; on a good that is a wish, the board's own parties (goods plan §4.3, [listingParties]): «صاحب
/// الطلب» who posted it, or on the caller's own wish «المورّد» (a wanted buy) or «المؤجّر» (a wanted rent) who answered it, not «مهتم»,
/// a sale's word for a buyer (pathwalk's walk, 9 Dec); on a property that is wanted, the same turn in the property's own words: «صاحب
/// الطلب» who posted it, or on the caller's own wanted post «البائع» (a wanted buy) or «المؤجّر» (a wanted rent) who answered it
/// (pathwalk, 9 Dec, goods' note); on a project, «العميل» or «مقاول»; on a chat about no listing, the person's public kind, in the
/// public profile's own words. '' when the card cannot tell (a server before `about` and `person`).
String chatRoleWord(ChatThreadModel thread) {
  final ChatAbout? about = thread.about;
  if (thread.tabKind == ChatTabKind.people) {
    final ChatPerson? person = thread.person;
    return person == null ? '' : (person.contractor ? kPublicContractor : kPublicCustomer);
  }
  if (about == null) return '';
  if (about is ChatAboutRequest) return about.mine ? 'مقاول' : 'العميل';
  final ListingMode? mode = about is ChatAboutListing ? _listingModeOf(about) : null;
  if (mode != null && mode.isWanted) {
    final ListingParties parties = listingParties(mode);
    return about.mine ? parties.other : parties.publisher;
  }
  final PropertyOfferType? offer = about is ChatAboutProperty ? _propertyOfferOf(about) : null;
  if (offer == PropertyOfferType.wantedBuy) return about.mine ? 'البائع' : 'صاحب الطلب';
  if (offer == PropertyOfferType.wantedRent) return about.mine ? 'المؤجّر' : 'صاحب الطلب';
  return about.mine ? 'مهتم' : 'المعلن';
}

/// A property's offer by the word the wire names, only when this build knows it: not [propertyOfferTypeFrom], whose fallback
/// guesses a wanted buy from the `wanted` group alone (a parser's fallback is not a fact: LESSONS). Null from an older server that
/// names none, which keeps today's words.
PropertyOfferType? _propertyOfferOf(ChatAboutProperty a) {
  for (final PropertyOfferType t in PropertyOfferType.values) {
    if (t.name == a.offerType) return t;
  }
  return null;
}

/// A good's mode by the offer the wire names, only when this build knows the word (a parser's fallback is not a fact: LESSONS); null
/// from an older server that names none, which keeps today's words.
ListingMode? _listingModeOf(ChatAboutListing a) {
  for (final ListingOfferType t in ListingOfferType.values) {
    if (t.name == a.offerType) return listingModeOf(t);
  }
  return null;
}

/// The status chip of a listing (PLAN §11.2), or null: a status this build does not know draws none. Each kind's own words, the
/// board's where it has them; the closed family carries a lock (the deal's green to the pair it closed for, its red to the rest).
ChatCardChip? chatStatusChip(ChatAbout about, {String closedAs = ''}) {
  final Color settled = closedAs == ChatThreadModel.agreed ? kChatConfirmedInk : kChatDeclinedInk;
  switch (about.status) {
    case ChatAboutStatus.none:
      return null;
    case ChatAboutStatus.live:
      if (about is ChatAboutListing) {
        // «متاح» on a sale, «متاح للتأجير» on a rent, no chip on a wish (goods plan §4.3).
        final String word = _listing(about).dealWord(ListingDealStatus.available);
        return word.isEmpty ? null : ChatCardChip(word, AppTheme.accent);
      }
      return ChatCardChip(PropertyDealStatus.available.label, AppTheme.accent);
    case ChatAboutStatus.reserved:
      if (about is ChatAboutListing) return ChatCardChip(_listing(about).dealWord(ListingDealStatus.reserved), _amber);
      return ChatCardChip(PropertyDealStatus.reserved.label, _amber);
    case ChatAboutStatus.closed:
      if (about is ChatAboutRequest) return ChatCardChip(AskedServiceStatus.closed.label, kChatDeclinedInk, icon: Icons.lock_outline);
      return ChatCardChip(_closedWord(about), settled, icon: Icons.lock_outline);
    case ChatAboutStatus.sold:
      // «تم البيع», «تم التأجير» or «تمت تلبية الطلب», by what the good is offered as.
      return ChatCardChip(about is ChatAboutListing ? _listing(about).dealWord(ListingDealStatus.sold) : ListingDealStatus.sold.label, settled,
          icon: Icons.lock_outline);
    case ChatAboutStatus.paused:
      return const ChatCardChip('موقوف مؤقتًا', AppTheme.textSecondary);
    case ChatAboutStatus.expired:
      return const ChatCardChip('انتهى العرض', AppTheme.textSecondary);
    case ChatAboutStatus.review:
      return ChatCardChip(AskedServiceStatus.pending.label, _amber);
    case ChatAboutStatus.open:
      return ChatCardChip('يستقبل العروض', AppTheme.accent);
    case ChatAboutStatus.inProgress:
      return ChatCardChip(AskedServiceStatus.inProgress.label, askedServiceStatusColor(AskedServiceStatus.inProgress));
    case ChatAboutStatus.completed:
      return ChatCardChip(AskedServiceStatus.completed.label, settled, icon: Icons.lock_outline);
    case ChatAboutStatus.cancelled:
      return const ChatCardChip(kCancelledProjectLabel, kChatDeclinedInk, icon: Icons.lock_outline);
    case ChatAboutStatus.withdrawn:
      return const ChatCardChip('محذوف', kChatDeclinedInk, icon: Icons.lock_outline);
    case ChatAboutStatus.removed:
      return const ChatCardChip('غير متاح', kChatDeclinedInk);
  }
}

/// A closed property by how it was offered: the deal's own verb (property_card.dart's [closedAdWord], the closed advert's page's too).
String _closedWord(ChatAbout about) => closedAdWord(about is ChatAboutProperty ? _offerGroupOf(about) : null);

/// The offer the wire names, only when this build knows the word (a parser's fallback is not a fact: LESSONS).
PropertyOfferType? _offerTypeOf(ChatAboutProperty a) {
  for (final PropertyOfferType t in PropertyOfferType.values) {
    if (t.name == a.offerType) return t;
  }
  return null;
}

PropertyOfferGroup? _offerGroupOf(ChatAboutProperty a) {
  final PropertyOfferType? type = _offerTypeOf(a);
  if (type != null) return type.group;
  for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
    if (g.name == a.offerGroup) return g;
  }
  return null;
}

/// The board's card of a property, as far as the chat's `about` names it: what its helpers read.
Property _property(ChatAboutProperty a) => Property(
      id: '',
      title: a.title,
      ownerPhone: '',
      ownerName: '',
      date: '',
      propertyType: a.propertyType,
      offerType: _offerTypeOf(a) ?? PropertyOfferType.sale,
      area: a.area ?? 0,
      price: a.price ?? 0,
      specs: <String, dynamic>{
        if (a.bedrooms != null) 'bedrooms': a.bedrooms,
        if (a.bathrooms != null) 'bathrooms': a.bathrooms,
      },
    );

/// The board's card of a good, through the board's own reader of the API's row (`listingJsonFromApi`).
Listing _listing(ChatAboutListing a) => Listing.fromJson(
      listingJsonFromApi(<String, dynamic>{
        'categoryKey': a.categoryKey,
        'condition': a.condition,
        'price': a.price,
        'priceText': a.priceText,
        'priceUnit': a.priceUnit,
        'unitKey': a.unit,
        'offerType': a.offerType,
        'offerGroup': _offerGroupOfListing(a),
      }, _noPlaces),
      id: '',
    );

/// The offer group the card is drawn by. Where the server names the offer (`offerType` or `offerGroup`), that is the answer, whatever the price
/// unit says: a sale that kept a time unit stays a sale (no «per») and a wish to rent priced per a period stays a wish. The chat `about` names
/// both keys since the goods P3 follow-up (`backend/core/src/chat.ts`). The guess below is only for a server that does not (an older one): a
/// good priced per a period is then read as a hire's, or «450 ريال / يوم» reads «450 ريال». It misreads exactly the rows the keys exist for (a
/// sale that kept a time unit, a wish to rent priced per a period), and it never runs once the keys are on the wire. A sale's `perUnit` and
/// `total` stay a sale's.
String _offerGroupOfListing(ChatAboutListing a) {
  if (a.offerType.isNotEmpty || a.offerGroup.isNotEmpty) return a.offerGroup;
  final bool byAPeriod = ListingPriceUnit.values.any((ListingPriceUnit u) => u.name == a.priceUnit && u.isTimed);
  return byAPeriod ? 'rent' : '';
}

final PlaceNames _noPlaces = PlaceNames(regions: const <int, String>{}, cities: const <int, PlaceCity>{}, districts: const <int, PlaceDistrict>{});

/// The width [text] takes on one line in [style] (over the ambient text style), at the reader's text size: what a row measures
/// before it decides whether a word that must not be cut still fits on it.
double _lineWidth(BuildContext context, String text, TextStyle style) {
  final TextPainter painter = TextPainter(
    text: TextSpan(text: text, style: DefaultTextStyle.of(context).style.merge(style)),
    textDirection: Directionality.of(context),
    textScaler: MediaQuery.textScalerOf(context),
    maxLines: 1,
  )..layout();
  final double width = painter.width;
  painter.dispose();
  return width;
}

/// The price as the board says it (PLAN §11.2): a property's number and what it is per, or «على السوم»; a good's own words, or
/// its number and unit, or «السعر عند الطلب»; a project's budget as a range, a floor or a ceiling. '' for none (a sponsored ad's is
/// not on its card), and for a listing withdrawn or removed.
String chatPrice(ChatAbout about) {
  if (about.status.bare) return '';
  switch (about) {
    case ChatAboutProperty():
      final Property p = _property(about);
      if (p.priceOnRequest) return propertyPriceLabel(p);
      return '${propertyPriceLabel(p)} ${(_offerTypeOf(about) ?? PropertyOfferType.sale).priceUnitLabel}';
    case ChatAboutListing():
      return _listing(about).priceLabel;
    case ChatAboutRequest():
      return BudgetChip.describe(AskedService.fromJson(<String, dynamic>{
        'budgetMin': about.budgetMin ?? 0,
        'budgetMax': about.budgetMax ?? 0,
      }));
    case ChatAboutSponsoredAd():
      return '';
  }
}

/// One conversation, as approved: compact, no photo.
class ChatCard extends StatelessWidget {
  const ChatCard({super.key, required this.thread, required this.myPhone, required this.onTap});

  final ChatThreadModel thread;
  final String myPhone;
  final VoidCallback onTap;

  String get _id => thread.id;

  @override
  Widget build(BuildContext context) {
    final int unread = thread.unreadFor(myPhone);
    final bool isUnread = unread > 0;
    final bool people = thread.tabKind == ChatTabKind.people;
    final ChatAbout? about = thread.about;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
      child: PressableCard(
        onTap: onTap,
        scale: 0.98,
        child: Container(
          key: ValueKey<String>('chatCard-$_id'),
          padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
          decoration: BoxDecoration(
            // Unread, highlighted (the owner, 14 Nov 2026: «… should be on top and should be highlighted»): a light green wash and
            // a green edge, beside the count, the bold name, the darker last message and the green time. Read, white with a hairline.
            color: isUnread ? unreadFill : Colors.white,
            borderRadius: BorderRadius.circular(14.r),
            border: isUnread
                ? Border.all(color: unreadEdge, width: 1.5)
                : Border.all(color: Colors.black.withValues(alpha: 0.08)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              _conversation(unread),
              if (!people) ...<Widget>[
                SizedBox(height: 9.h),
                _listingPanel(about),
              ] else if (about is ChatAboutSponsoredAd || (about == null && thread.advertKind == ChatAdvertKind.sponsoredAd.wire)) ...<Widget>[
                SizedBox(height: 9.h),
                _adPanel(about is ChatAboutSponsoredAd ? about : null),
              ] else if (thread.projectSummary.trim().isNotEmpty) ...<Widget>[
                SizedBox(height: 6.h),
                _labelLine(),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// Who, their role and marks, when; the person's line on a people chat; the last message and the unread count.
  Widget _conversation(int unread) {
    final bool isUnread = unread > 0;
    final bool gone = thread.otherGone;
    final String name = thread.otherName(myPhone);
    final String role = gone ? '' : chatRoleWord(thread);
    final ChatPerson? person = gone || thread.tabKind != ChatTabKind.people ? null : thread.person;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _markedAvatar(name, gone),
        SizedBox(width: 10.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  // The name, its role and its marks take the room the time leaves: a long name gives way first, and the role only
                  // past six tenths of the row (a very large text size), so nothing runs off the card.
                  Expanded(
                    child: LayoutBuilder(
                      builder: (BuildContext context, BoxConstraints row) => Row(
                      children: <Widget>[
                        Flexible(
                          child: Text(
                            name,
                            key: ValueKey<String>('chatCardName-$_id'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13.5.r,
                              fontWeight: isUnread ? FontWeight.bold : FontWeight.w600,
                              color: gone ? AppTheme.textFaint : AppTheme.textPrimary,
                            ),
                          ),
                        ),
                        if (role.isNotEmpty) ...<Widget>[
                          SizedBox(width: 6.w),
                          // A quiet grey word: the name is what the eye looks for, and the status the one colour below.
                          ConstrainedBox(
                            constraints: BoxConstraints(maxWidth: row.maxWidth * 0.6),
                            child: _Chip(
                              ChatCardChip(role, AppTheme.textSecondary),
                              key: ValueKey<String>('chatCardRole-$_id'),
                              fill: Colors.black.withValues(alpha: 0.05),
                              shrinks: true,
                            ),
                          ),
                        ],
                        // The three seals, the platform's first, then «نفاذ», then «فال» (pathwalk item 50): the same seal every other screen draws, one
                        // line, no word beside it (the name and the role chip share this line), read aloud as its meaning. They take at most what the
                        // role chip (six tenths of the row) leaves, and shrink to fit it rather than run off the card. All three beside the role
                        // overflowed by 4 px at a large text size on a 360-wide phone in the TEST font only; on the phone's own font the cap
                        // never engages up to ×2 at 320 wide (chat_card_seals_phone_face_test.dart). It stays as the guard for a wider face.
                        if ((person?.verified ?? false) || (person?.nafathVerified ?? false) || (person?.falVerified ?? false)) ...<Widget>[
                          SizedBox(width: 4.w),
                          ConstrainedBox(
                            constraints: BoxConstraints(maxWidth: (row.maxWidth * 0.4 - 10.w).clamp(0.0, double.infinity).toDouble()),
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerStart,
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: <Widget>[
                                  if (person?.verified ?? false)
                                    OfficialBadge(OfficialMark.mokawlon, key: ValueKey<String>('chatCardVerified-$_id'), size: 16.r, labelled: false),
                                  if (person?.nafathVerified ?? false) ...<Widget>[
                                    if (person?.verified ?? false) SizedBox(width: 3.w),
                                    OfficialBadge(OfficialMark.nafath, key: ValueKey<String>('chatCardNafath-$_id'), size: 16.r, labelled: false),
                                  ],
                                  if (person?.falVerified ?? false) ...<Widget>[
                                    if ((person?.verified ?? false) || (person?.nafathVerified ?? false)) SizedBox(width: 3.w),
                                    OfficialBadge(OfficialMark.fal, key: ValueKey<String>('chatCardFal-$_id'), size: 16.r, labelled: false),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    ),
                  ),
                  SizedBox(width: 6.w),
                  // When, not just what. A conversation list with no times cannot be scanned for the one that moved.
                  // Each minute while the list is shown (F-sweep F38): «منذ 5 دقائق» does not stay what it was when the list opened.
                  MinuteClock(
                    builder: (BuildContext _, DateTime now) => Text(
                      arabicRelativeTime(thread.lastMessageAt, now: now),
                      key: ValueKey<String>('chatCardTime-$_id'),
                      style: TextStyle(
                        fontSize: 10.5.r,
                        color: isUnread ? AppTheme.accent : AppTheme.textFaint,
                        fontWeight: isUnread ? FontWeight.bold : FontWeight.normal,
                      ),
                    ),
                  ),
                ],
              ),
              if (person != null && _hasPersonLine(person)) ...<Widget>[
                SizedBox(height: 2.h),
                _personLine(person),
              ],
              SizedBox(height: 3.h),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      thread.lastMessageText.isEmpty ? 'لا توجد رسائل بعد' : thread.lastMessageText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12.r,
                        color: isUnread ? AppTheme.textPrimary : AppTheme.textSecondary,
                        fontWeight: isUnread ? FontWeight.w600 : FontWeight.normal,
                      ),
                    ),
                  ),
                  if (isUnread) ...<Widget>[
                    SizedBox(width: 8.w),
                    Container(
                      key: ValueKey<String>('chatCardUnread-$_id'),
                      constraints: BoxConstraints(minWidth: 20.r),
                      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.5.h),
                      decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(20.r)),
                      child: Text(
                        unread > 99 ? '99+' : '$unread',
                        // A numeral: kept LTR so bidi reordering cannot turn "99+" into "+99".
                        textDirection: TextDirection.ltr,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.white, fontSize: 10.5.r, fontWeight: FontWeight.bold, height: 1.3),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// The badge's size, its white ring, its icon, and how far it stands out past the avatar's corner (all at the screen's scale, not
  /// the text's: it holds no word).
  static const double kindBadge = 20, kindRing = 2, kindGlyph = 12, kindOverhang = 2;

  /// The avatar with the conversation's kind on it ([chatKindMark]): a badge at the corner nearest the name, below, on every card,
  /// a deleted account's too (the chat is still about its listing).
  Widget _markedAvatar(String name, bool gone) {
    final ChatKindMark mark = chatKindMark(thread.advertKind);
    return Stack(
      clipBehavior: Clip.none,
      children: <Widget>[
        _avatar(name, gone),
        PositionedDirectional(
          end: -kindOverhang.r,
          bottom: -kindOverhang.r,
          child: Semantics(
            label: mark.label,
            child: Container(
              key: ValueKey<String>('chatCardKind-$_id'),
              width: kindBadge.r,
              height: kindBadge.r,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: mark.ink,
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: kindRing.r),
              ),
              child: Icon(mark.icon, size: kindGlyph.r, color: Colors.white),
            ),
          ),
        ),
      ],
    );
  }

  /// Their picture once the thread names one; else the first letter of their name (a person glyph for none, or for a name that
  /// is really a number); a deleted account's, the person-off mark.
  Widget _avatar(String name, bool gone) {
    final double radius = 20.r;
    if (gone) {
      return CircleAvatar(
        key: ValueKey<String>('chatCardAvatar-$_id'),
        radius: radius,
        backgroundColor: Colors.black12,
        child: Icon(Icons.person_off_outlined, size: 19.r, color: AppTheme.textFaint),
      );
    }
    final String picture = thread.otherImageUrl(myPhone).trim();
    if (picture.isNotEmpty) {
      return ClipOval(
        key: ValueKey<String>('chatCardAvatar-$_id'),
        child: RemoteImage(url: picture, width: radius * 2, height: radius * 2, fallbackIcon: Icons.person, backgroundColor: AppTheme.tint),
      );
    }
    final String trimmed = name.trim();
    final String? initial = trimmed.isEmpty || RegExp(r'[0-9+]').hasMatch(trimmed.characters.first) ? null : trimmed.characters.first;
    // One light green disc, read or not: a solid green one on every unread card was more green on the page, not more meaning.
    return CircleAvatar(
      key: ValueKey<String>('chatCardAvatar-$_id'),
      radius: radius,
      backgroundColor: AppTheme.tint.withValues(alpha: 0.8),
      child: initial == null
          ? Icon(Icons.person, size: 20.r, color: AppTheme.accent)
          : Text(initial, style: TextStyle(color: AppTheme.accent, fontSize: 15.r, fontWeight: FontWeight.bold)),
    );
  }

  static bool _hasPersonLine(ChatPerson p) => p.city.isNotEmpty || p.ratingAvg != null || p.trades.isNotEmpty;

  /// The person in one quiet line (PLAN §19.5): city · ★ rating (count) · up to three trades, each part dropped with its dot.
  Widget _personLine(ChatPerson p) {
    final TextStyle quiet = TextStyle(fontSize: 11.r, color: AppTheme.textSecondary);
    final List<InlineSpan> parts = <InlineSpan>[];
    void dot() => parts.add(TextSpan(text: ' · ', style: quiet));
    if (p.city.isNotEmpty) parts.add(TextSpan(text: p.city, style: quiet));
    final double? avg = p.ratingAvg;
    if (avg != null) {
      if (parts.isNotEmpty) dot();
      parts.add(WidgetSpan(alignment: PlaceholderAlignment.middle, child: Icon(Icons.star_rounded, size: 12.r, color: _amber)));
      parts.add(TextSpan(text: ' ${avg.toStringAsFixed(1)} (${p.ratingCount})', style: quiet));
    }
    if (p.trades.isNotEmpty) {
      if (parts.isNotEmpty) dot();
      parts.add(TextSpan(text: p.trades.join(' · '), style: quiet));
    }
    return Text.rich(TextSpan(children: parts), key: ValueKey<String>('chatCardPerson-$_id'), maxLines: 1, overflow: TextOverflow.ellipsis);
  }

  /// The least share of the panel's row the title keeps beside the price: below it, the price takes a line of its own.
  static const double _titleFloor = 0.3;

  static TextStyle get _priceStyle => TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold, color: AppTheme.accent);

  /// The panels' light grey (a listing's, a sponsored ad's): on the white card it sets what the chat is about apart from the
  /// conversation, and leaves the status chip the one colour in it.
  static Color get panelFill => Colors.black.withValues(alpha: 0.035);

  /// An unread card's wash and edge: the brand's light green over white, and its green at a little over half, so a card with a
  /// message not read stands out of the list at a glance (the owner, 14 Nov 2026: «… should be highlighted»).
  static Color get unreadFill => AppTheme.tint.withValues(alpha: 0.42);
  static Color get unreadEdge => AppTheme.accent.withValues(alpha: 0.6);

  /// What a listing chat is about, in ONE row (the owner, 14 Nov 2026): the kind's icon and the title, then its price, then the
  /// status at the end of the row. The price follows its title, never floating in what the row leaves. The title gives way first,
  /// cut at its end. The price is never cut (LESSONS 2620: an ellipsis on a number reads as another number), so when the row cannot
  /// hold it whole beside a title of at least [_titleFloor] of the row (a long price, a large text size), it takes a line of its own
  /// under the title. A server before `about` names the title alone.
  Widget _listingPanel(ChatAbout? about) {
    final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
    final String title = about != null && about.title.isNotEmpty
        ? about.title
        : (thread.projectSummary.trim().isNotEmpty ? thread.projectSummary.trim() : (kind == null ? '' : chatAboutUntitled(kind)));
    final ChatCardChip? status = about == null ? null : chatStatusChip(about, closedAs: thread.closedAs);
    final String price = about == null ? '' : chatPrice(about);
    return Container(
      key: ValueKey<String>('chatCardPanel-$_id'),
      padding: EdgeInsets.fromLTRB(10.w, 8.h, 10.w, 8.h),
      decoration: BoxDecoration(color: panelFill, borderRadius: BorderRadius.circular(10.r)),
      child: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints row) {
          final double gap = 8.w;
          final Widget head = Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(kind == null ? Icons.assignment_outlined : chatAboutIcon(kind), size: 14.r, color: AppTheme.accent),
              SizedBox(width: 5.w),
              Flexible(
                child: Text(
                  title,
                  key: ValueKey<String>('chatCardTitle-$_id'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                ),
              ),
            ],
          );
          final Widget? chip = status == null
              ? null
              : Padding(
                  padding: EdgeInsetsDirectional.only(start: gap),
                  child: _Chip(status, key: ValueKey<String>('chatCardStatus-$_id')),
                );
          final Widget? priced = price.isEmpty
              ? null
              : Text(price, key: ValueKey<String>('chatCardPrice-$_id'), softWrap: true, style: _priceStyle);
          final double needed = 14.r +
              5.w +
              row.maxWidth * _titleFloor +
              (price.isEmpty ? 0 : gap + _lineWidth(context, price, _priceStyle) + 1) +
              (status == null ? 0 : gap + _Chip.widthOf(context, status));
          if (priced == null || needed <= row.maxWidth) {
            // The title and its price together at the start, the status at the end: what the row leaves sits between them.
            return Row(
              children: <Widget>[
                Expanded(
                  child: Row(
                    children: <Widget>[
                      Flexible(child: head),
                      if (priced != null) Padding(padding: EdgeInsetsDirectional.only(start: gap), child: priced),
                    ],
                  ),
                ),
                if (chip != null) chip,
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(children: <Widget>[Expanded(child: head), if (chip != null) chip]),
              SizedBox(height: 3.h),
              priced,
            ],
          );
        },
      ),
    );
  }

  /// A sponsored ad's chat (PLAN §19.5): the ad in one tight line, «بخصوص الإعلان: ‹title›» or «بخصوص إعلانك: ‹title›», and its
  /// status. Never a deal or a closed footer: a people chat is a normal chat.
  Widget _adPanel(ChatAboutSponsoredAd? ad) {
    final bool mine = ad?.mine ?? false;
    final String title = ad != null && ad.title.isNotEmpty ? ad.title : thread.projectSummary.trim();
    final ChatCardChip? status = ad == null ? null : chatStatusChip(ad);
    return Container(
      key: ValueKey<String>('chatCardAd-$_id'),
      padding: EdgeInsets.fromLTRB(10.w, 7.h, 10.w, 7.h),
      decoration: BoxDecoration(color: panelFill, borderRadius: BorderRadius.circular(10.r)),
      child: Row(
        children: <Widget>[
          Icon(chatAboutIcon(ChatAdvertKind.sponsoredAd), size: 14.r, color: AppTheme.accent),
          SizedBox(width: 5.w),
          // One line: the lead and the title, cut at its end when the row is narrow (a large text size), the status kept whole.
          Expanded(
            child: Text.rich(
              TextSpan(children: <InlineSpan>[
                TextSpan(
                  text: mine ? 'بخصوص إعلانك: ' : '${chatAboutLead(ChatAdvertKind.sponsoredAd)}: ',
                  style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
                ),
                TextSpan(
                  text: title,
                  style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
              ]),
              key: ValueKey<String>('chatCardAdTitle-$_id'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          if (status != null) ...<Widget>[
            SizedBox(width: 6.w),
            _Chip(status, key: ValueKey<String>('chatCardAdStatus-$_id')),
          ],
        ],
      ),
    );
  }

  /// A chat about no listing that was opened with a label (a migrated one's old project): one faint line with no link, since it
  /// names nothing that still exists (PLAN §19.5).
  Widget _labelLine() => Row(
        key: ValueKey<String>('chatCardLabel-$_id'),
        children: <Widget>[
          Icon(Icons.history_rounded, size: 12.r, color: AppTheme.textFaint),
          SizedBox(width: 4.w),
          Expanded(
            child: Text(
              'بخصوص: ${thread.projectSummary.trim()}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ),
        ],
      );
}

/// A chip of the card (PLAN §11.2; the approved render's): 10.5 w600 in its ink, on its ink at a tenth, an icon of 11 before it.
class _Chip extends StatelessWidget {
  const _Chip(this.chip, {super.key, this.fill, this.shrinks = false});

  final ChatCardChip chip;
  final Color? fill;

  /// Whether its word may be cut with an ellipsis: only where the box around it is bounded (the role, capped by its row).
  final bool shrinks;

  static TextStyle _styleOf(ChatCardChip chip) => TextStyle(fontSize: 10.5.r, fontWeight: FontWeight.w600, color: chip.ink);

  /// The width [chip] draws at, whole: its padding, its icon and its word at the reader's text size (the listing row measures it).
  static double widthOf(BuildContext context, ChatCardChip chip) =>
      16.w + (chip.icon == null ? 0 : 11.r + 3.w) + _lineWidth(context, chip.label, _styleOf(chip));

  TextStyle get _style => _styleOf(chip);

  @override
  Widget build(BuildContext context) => Container(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
        decoration: BoxDecoration(color: fill ?? chip.ink.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(10.r)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (chip.icon != null) ...<Widget>[Icon(chip.icon, size: 11.r, color: chip.ink), SizedBox(width: 3.w)],
            // A few words, kept whole: what gives way in a narrow row is the name or the title beside it.
            if (shrinks)
              Flexible(child: Text(chip.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: _style))
            else
              Text(chip.label, maxLines: 1, style: _style),
          ],
        ),
      );
}
