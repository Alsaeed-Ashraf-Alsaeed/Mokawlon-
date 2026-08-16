import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../styles/app_theme.dart';
import 'home/remote_image.dart';

/// One published project (service request).
///
/// Used by the home feed and the projects tab so a project looks the same
/// wherever it appears. White card, green accents — the sign-in screen's
/// language — instead of the dark green slab with white text it replaces.
///
/// Carries the facts a contractor decides on: who posted it, where, when, how
/// many have already applied, how many have looked, and whether it is still
/// open. The customer's phone number is deliberately absent — contact happens
/// through the chat that approval creates.
class ProjectCard extends StatelessWidget {
  const ProjectCard({
    Key? key,
    required this.askedService,
    required this.onTap,
    this.width,
    this.compact = false,
  }) : super(key: key);

  final AskedService askedService;
  final VoidCallback onTap;

  /// Set for the horizontal carousel on the home feed.
  final double? width;

  /// Carousel form: fewer lines, fixed height.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        width: width,
        padding: EdgeInsets.all(14.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _header(),
            SizedBox(height: 10.h),
            Text(
              askedService.serviceDetails,
              textAlign: TextAlign.right,
              textDirection: TextDirection.rtl,
              maxLines: compact ? 3 : 4,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13.r,
                color: AppTheme.textPrimary,
                height: 1.5,
              ),
            ),
            SizedBox(height: 10.h),
            Divider(height: 1.h, color: AppTheme.divider),
            SizedBox(height: 8.h),
            _footer(),
          ],
        ),
      ),
    );
  }

  Widget _header() {
    return Row(
      children: [
        _statusPill(),
        const Spacer(),
        Expanded(
          flex: 5,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                askedService.customerName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.end,
                style: TextStyle(
                  fontSize: 14.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
              SizedBox(height: 2.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text(
                    askedService.location,
                    style: TextStyle(
                        fontSize: 11.r, color: AppTheme.textSecondary),
                  ),
                  SizedBox(width: 3.w),
                  Icon(Icons.place_outlined,
                      size: 12.r, color: AppTheme.textFaint),
                ],
              ),
            ],
          ),
        ),
        SizedBox(width: 10.w),
        RemoteAvatar(
          url: askedService.customerImageUrl,
          radius: 21.r,
          backgroundColor: AppTheme.tint,
          fallbackAsset: 'assets/images/owner1.png',
        ),
      ],
    );
  }

  Widget _statusPill() {
    final bool open = askedService.isOpen;
    return AppChip(
      label: open ? 'مفتوح' : 'مغلق',
      icon: open ? Icons.lock_open : Icons.lock_outline,
      color: open ? AppTheme.accent : Colors.grey.shade700,
      background: open ? AppTheme.tint : Colors.grey.shade200,
    );
  }

  /// The numbers a contractor uses to judge whether it is worth applying:
  /// how much competition there already is, and how much attention the post
  /// has had. Both are hidden at zero rather than shown as "0", because a
  /// project posted before these counters existed would otherwise read as
  /// ignored.
  String get _dateLabel {
    final String raw = askedService.date;
    final int cut = compact ? 10 : 16;
    return raw.length >= cut ? raw.substring(0, cut) : raw;
  }

  Widget _footer() {
    return Row(
      children: [
        if (askedService.applicationsCount > 0)
          AppChip(
            label: '${askedService.applicationsCount} متقدم',
            icon: Icons.how_to_reg,
          ),
        if (askedService.applicationsCount > 0 && askedService.views > 0)
          SizedBox(width: 6.w),
        if (askedService.views > 0)
          AppChip(
            label: '${askedService.views} مشاهدة',
            icon: Icons.visibility_outlined,
            color: AppTheme.textSecondary,
            background: Colors.grey.shade100,
          ),
        SizedBox(width: 6.w),
        // Flexible, not a Spacer plus fixed text: in the narrow carousel card
        // the chips and a full timestamp together overflowed the row. The
        // compact form also drops the clock time and keeps just the date.
        Flexible(
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Flexible(
                child: Text(
                  _dateLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.end,
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
              ),
              SizedBox(width: 4.w),
              Icon(Icons.schedule, size: 12.r, color: AppTheme.textFaint),
            ],
          ),
        ),
      ],
    );
  }
}
