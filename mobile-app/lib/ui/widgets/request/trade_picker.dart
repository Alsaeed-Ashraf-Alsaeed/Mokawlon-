// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data.dart';
import '../../../data/arabic_text.dart';
import '../../../styles/app_theme.dart';
import '../service_icons.dart';

/// Picks trades out of `jobs` — the one list every trade filter compares
/// against, which is why nothing anywhere lets a trade be typed.
///
/// Presentational: the caller owns the selection and is handed every change,
/// so the sheet that publishes the request remains the only thing that decides
/// what gets written.
///
/// Search folds Arabic before matching — `normalizeArabic` is what makes
/// "كهربائي" findable by someone who types "كهربايي", and the app already
/// depends on it for the contractor directory. Without it a picker over this
/// many trades is a scrolling exercise.
class TradePicker extends StatefulWidget {
  const TradePicker({
    Key? key,
    required this.selected,
    required this.onChanged,
    this.maxSelection = 5,
  }) : super(key: key);

  final List<String> selected;
  final ValueChanged<List<String>> onChanged;

  /// A request needing more than a handful of trades is a request for a
  /// مقاول عام, which is itself one of the entries. The cap also bounds what
  /// reaches the server, matching the API's ceiling (`tradeIds`' `maxItems: 5`,
  /// request-routes.ts).
  final int maxSelection;

  @override
  State<TradePicker> createState() => _TradePickerState();
}

class _TradePickerState extends State<TradePicker> {
  final TextEditingController _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<String> get _visible {
    final String query = normalizeArabic(_search.text.trim());
    if (query.isEmpty) return jobs;
    return jobs
        .where((String job) => normalizeArabic(job).contains(query))
        .toList();
  }

  void _toggle(String job) {
    final String trade = job.trim();
    final List<String> next = List<String>.from(widget.selected);

    if (next.contains(trade)) {
      next.remove(trade);
    } else {
      // Silently ignoring the tap would read as a broken button, so the cap
      // says so.
      if (next.length >= widget.maxSelection) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'يمكنك اختيار ${widget.maxSelection} تخصصات على الأكثر',
              textAlign: TextAlign.right,
            ),
          ),
        );
        return;
      }
      next.add(trade);
    }
    widget.onChanged(next);
  }

  @override
  Widget build(BuildContext context) {
    final List<String> visible = _visible;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        TextField(
          controller: _search,
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
          decoration: InputDecoration(
            isDense: true,
            hintText: 'ابحث عن تخصص',
            hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
            prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.accent),
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10.r),
              borderSide: BorderSide.none,
            ),
          ),
        ),
        SizedBox(height: 10.h),
        if (visible.isEmpty)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 18.h),
            child: Text(
              'لا يوجد تخصص بهذا الاسم',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
            ),
          )
        else
          // Bounded so the picker cannot push the publish button off a small
          // screen: 44 chips laid out in full is taller than the sheet.
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: 190.h),
            child: SingleChildScrollView(
              child: Wrap(
                spacing: 6.w,
                runSpacing: 6.h,
                children: <Widget>[
                  for (final String job in visible) _chip(job),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _chip(String job) {
    final String trade = job.trim();
    final bool isSelected = widget.selected.contains(trade);

    return GestureDetector(
      onTap: () => _toggle(job),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 7.h),
        decoration: BoxDecoration(
          color: isSelected ? AppTheme.accent : Colors.white,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(
            color: isSelected ? AppTheme.accent : AppTheme.border,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              serviceIcon(job),
              size: 13.r,
              color: isSelected ? Colors.white : AppTheme.accent,
            ),
            SizedBox(width: 5.w),
            Text(
              trade,
              style: TextStyle(
                fontSize: 11.r,
                fontWeight: FontWeight.bold,
                color: isSelected ? Colors.white : AppTheme.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The trades on a published request, as read-only chips.
///
/// Renders nothing for an uncategorised request rather than an "أخرى"
/// placeholder — an empty row is honest, and a fake category would be matched
/// against by the feed.
class TradeChips extends StatelessWidget {
  const TradeChips({
    Key? key,
    required this.services,
    this.compact = false,
    this.max = 4,
  }) : super(key: key);

  final List<String> services;
  final bool compact;
  final int max;

  @override
  Widget build(BuildContext context) {
    if (services.isEmpty) return const SizedBox.shrink();

    final List<String> shown = services.take(max).toList();
    final int hidden = services.length - shown.length;

    return Wrap(
      spacing: 5.w,
      runSpacing: 5.h,
      children: <Widget>[
        for (final String trade in shown)
          Container(
            padding: EdgeInsets.symmetric(
                horizontal: compact ? 6.w : 8.w, vertical: 3.h),
            decoration: BoxDecoration(
              color: AppTheme.tint,
              borderRadius: BorderRadius.circular(20.r),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(serviceIcon(trade),
                    size: compact ? 10.r : 12.r, color: AppTheme.accent),
                SizedBox(width: 3.w),
                Text(
                  trade,
                  style: TextStyle(
                    fontSize: compact ? 9.r : 10.r,
                    color: AppTheme.accent,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
        if (hidden > 0)
          Container(
            padding: EdgeInsets.symmetric(
                horizontal: compact ? 6.w : 8.w, vertical: 3.h),
            decoration: BoxDecoration(
              color: AppTheme.tint,
              borderRadius: BorderRadius.circular(20.r),
            ),
            child: Text(
              '+$hidden',
              style: TextStyle(
                fontSize: compact ? 9.r : 10.r,
                color: AppTheme.accent,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
      ],
    );
  }
}
