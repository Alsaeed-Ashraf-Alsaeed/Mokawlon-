// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/listings_api.dart' show listingJsonFromApi;
import '../../../data/api/places_api.dart' show PlaceCity, PlaceDistrict, PlaceNames;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/chat_about_model.dart';
import '../../../data/models/chat_tab.dart';
import '../../../data/models/chat_thread_model.dart';
import '../../../data/models/listing_model.dart';
import '../../../data/models/property_model.dart';
import '../../../data/projects/project_schema.dart' show projectTypeSpec;
import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';
import '../../pages/public_profile_page.dart' show kPublicContractor, kPublicCustomer;
import '../asked_service_status.dart' show askedServiceStatusColor;
import '../home/animations.dart';
import '../home/remote_image.dart';
import '../notifications/arabic_relative_time.dart';
import '../properties/property_card.dart' show propertyMetaLine, propertyPriceLabel;
import '../request/budget_chip.dart';
import 'chat_about.dart';

// ONE CONVERSATION'S CARD ON THE CHATS PAGE (the owner, 13 Nov 2026, first-hand: «all these details should appear in the chats page
// in the cards» ~17:42; «3-no photos neede the card is compact but has more detaisl» ~18:10; «good the compact looks good» ~18:13;
// the people tab ~18:38). The approved compact card (PLAN §18, §19.5; m2m3/chats-plan/preview/compact-*.png and people/people-*.png):
// the conversation first (who, their role, when, the last message, unread), then what it is about in one tight panel: a listing's
// kind, title and status, its facts and place, its price, the deal or the hire between the two, and in «مغلقة» whether the chat
// goes on; or, for a chat about no listing, the person in one quiet line (city, rating, trades), a sponsored ad's one line, or a
// loaded chat's old label. No photo. Every word of a listing comes from the board cards' own helpers, every place from the place
// catalogue (named once, by the store), and nothing a card shows is read for it: J1 and J3 carry it. Never a phone or a licence.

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

/// Who the other person is to the caller, in one word (PLAN §7, §19.5): on a property or a good, «المعلن» who published it, or
/// «مهتم» who wrote about the caller's; on a project, «العميل» or «مقاول»; on a chat about no listing, the person's public kind,
/// in the public profile's own words. '' when the card cannot tell (a server before `about` and `person`).
String chatRoleWord(ChatThreadModel thread) {
  final ChatAbout? about = thread.about;
  if (thread.tabKind == ChatTabKind.people) {
    final ChatPerson? person = thread.person;
    return person == null ? '' : (person.contractor ? kPublicContractor : kPublicCustomer);
  }
  if (about == null) return '';
  if (about is ChatAboutRequest) return about.mine ? 'مقاول' : 'العميل';
  return about.mine ? 'مهتم' : 'المعلن';
}

/// The status chip of a listing (PLAN §11.2), or null: a status this build does not know draws none. Each kind's own words, the
/// board's where it has them; the closed family carries a lock (the deal's green to the pair it closed for, its red to the rest).
ChatCardChip? chatStatusChip(ChatAbout about, {String closedAs = ''}) {
  final Color settled = closedAs == ChatThreadModel.agreed ? kChatConfirmedInk : kChatDeclinedInk;
  switch (about.status) {
    case ChatAboutStatus.none:
      return null;
    case ChatAboutStatus.live:
      return ChatCardChip(PropertyDealStatus.available.label, AppTheme.accent);
    case ChatAboutStatus.reserved:
      return ChatCardChip(PropertyDealStatus.reserved.label, _amber);
    case ChatAboutStatus.closed:
      if (about is ChatAboutRequest) return ChatCardChip(AskedServiceStatus.closed.label, kChatDeclinedInk, icon: Icons.lock_outline);
      return ChatCardChip(_closedWord(about), settled, icon: Icons.lock_outline);
    case ChatAboutStatus.sold:
      return ChatCardChip(ListingDealStatus.sold.label, settled, icon: Icons.lock_outline);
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

/// A closed property by how it was offered: the deal's own verb (deal_outcome.dart's «تم البيع إلى» / «تم التأجير إلى»).
String _closedWord(ChatAbout about) {
  final PropertyOfferGroup? group = about is ChatAboutProperty ? _offerGroupOf(about) : null;
  switch (group) {
    case PropertyOfferGroup.sale:
      return 'تم البيع';
    case PropertyOfferGroup.rent:
      return 'تم التأجير';
    case PropertyOfferGroup.wanted:
    case PropertyOfferGroup.other:
    case null:
      return 'تمت الصفقة';
  }
}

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
      }, _noPlaces),
      id: '',
    );

