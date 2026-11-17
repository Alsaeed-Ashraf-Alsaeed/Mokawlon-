// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/chat_about_model.dart';
import '../../../data/models/chat_thread_model.dart';
import '../../../data/models/my_offer.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart' show formatRiyals;

// WHAT A CONVERSATION IS ABOUT (0436; the owner, 12 Nov 2026, first-hand: «the chat is based on the listing, not the user … with every
// listing chat you have to open a new chat, and in the chat card you have to write that the chat is linked to this listing»). Two
// people have one conversation per advert, so one person can be on several cards: each card, and the room it opens, names its
// advert. Drawn from the thread the list and the room already read: no read of its own.

/// «بخصوص العقار» and its kin: the line's lead, for a conversation about one advert of [kind].
String chatAboutLead(ChatAdvertKind kind) {
  switch (kind) {
    case ChatAdvertKind.property:
      return 'بخصوص العقار';
    case ChatAdvertKind.listing:
      return 'بخصوص السلعة';
    case ChatAdvertKind.sponsoredAd:
      return 'بخصوص الإعلان';
    case ChatAdvertKind.request:
      return 'بخصوص المشروع';
  }
}

/// The same, for an advert whose title the conversation does not hold: the card's panel says it where it has no title.
String chatAboutUntitled(ChatAdvertKind kind) {
  switch (kind) {
    case ChatAdvertKind.property:
      return 'بخصوص عقار';
    case ChatAdvertKind.listing:
      return 'بخصوص سلعة';
    case ChatAdvertKind.sponsoredAd:
      return 'بخصوص إعلان';
    case ChatAdvertKind.request:
      return 'بخصوص مشروع';
  }
}

IconData chatAboutIcon(ChatAdvertKind kind) {
  switch (kind) {
    case ChatAdvertKind.property:
      return Icons.home_work_outlined;
    case ChatAdvertKind.listing:
      return Icons.storefront_outlined;
    case ChatAdvertKind.sponsoredAd:
      return Icons.campaign_outlined;
    case ChatAdvertKind.request:
      return Icons.assignment_outlined;
  }
}

/// What a conversation's card and room say it is about: «بخصوص العقار: فيلا في النرجس», the advert's title as it was when the
/// conversation was opened ([ChatThreadModel.projectSummary]); '' for the pair's general conversation, which is about no advert.
String chatAboutLine(ChatThreadModel thread) {
  final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
  if (kind == null || !thread.isAboutAdvert) return '';
  final String title = thread.projectSummary.trim();
  return title.isEmpty ? chatAboutUntitled(kind) : '${chatAboutLead(kind)}: $title';
}

/// The hire on a project's conversation, as the room's top card says it in its offer row, under the project's ([chatOfferLabel];
/// the owner, 17 Nov 2026, first-hand:
/// «now the chat should open between them with on top about this project»): «مقبول - جارٍ» or «مقبول - مكتمل», «عروضي»'s own
/// words for the contractor party's hire as the thread names it (`about.hire`), with the price the customer accepted
/// (`about.agreedPrice`) where the hire carries one. '' for anything else: no hire, a cancelled one (the room says the project
/// was cancelled on its own), or a conversation about no project.
String chatHireLine(ChatThreadModel thread) {
  final ChatAbout? about = thread.about;
  if (about is! ChatAboutRequest) return '';
  final String state = switch (about.hire) {
    'hired' => OfferFilter.accepted.label,
    'done' => OfferFilter.done.label,
    _ => '',
  };
  if (state.isEmpty) return '';
  final num? price = about.agreedPrice;
  return price == null ? state : '$state · السعر المتفق عليه ${formatRiyals(price)}';
}

/// The top card's second row, under the project's (the owner, 17 Nov 2026, first-hand: «you have to add a small card on the top
/// of the chat like the one that navigates to the projects details the new one below it should navigate to the contractor offer
/// card»): the offer this conversation's contractor made on the project, named as the page it opens is named. To the
/// contractor, their own quote's page.
const String kChatMyOffer = 'عرضي على هذا المشروع';

