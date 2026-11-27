// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// «أضف عقارك»: the board's one door to a new listing, drawn in two places that are never on screen together: the Scaffold's floating
/// button over the board's LIST, and the map's own button over its sheet (the Scaffold's floats at the screen's foot, which is where the
/// sheet's first card stands at rest: pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»). One widget, so the two cannot drift.
///
/// [heroTag] is the caller's, because two floating buttons with one tag in one route break a route transition that happens to run while
/// the Scaffold's is still sliding out as the map opens.
class AddPropertyButton extends StatelessWidget {
  const AddPropertyButton({super.key, required this.onPressed, this.heroTag = 'addProperty'});

  final VoidCallback onPressed;
  final Object heroTag;

  @override
  Widget build(BuildContext context) {
    return FloatingActionButton.extended(
      heroTag: heroTag,
      backgroundColor: AppTheme.accent,
      onPressed: onPressed,
      icon: Icon(Icons.add_home_work_outlined, size: 20.r, color: Colors.white),
      label: Text(
        'أضف عقارك',
        style: TextStyle(
          fontSize: 13.r,
          color: Colors.white,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }
}
