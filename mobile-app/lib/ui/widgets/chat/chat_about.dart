// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/chat_thread_model.dart';
import '../../../styles/app_theme.dart';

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

/// The same, for an advert whose title the conversation does not hold.
String _untitled(ChatAdvertKind kind) {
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
  return title.isEmpty ? _untitled(kind) : '${chatAboutLead(kind)}: $title';
}

/// The room's band under its header: what this conversation is about, and a tap that opens it ([onTap]; none, no chevron).
class ChatAboutBand extends StatelessWidget {
  const ChatAboutBand({super.key, required this.thread, this.onTap});

  final ChatThreadModel thread;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final ChatAdvertKind? kind = ChatAdvertKind.of(thread.advertKind);
    final String line = chatAboutLine(thread);
    if (kind == null || line.isEmpty) return const SizedBox.shrink();
    return Material(
      key: const ValueKey<String>('chatAboutBand'),
      color: AppTheme.tint.withValues(alpha: 0.35),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
          child: Row(
            children: <Widget>[
              Icon(chatAboutIcon(kind), size: 16.r, color: AppTheme.accent),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  line,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                ),
              ),
              if (onTap != null) Icon(Icons.chevron_left_rounded, size: 18.r, color: AppTheme.textSecondary),
            ],
          ),
        ),
      ),
    );
  }
}
