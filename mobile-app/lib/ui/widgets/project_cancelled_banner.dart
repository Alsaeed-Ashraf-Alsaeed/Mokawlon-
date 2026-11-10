// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

/// What the band says (owner, 10 Nov 2026: "if the user cancelled a project put a status on the top of this
/// project, both sides, even the chat, both sides").
const String kProjectCancelledBanner = 'تم إلغاء هذا المشروع';

/// The status band of a cancelled project (0390: the customer's «إلغاء المشروع» after a hire), the first band of
/// the project's page and of a conversation about it, for the customer and for the contractor alike. It reads
/// nothing: the caller decides, from a project it already holds, whether to draw it.
class ProjectCancelledBanner extends StatelessWidget {
  const ProjectCancelledBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final Color ink = Colors.red.shade800;
    return Container(
      key: const ValueKey<String>('projectCancelledBanner'),
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
      color: Colors.red.shade50,
      child: Row(
        children: <Widget>[
          Icon(Icons.block, size: 16.r, color: ink),
          SizedBox(width: 8.w),
          Text(kProjectCancelledBanner, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: ink)),
        ],
      ),
    );
  }
}