/// The same, to the project's customer once this contractor is the hire: «العرض المقبول», the accepted offer's page.
const String kChatAcceptedOffer = 'العرض المقبول';

/// The same, to the project's customer before that: every offer on the project, this contractor's in view.
const String kChatContractorOffer = 'عرض المقاول';

/// The offer row's words for [thread] ([kChatMyOffer], [kChatAcceptedOffer], [kChatContractorOffer]), '' where the card draws
/// none: a conversation about no project, or about one this conversation's contractor made no offer on (J1/J3 `about.quote`
/// and `about.hire` both empty). `about.mine` says which side reads it: the project's customer, or the contractor.
String chatOfferLabel(ChatThreadModel thread) {
  final ChatAbout? about = thread.about;
  if (about is! ChatAboutRequest || (about.quote.isEmpty && about.hire.isEmpty)) return '';
  if (!about.mine) return kChatMyOffer;
  return about.hire.isEmpty ? kChatContractorOffer : kChatAcceptedOffer;
}

/// What this conversation is about, and a tap that opens it ([onTap]; none, no chevron): the FIRST ROW of the room's top card, with
/// the deal under it in the same card (DealStrip's header; owner, 13 Nov 2026: «… in the same card as the property about this»).
/// On a project with an offer between the two ([chatOfferLabel]), a second row under it, like it: the offer, with the hire's
/// state and price where there is one ([chatHireLine]), and a tap that opens it ([onOfferTap]; none, no chevron).
class ChatAboutBand extends StatelessWidget {
  const ChatAboutBand({super.key, required this.thread, this.onTap, this.onOfferTap});

  final ChatThreadModel thread;
  final VoidCallback? onTap;
  final VoidCallback? onOfferTap;

  static const Color _hiredInk = Color(0xFF2E7D32);

  @override
  Widget build(BuildContext context) {
    final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
    final String line = chatAboutLine(thread);
    if (kind == null || line.isEmpty) return const SizedBox.shrink();
    final Widget about = _row(
      key: const ValueKey<String>('chatAboutBand'),
      icon: chatAboutIcon(kind),
      text: line,
      onTap: onTap,
    );
    final String offer = chatOfferLabel(thread);
    if (offer.isEmpty) return about;
    final String hire = chatHireLine(thread);
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        about,
        // The card's own hairline between rows (DealStrip's).
        Divider(height: 1, thickness: 1, color: AppTheme.accent.withValues(alpha: 0.14)),
        _row(
          key: const ValueKey<String>('chatOfferRow'),
          icon: hire.isEmpty ? Icons.request_quote_outlined : Icons.handshake_outlined,
          text: offer,
          textKey: const ValueKey<String>('chatOfferLabel'),
          onTap: onOfferTap,
          under: hire.isEmpty
              ? null
              : Row(
                  children: <Widget>[
                    Icon(Icons.check_circle, size: 15.r, color: _hiredInk),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Text(
                        hire,
                        key: const ValueKey<String>('chatHireLine'),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: _hiredInk),
                      ),
                    ),
                  ],
                ),
        ),
      ],
    );
  }

  /// One row of the card: its icon, its words on one line, the chevron where it opens something, and [under] it a line more.
  Widget _row({
    required Key key,
    required IconData icon,
    required String text,
    required VoidCallback? onTap,
    Key? textKey,
    Widget? under,
  }) {
    return Material(
      key: key,
      color: AppTheme.tint.withValues(alpha: 0.35),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 9.h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Icon(icon, size: 17.r, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      text,
                      key: textKey,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                  ),
                  if (onTap != null) Icon(Icons.chevron_left_rounded, size: 18.r, color: AppTheme.textSecondary),
                ],
              ),
              if (under != null) ...<Widget>[
                SizedBox(height: 5.h),
                under,
              ],
            ],
          ),
        ),
      ),
    );
  }
}
