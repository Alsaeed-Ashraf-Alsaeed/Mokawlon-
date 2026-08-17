import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../logic/moderation/blocked_users.dart';
import '../../main.dart' show userPhone;
import '../../styles/my_style.dart';

/// "الحسابات المحظورة" — the list of everyone this device has blocked, with an
/// unblock beside each one.
///
/// Guideline 1.2 asks for a way to block abusive users; a block a user cannot
/// find again or undo reads as a bug to a reviewer, and the block confirmation
/// dialog promises this screen exists by name.
///
/// Listens to [BlockedUsers] directly rather than going through a cubit: the
/// list is a local set, and an unblock has to remove the row immediately.
class BlockedAccountsPage extends StatelessWidget {
  const BlockedAccountsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: MyStyles.c2,
          title: Text('الحسابات المحظورة', style: MyStyles.textsmall),
        ),
        body: AnimatedBuilder(
          animation: BlockedUsers.instance,
          builder: (BuildContext context, Widget? _) {
            final List<String> blocked = BlockedUsers.instance.all;

            if (blocked.isEmpty) {
              return Center(
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: 32.w),
                  child: Text(
                    'لم تقم بحظر أي حساب.\nيمكنك حظر أي حساب من زر الخيارات '
                    'الموجود على ملفه الشخصي أو على إعلاناته.',
                    textAlign: TextAlign.center,
                    style: MyStyles.textsmall
                        .copyWith(color: Colors.black54, fontSize: 15.r),
                  ),
                ),
              );
            }

            return ListView.separated(
              padding: EdgeInsets.symmetric(vertical: 8.h),
              itemCount: blocked.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (BuildContext context, int index) {
                final String phone = blocked[index];
                return ListTile(
                  leading: Icon(Icons.block, color: Colors.red, size: 22.r),
                  title: Text(
                    phone,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.right,
                    style: MyStyles.textsmall
                        .copyWith(color: Colors.black, fontSize: 15.r),
                  ),
                  trailing: TextButton(
                    onPressed: () => BlockedUsers.instance
                        .unblock(phone, ownerPhone: userPhone ?? ''),
                    child: Text(
                      'إلغاء الحظر',
                      style: MyStyles.textsmall.copyWith(color: MyStyles.c2),
                    ),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
