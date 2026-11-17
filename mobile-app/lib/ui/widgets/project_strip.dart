// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/project_card.dart' show projectCardPlace, projectCardTitle, projectPriceSentence;

/// The project a page is about, at the page's top: its first photo, its title, its place, its budget and «عرض المشروع».
/// A tap goes to the project ([onTap]).
///
/// «عرضي على هذا المشروع» (a contractor's own quote) opens on it. «العروض على هذا المشروع» (the customer's offers) did too
/// until the owner, 17 Nov 2026: «remove the card on top that shows the project details becuase the user already knows».
class ProjectStrip extends StatelessWidget {
  const ProjectStrip({
    super.key,
    required this.askedService,
    required this.budgetLabel,
    required this.onTap,
    this.tapKey,
    this.budgetKey,
  });

  final AskedService askedService;

  /// Whose budget the line names: «ميزانية العميل» to a contractor reading a quote against it.
  final String budgetLabel;

  final VoidCallback onTap;

  /// The keys a page's tests find the strip and its budget line by.
  final Key? tapKey;
  final Key? budgetKey;

  @override
  Widget build(BuildContext context) {
    final AskedService s = askedService;
    final String photo = s.images.isNotEmpty ? s.images.first : s.coverPhoto;
    final String place = projectCardPlace(s);
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: tapKey,
          onTap: onTap,
          child: Padding(
            padding: EdgeInsets.all(10.r),
            child: Row(
              children: <Widget>[
                ClipRRect(
                  borderRadius: BorderRadius.circular(12.r),
                  child: photo.isEmpty
                      ? Container(
                          width: 56.r,
                          height: 56.r,
                          color: AppTheme.accent,
                          child: Icon(Icons.home_repair_service, color: Colors.white, size: 24.r),
                        )
                      : RemoteImage(url: photo, width: 56.r, height: 56.r),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        projectCardTitle(s),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
                      ),
                      if (place.isNotEmpty)
                        Text(place,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                      // The customer's budget beside the project, to read what is offered against it (design C).
                      Text('$budgetLabel: ${projectPriceSentence(s) ?? 'بدون ميزانية'}',
                          key: budgetKey,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w700, color: AppTheme.accent)),
                      Text('عرض المشروع',
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right, size: 22.r, color: AppTheme.textFaint),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