final PlaceNames _noPlaces = PlaceNames(regions: const <int, String>{}, cities: const <int, PlaceCity>{}, districts: const <int, PlaceDistrict>{});

/// The facts and place line (PLAN §11.2), in the board's words, each part dropped when it is not known: a property's type, offer,
/// rooms and area; a good's condition and category; a project's type, its quotes and «عاجل» while it is open; then the city and
/// the district. Nothing for a listing withdrawn or removed (PLAN §6.3).
List<String> chatFacts(ChatAbout about) {
  if (about.status.bare) return const <String>[];
  final List<String> parts;
  switch (about) {
    case ChatAboutProperty():
      final PropertyOfferType? type = _offerTypeOf(about);
      final PropertyOfferGroup? group = _offerGroupOf(about);
      parts = <String>[
        kPropertyTypes[about.propertyType]?.label ?? '',
        type?.label ?? group?.label ?? '',
        propertyMetaLine(_property(about)),
        about.city,
        about.district,
      ];
    case ChatAboutListing():
      final Listing listing = _listing(about);
      parts = <String>[listing.metaLine, listing.spec?.label ?? '', about.city, about.district];
    case ChatAboutRequest():
      parts = <String>[
        projectTypeSpec(about.projectTypeKey)?.label ?? '',
        if (about.applicationsCount > 0) '${about.applicationsCount} متقدم',
        if (about.isUrgent && about.status == ChatAboutStatus.open) 'عاجل',
        about.city,
        about.district,
      ];
    case ChatAboutSponsoredAd():
      parts = <String>[about.city];
  }
  return parts.map((String p) => p.trim()).where((String p) => p.isNotEmpty).toList();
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

/// The deal between the two (a property, a good) or where the contractor of a project chat stands (PLAN §11.2): «بانتظار
/// التأكيد», «تم الاتفاق», «لم يتم التأكيد»; «اكتمل العمل» only for a hire that is done, «تم التعاقد» for one in force, else the
/// contractor's quote waiting. Null for none, and for a withdrawn or lapsed proposal.
ChatCardChip? chatDealChip(ChatAbout about) {
  switch (about) {
    case ChatAboutProperty(:final ChatDeal? deal):
    case ChatAboutListing(:final ChatDeal? deal):
      switch (deal?.state) {
        case ChatDealState.proposed:
          return ChatCardChip('بانتظار التأكيد', AppTheme.accent, icon: Icons.hourglass_top_rounded);
        case ChatDealState.confirmed:
          return const ChatCardChip('تم الاتفاق', kChatConfirmedInk, icon: Icons.task_alt);
        case ChatDealState.declined:
          return const ChatCardChip('لم يتم التأكيد', kChatDeclinedInk, icon: Icons.highlight_off_outlined);
        case ChatDealState.withdrawn:
        case ChatDealState.voided:
        case null:
          return null;
      }
    case ChatAboutRequest():
      if (about.hire == 'done') return const ChatCardChip('اكتمل العمل', kChatConfirmedInk, icon: Icons.verified_outlined);
      if (about.hire == 'hired') return ChatCardChip('تم التعاقد', AppTheme.accent, icon: Icons.handshake_outlined);
      if (about.quote == 'pending') {
        return ChatCardChip(about.mine ? 'عرض بانتظار الرد' : 'عرضك بانتظار الرد', _amber, icon: Icons.request_quote_outlined);
      }
      return null;
    case ChatAboutSponsoredAd():
      return null;
  }
}

/// In «مغلقة»: whether the chat goes on (PLAN §11.2): «المحادثة مستمرة» for the pair who agreed, «للقراءة فقط» for everyone else.
/// Null while it is open. Neutral words: a project cancelled after a hire has an agreed pair too.
ChatCardChip? chatFooterChip(ChatThreadModel thread) {
  switch (thread.closedAs) {
    case ChatThreadModel.agreed:
      return const ChatCardChip('المحادثة مستمرة', kChatConfirmedInk, icon: Icons.forum_outlined);
    case ChatThreadModel.readOnly:
      return const ChatCardChip('للقراءة فقط', AppTheme.textFaint, icon: Icons.lock_outline);
  }
  return null;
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
          padding: EdgeInsets.fromLTRB(12.w, 9.h, 12.w, 9.h),
          decoration: BoxDecoration(
            color: isUnread ? AppTheme.tint.withValues(alpha: 0.22) : Colors.white,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: AppTheme.accent.withValues(alpha: isUnread ? 0.40 : 0.16)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              _conversation(unread),
              if (!people) ...<Widget>[
                SizedBox(height: 7.h),
                _listingPanel(about),
              ] else if (about is ChatAboutSponsoredAd || (about == null && thread.advertKind == ChatAdvertKind.sponsoredAd.wire)) ...<Widget>[
                SizedBox(height: 7.h),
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
        Padding(padding: EdgeInsets.only(top: 1.h), child: _avatar(name, isUnread, gone)),
        SizedBox(width: 8.w),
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
                              fontSize: 13.r,
                              fontWeight: isUnread ? FontWeight.bold : FontWeight.w600,
                              color: gone ? AppTheme.textFaint : AppTheme.textPrimary,
                            ),
                          ),
                        ),
                        if (role.isNotEmpty) ...<Widget>[
                          SizedBox(width: 5.w),
                          ConstrainedBox(
                            constraints: BoxConstraints(maxWidth: row.maxWidth * 0.6),
                            child: _Chip(
                              ChatCardChip(role, AppTheme.accent),
                              key: ValueKey<String>('chatCardRole-$_id'),
                              fill: AppTheme.tint.withValues(alpha: 0.7),
                              shrinks: true,
                            ),
                          ),
                        ],
                        if (person?.verified ?? false) ...<Widget>[
                          SizedBox(width: 4.w),
                          Icon(Icons.verified_rounded, key: ValueKey<String>('chatCardVerified-$_id'), size: 14.r, color: AppTheme.accent),
                        ],
                        if (person?.nafathVerified ?? false) ...<Widget>[
                          SizedBox(width: 3.w),
                          Icon(Icons.shield_outlined, key: ValueKey<String>('chatCardNafath-$_id'), size: 14.r, color: AppTheme.accent),
                        ],
                      ],
                    ),
                    ),
                  ),
                  SizedBox(width: 6.w),
                  // When, not just what. A conversation list with no times cannot be scanned for the one that moved.
                  Text(
                    arabicRelativeTime(thread.lastMessageAt),
                    key: ValueKey<String>('chatCardTime-$_id'),
                    style: TextStyle(
                      fontSize: 10.r,
                      color: isUnread ? AppTheme.accent : AppTheme.textFaint,
                      fontWeight: isUnread ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                ],
              ),
              if (person != null && _hasPersonLine(person)) ...<Widget>[
                SizedBox(height: 1.h),
                _personLine(person),
              ],
              SizedBox(height: 2.h),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      thread.lastMessageText.isEmpty ? 'لا توجد رسائل بعد' : thread.lastMessageText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11.5.r, color: isUnread ? AppTheme.textPrimary : AppTheme.textSecondary),
                    ),
                  ),
                  if (isUnread)
                    Container(
                      key: ValueKey<String>('chatCardUnread-$_id'),
                      constraints: BoxConstraints(minWidth: 18.r),
                      padding: EdgeInsets.symmetric(horizontal: 5.w, vertical: 1.h),
                      decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(20.r)),
                      child: Text(
                        unread > 99 ? '99+' : '$unread',
                        // A numeral: kept LTR so bidi reordering cannot turn "99+" into "+99".
                        textDirection: TextDirection.ltr,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.white, fontSize: 10.r, fontWeight: FontWeight.bold, height: 1.3),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// Their picture once the thread names one; else the first letter of their name (a person glyph for none, or for a name that
  /// is really a number); a deleted account's, the person-off mark.
  Widget _avatar(String name, bool isUnread, bool gone) {
    final double radius = 15.r;
    if (gone) {
      return CircleAvatar(
        key: ValueKey<String>('chatCardAvatar-$_id'),
        radius: radius,
        backgroundColor: Colors.black12,
        child: Icon(Icons.person_off_outlined, size: 15.r, color: AppTheme.textFaint),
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
    final Color ink = isUnread ? Colors.white : AppTheme.accent;
    return CircleAvatar(
      key: ValueKey<String>('chatCardAvatar-$_id'),
      radius: radius,
      backgroundColor: isUnread ? AppTheme.accent : AppTheme.tint.withValues(alpha: 0.8),
      child: initial == null
          ? Icon(Icons.person, size: 16.r, color: ink)
          : Text(initial, style: TextStyle(color: ink, fontSize: 12.5.r, fontWeight: FontWeight.bold)),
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

  /// What a listing chat is about (PLAN §11.2, compact): the kind's icon, the title and its status; its facts and place; its
  /// price, never cut, with the deal or the hire, and in «مغلقة» whether the chat goes on. A server before `about` names the
  /// title alone.
  Widget _listingPanel(ChatAbout? about) {
    final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
    final String title = about != null && about.title.isNotEmpty
        ? about.title
        : (thread.projectSummary.trim().isNotEmpty ? thread.projectSummary.trim() : (kind == null ? '' : chatAboutUntitled(kind)));
    final ChatCardChip? status = about == null ? null : chatStatusChip(about, closedAs: thread.closedAs);
    final List<String> facts = about == null ? const <String>[] : chatFacts(about);
    final String price = about == null ? '' : chatPrice(about);
    final ChatCardChip? deal = about == null ? null : chatDealChip(about);
    final ChatCardChip? footer = chatFooterChip(thread);
    final List<Widget> chips = <Widget>[
      if (deal != null) _Chip(deal, key: ValueKey<String>('chatCardDeal-$_id')),
      if (footer != null) _Chip(footer, key: ValueKey<String>('chatCardFooter-$_id')),
    ];
    return Container(
      key: ValueKey<String>('chatCardPanel-$_id'),
      padding: EdgeInsets.fromLTRB(9.w, 7.h, 9.w, 7.h),
      decoration: BoxDecoration(color: AppTheme.tint.withValues(alpha: 0.30), borderRadius: BorderRadius.circular(9.r)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(kind == null ? Icons.assignment_outlined : chatAboutIcon(kind), size: 13.r, color: AppTheme.accent),
              SizedBox(width: 5.w),
              Expanded(
                child: Text(
                  title,
                  key: ValueKey<String>('chatCardTitle-$_id'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
              ),
              if (status != null) ...<Widget>[
                SizedBox(width: 6.w),
                _Chip(status, key: ValueKey<String>('chatCardStatus-$_id')),
              ],
            ],
          ),
          if (facts.isNotEmpty) ...<Widget>[
            SizedBox(height: 3.h),
            Text(
              facts.join(' · '),
              key: ValueKey<String>('chatCardFacts-$_id'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
            ),
          ],
          if (price.isNotEmpty || chips.isNotEmpty) ...<Widget>[
            SizedBox(height: 4.h),
            if (price.isEmpty)
              Align(alignment: AlignmentDirectional.centerEnd, child: Wrap(spacing: 5.w, runSpacing: 4.h, children: chips))
            else
              // The price whole, never cut: a run of its own when the chips leave it no room, and over two lines when it needs
              // them (LESSONS 2620: an ellipsis on a number reads as another number).
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 6.w,
                runSpacing: 4.h,
                children: <Widget>[
                  Text(
                    price,
                    key: ValueKey<String>('chatCardPrice-$_id'),
                    softWrap: true,
                    style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                  ),
                  if (chips.isNotEmpty) Wrap(spacing: 5.w, runSpacing: 4.h, children: chips),
                ],
              ),
          ],
        ],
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
      padding: EdgeInsets.fromLTRB(9.w, 6.h, 9.w, 6.h),
      decoration: BoxDecoration(color: AppTheme.tint.withValues(alpha: 0.30), borderRadius: BorderRadius.circular(9.r)),
      child: Row(
        children: <Widget>[
          Icon(chatAboutIcon(ChatAdvertKind.sponsoredAd), size: 13.r, color: AppTheme.accent),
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

  TextStyle get _style => TextStyle(fontSize: 10.5.r, fontWeight: FontWeight.w600, color: chip.ink);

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
