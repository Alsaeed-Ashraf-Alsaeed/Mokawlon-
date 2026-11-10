// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';

/// What the banner says on an advert of the viewer's own — a listing, a property, a sponsored ad
/// (owner, 10 Nov 2026: «إعلانك», words approved).
const String kOwnAdvertBanner = 'إعلانك';

/// What the banner says on a project of the viewer's own (owner, 10 Nov 2026: «مشروعك»).
const String kOwnProjectBanner = 'مشروعك';

/// The band at the top of a detail page that tells its PUBLISHER the page is theirs: the page reads
/// to them as it reads to everyone, so without it nothing says whose it is. Drawn only to the
/// publisher — the pages decide that from the row or the server's word, exactly as they decide to
/// hide the contact bar and the report menu — and it is never part of the shared text or the
/// listing a visitor sees.
class OwnContentBanner extends StatelessWidget {
  const OwnContentBanner({super.key, required this.label});

  /// An advert's banner ([kOwnAdvertBanner]).
  const OwnContentBanner.advert({super.key}) : label = kOwnAdvertBanner;

  /// A project's banner ([kOwnProjectBanner]).
  const OwnContentBanner.project({super.key}) : label = kOwnProjectBanner;

  final String label;

  @override
  Widget build(BuildContext context) {
    final Color ink = AppTheme.accent;
    return Container(
      key: const ValueKey<String>('ownContentBanner'),
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
      color: ink.withValues(alpha: .1),
      child: Row(
        children: <Widget>[
          Icon(Icons.verified_user_outlined, size: 16.r, color: ink),
          SizedBox(width: 8.w),
          Text(
            label,
            style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: ink),
          ),
        ],
      ),
    );
  }
}
