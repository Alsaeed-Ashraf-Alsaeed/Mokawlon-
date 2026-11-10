// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/chat_unread.dart';

/// A red count on the «المحادثات» tab's icon (owner, 10 Nov 2026): the unread total, «99+» above 99,
/// and nothing at all at zero. It listens to [ChatUnread] and reads nothing itself.
class ChatUnreadBadge extends StatelessWidget {
  const ChatUnreadBadge({super.key, required this.child, this.source});

  final Widget child;

  /// The counter; the app's shared one when null.
  final ChatUnread? source;

  @override
  Widget build(BuildContext context) {
    final ChatUnread counter = source ?? ChatUnread.shared;
    return ListenableBuilder(
      listenable: counter,
      builder: (BuildContext context, Widget? _) {
        final String? label = counter.label;
        if (label == null) return child;
        return Badge(
          key: const ValueKey<String>('chatUnreadBadge'),
          backgroundColor: Colors.red.shade600,
          textColor: Colors.white,
          textStyle: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, height: 1),
          label: Text(label),
          child: child,
        );
      },
    );
  }
}
