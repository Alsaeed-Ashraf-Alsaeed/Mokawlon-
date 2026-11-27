// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/arabic_count.dart';
import '../../styles/app_theme.dart';

/// How many filters a drawer holds, in the accent pill the «الفلاتر» button already wears (owner, 27 Nov 2026, item 52).
///
/// It sits in the drawer's HEADER, apart from «عرض النتائج»: inside the button it read as a count of results, and a sort
/// alone made it «1» over a board of fifteen. What is drawn is the numeral only, so there is no counted noun to get
/// wrong; what a screen reader says is the counted phrase ([activeFiltersCount]), once, not the numeral and then the phrase.
class FiltersCountBadge extends StatelessWidget {
  const FiltersCountBadge({super.key, required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: activeFiltersCount(count),
      excludeSemantics: true,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 1.h),
        decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(999)),
        child: Text('$count', style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.bold, color: Colors.white)),
      ),
    );
  }
}
