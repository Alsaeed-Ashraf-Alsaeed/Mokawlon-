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
    this.oneLine = false,
    this.neutral = false,
  }) : super(key: key);

  final List<String> services;
  final bool compact;
  final int max;

  /// Grey chips, not green: on the project card the green is the price's alone (the owner's design B, 15 Nov 2026).
  final bool neutral;

  Color get _fg => neutral ? AppTheme.textSecondary : AppTheme.accent;
  Color get _bg => neutral ? const Color(0xFFF1F3F2) : AppTheme.tint;

  /// On ONE line that never wraps, for a card of a fixed height (the home carousel's): as many of the first [max]
  /// trades as fit, in their order, the rest counted in «+N»; the first shortened with «…» when not even it fits
  /// beside its count. In a wrap, two long trades and a third took a line for the two and one more for the «+1», and
  /// pushed the carousel card's footer out of it (the owner, 14 Nov 2026, first-hand: «projects has overflow»).
  final bool oneLine;

  double get _padX => compact ? 6.w : 8.w;
  double get _iconSize => compact ? 10.r : 12.r;
  TextStyle get _label => TextStyle(
        fontSize: compact ? 9.r : 10.r,
        color: _fg,
        fontWeight: FontWeight.bold,
      );

  @override
  Widget build(BuildContext context) {
    if (services.isEmpty) return const SizedBox.shrink();
    if (oneLine) {
      return LayoutBuilder(
        builder: (BuildContext context, BoxConstraints box) => _oneLine(context, box.maxWidth),
      );
    }

    final List<String> shown = services.take(max).toList();
    final int hidden = services.length - shown.length;

    return Wrap(
      spacing: 5.w,
      runSpacing: 5.h,
      children: <Widget>[
        for (final String trade in shown) _chip(trade),
        if (hidden > 0) _more(hidden),
      ],
    );
  }

  /// [oneLine]'s row for [room]: measured in the chips' own style, as their Text will lay them out.
  Widget _oneLine(BuildContext context, double room) {
    final TextStyle style = DefaultTextStyle.of(context).style.merge(_label);
    final TextScaler scaler = MediaQuery.textScalerOf(context);
    final Locale? locale = Localizations.maybeLocaleOf(context);
    double textWidth(String text) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: TextDirection.rtl,
        textScaler: scaler,
        locale: locale,
        maxLines: 1,
      )..layout();
      final double width = painter.width;
      painter.dispose();
      return width;
    }

    final double gap = 5.w;
    double chipWidth(String trade) => 2 * _padX + _iconSize + 3.w + textWidth(trade);
    double moreWidth(int hidden) => 2 * _padX + textWidth('+$hidden');
    // Half a pixel to spare, so a sum added in another order than the row's own never lands past it.
    final double fits = room - 0.5;
    final List<String> first = services.take(max).toList();

    int shown = 0;
    double used = 0;
    for (int i = 0; i < first.length; i++) {
      final double next = used + (i == 0 ? 0 : gap) + chipWidth(first[i]);
      final int hidden = services.length - (i + 1);
      if (next + (hidden > 0 ? gap + moreWidth(hidden) : 0) > fits) break;
      shown = i + 1;
      used = next;
    }
    if (shown > 0) {
      final int hidden = services.length - shown;
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          for (int i = 0; i < shown; i++) ...<Widget>[
            if (i > 0) SizedBox(width: gap),
            _chip(first[i]),
          ],
          if (hidden > 0) ...<Widget>[SizedBox(width: gap), _more(hidden)],
        ],
      );
    }

    // Not even the first fits beside its count: the first shortened, if its ends and a «…» fit. Never past the line:
    // with no room even for that (the largest text beside a wide photos chip), the line draws no trade at all.
    final int hidden = services.length - 1;
    final double count = hidden > 0 ? gap + moreWidth(hidden) : 0;
    if (2 * _padX + _iconSize + 3.w + textWidth('…') + count > fits) return const SizedBox.shrink();
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Flexible(child: _chip(first.first, shorten: true)),
        if (hidden > 0) ...<Widget>[SizedBox(width: gap), _more(hidden)],
      ],
    );
  }

  Widget _chip(String trade, {bool shorten = false}) {
    final Widget label = Text(
      trade,
      maxLines: shorten ? 1 : null,
      softWrap: !shorten,
      overflow: shorten ? TextOverflow.ellipsis : null,
      style: _label,
    );
    return Container(
      padding: EdgeInsets.symmetric(horizontal: _padX, vertical: 3.h),
      decoration: BoxDecoration(
        color: _bg,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(serviceIcon(trade), size: _iconSize, color: _fg),
          SizedBox(width: 3.w),
          if (shorten) Flexible(child: label) else label,
        ],
      ),
    );
  }

  Widget _more(int hidden) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: _padX, vertical: 3.h),
      decoration: BoxDecoration(
        color: _bg,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text('+$hidden', style: _label),
    );
  }
}
