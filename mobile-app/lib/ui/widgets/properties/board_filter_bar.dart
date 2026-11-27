// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/arabic_count.dart';
import '../../../data/properties/board_filters.dart';
import '../../../styles/app_theme.dart';

/// «الفلاتر» with the count of what narrows or orders the board — the one door to the board's drawer, on the list
/// and on the map alike (owner, 17 Nov 2026: the map's «does the exact same as the listings properties»).
///
/// [onMap] draws it solid, with a shadow, to read over the map's streets; [compact] is the map's small one.
class BoardFiltersButton extends StatelessWidget {
  const BoardFiltersButton({
    super.key,
    required this.active,
    required this.onTap,
    this.onMap = false,
    this.compact = false,
  });

  final int active;
  final VoidCallback onTap;
  final bool onMap;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final bool on = active > 0;
    // Said ONCE: the button's own label (the words and, applied, the counted phrase), its children excluded, or a screen reader
    // reads «الفلاتر، 3 فلاتر مفعّلة، الفلاتر، 3». The tap stays on the node, since the InkWell's goes with the children.
    return Semantics(
      button: true,
      excludeSemantics: true,
      label: on ? 'الفلاتر، ${activeFiltersCount(active)}' : 'الفلاتر',
      onTap: onTap,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14.r),
          child: Container(
            height: compact ? 34.h : 42.h,
            padding: EdgeInsets.symmetric(horizontal: compact ? 10.w : 12.w),
            decoration: BoxDecoration(
              color: on ? (onMap ? Colors.white : AppTheme.tint) : (onMap ? Colors.white : AppTheme.card),
              borderRadius: BorderRadius.circular(compact ? 999 : 14.r),
              border: Border.all(color: on ? AppTheme.accent : AppTheme.border),
              boxShadow: onMap
                  ? const <BoxShadow>[BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 2))]
                  : null,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(Icons.tune_rounded, size: compact ? 16.r : 18.r, color: AppTheme.accent),
                SizedBox(width: 5.w),
                Text(
                  'الفلاتر',
                  style: TextStyle(
                    fontSize: compact ? 12.r : 12.5.r,
                    fontWeight: FontWeight.bold,
                    color: on || onMap ? AppTheme.accent : AppTheme.textSecondary,
                  ),
                ),
                if (on) ...<Widget>[
                  SizedBox(width: 5.w),
                  Container(
                    padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
                    decoration: BoxDecoration(
                      color: AppTheme.accent,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '$active',
                      style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// What is applied, one pill each: a tap on the pill opens the drawer ([onOpen]), its «×» lifts that one filter
/// alone ([onApply] with the filters without it). «مسح الكل» ends the row once two or more are applied. Nothing
/// at all when nothing is applied. The same pills on the list and on the map; [onMap] draws them solid.
class BoardAppliedTags extends StatelessWidget {
  const BoardAppliedTags({
    super.key,
    required this.filters,
    required this.onOpen,
    required this.onApply,
    this.onMap = false,
    this.padding = EdgeInsets.zero,
  });

  final BoardFilters filters;
  final VoidCallback onOpen;
  final ValueChanged<BoardFilters> onApply;
  final bool onMap;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final List<BoardFilterTag> tags = filters.tags;
    if (tags.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: onMap ? 34.h : 32.h,
      // At most eight pills and a button: built whole, not lazily, so none is ever missing.
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: padding,
        child: Row(children: <Widget>[
          for (final BoardFilterTag tag in tags)
            Padding(
              padding: EdgeInsetsDirectional.only(end: 6.w),
              child: _tag(tag),
            ),
          if (tags.length > 1) _clearAll(),
        ]),
      ),
    );
  }

  BoxDecoration get _pillFace => BoxDecoration(
        color: onMap ? Colors.white : AppTheme.tint.withValues(alpha: .55),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppTheme.accent.withValues(alpha: .5)),
        boxShadow: onMap
            ? const <BoxShadow>[BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 2))]
            : null,
      );

  Widget _clearAll() {
    final Widget button = TextButton(
      key: const ValueKey<String>('appliedClearAll'),
      onPressed: () => onApply(filters.cleared()),
      style: TextButton.styleFrom(
        padding: EdgeInsets.symmetric(horizontal: onMap ? 12.w : 8.w),
        minimumSize: Size(0, 32.h),
      ),
      child: Text(
        'مسح الكل',
        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
      ),
    );
    if (!onMap) return button;
    return Container(decoration: _pillFace, child: button);
  }

  Widget _tag(BoardFilterTag tag) {
    return Container(
      key: ValueKey<String>('applied-${tag.id}'),
      decoration: _pillFace,
      child: Material(
        color: Colors.transparent,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            InkWell(
              onTap: onOpen,
              borderRadius: BorderRadius.circular(999),
              child: Padding(
                padding: EdgeInsetsDirectional.fromSTEB(12.w, 6.h, 4.w, 6.h),
                child: Text(
                  tag.label,
                  style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
                ),
              ),
            ),
            InkWell(
              key: ValueKey<String>('remove-${tag.id}'),
              onTap: () => onApply(tag.without),
              borderRadius: BorderRadius.circular(999),
              child: Padding(
                padding: EdgeInsetsDirectional.fromSTEB(2.w, 4.h, 8.w, 4.h),
                child: Icon(Icons.close_rounded, size: 15.r, color: AppTheme.accent),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
