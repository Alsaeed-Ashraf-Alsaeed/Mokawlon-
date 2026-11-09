// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/ideas/idea_tile.dart';

/// One past work on a contractor's profile: the cover, how many pictures it holds, the save-to-
/// ideabook heart, the title and the note. The profile's shelf and «عرض كل الأعمال» draw the same
/// tile.
///
/// [idea] is the work as the gallery holds it; null for a work with no photo, which still draws,
/// minus the tap and the heart.
class PortfolioTile extends StatelessWidget {
  const PortfolioTile({
    super.key,
    required this.project,
    required this.idea,
    required this.width,
    required this.onOpen,
    required this.onToggleSave,
  });

  final ProjectModel project;
  final IdeaPhoto? idea;
  final double width;

  /// Opens the same full-screen viewer the gallery uses, where «اطلب عرض سعر لعمل مثل هذا» is.
  final void Function(IdeaPhoto idea) onOpen;
  final void Function(IdeaPhoto idea) onToggleSave;

  @override
  Widget build(BuildContext context) {
    final IdeaPhoto? idea = this.idea;
    return Container(
      width: width,
      clipBehavior: Clip.antiAlias,
      decoration: AppTheme.outlinedCard,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 100.h,
            child: Stack(
              fit: StackFit.expand,
              children: [
                GestureDetector(
                  onTap: idea == null ? null : () => onOpen(idea),
                  child: RemoteImage(
                    url: project.imageUrl,
                    width: width,
                    height: 100.h,
                    fit: BoxFit.cover,
                    backgroundColor: Colors.grey.shade200,
                  ),
                ),
                // «صورتان» / «N صور», as the site's tile says; the page it opens swipes through them.
                if (projectPhotosLabel(project.photos.length) case final String count when count.isNotEmpty)
                  PositionedDirectional(
                    bottom: 5.h,
                    start: 5.w,
                    child: Container(
                      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                      decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(8.r)),
                      child: Text(count, style: TextStyle(fontSize: 10.r, color: Colors.white, fontWeight: FontWeight.w600)),
                    ),
                  ),
                if (idea != null)
                  PositionedDirectional(
                    top: 5.h,
                    end: 5.w,
                    child: IdeaSaveButton(
                      photoId: idea.id,
                      onTap: () => onToggleSave(idea),
                      size: 26.r,
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.all(8.r),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  project.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 2.h),
                Text(
                  project.comment,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
