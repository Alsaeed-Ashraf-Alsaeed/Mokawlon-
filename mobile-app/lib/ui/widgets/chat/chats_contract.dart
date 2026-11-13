// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// THE CONTRACT LINE (owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your contract with the user»,
/// «that chatting with the user is the contract», then «not in the chat . if should be in the main chats cards in the top it has
/// to be this is the contract»): what the card at the top of the chats page says, above every conversation. Not inside a room.
const String chatsContractText = 'محادثتك مع المستخدم هي العقد بينكما';

/// One card at the top of the chats page, under its title and above the conversations, whatever the list holds: a skeleton
/// while it loads, the conversations, an empty list or a failed read. Read cost: none, the words are fixed.
class ChatsContractCard extends StatelessWidget {
  const ChatsContractCard({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      key: const ValueKey<String>('chatsContract'),
      padding: EdgeInsets.fromLTRB(12.w, 2.h, 12.w, 6.h),
      child: Container(
        padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
        decoration: BoxDecoration(
          color: AppTheme.tint.withValues(alpha: 0.35),
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: AppTheme.accent.withValues(alpha: 0.25)),
        ),
        child: Row(
          children: <Widget>[
            // A signed paper: the conversation is the agreement.
            Icon(Icons.history_edu_outlined, size: 18.r, color: AppTheme.accent),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                chatsContractText,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.5.r,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
