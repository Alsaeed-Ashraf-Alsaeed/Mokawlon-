// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/marketplace/listing_form_plan.dart' show isListingDay;
import '../../../data/marketplace/listing_schema.dart' show SpecField;
import '../../../styles/app_theme.dart';
import '../quotes/quote_terms.dart' show quoteDate, quoteDayLabel, quoteDayOf, riyadhToday;

/// A question of the goods form that is a DAY (goods plan §3.2, F40): «تاريخ الإنتاج أو التشغيلة», «صلاحية شهادة الفحص الدوري», «مطلوب قبل تاريخ». A tappable field that opens the
/// date picker between [first] and [last], shows the picked day in the words the app says a day in everywhere («1 ديسمبر», with the year when it is not this year's:
/// `quoteDayLabel`), and stores `YYYY-MM-DD` in western digits (`quoteDayOf`), so the server keeps one shape.
///
/// It is the goods form's own: `SpecFieldInput` is shared with the property and project forms and is not touched. A question that is not required has a button that clears the day.
/// An answer that is not a day, the free text an old row was published with, is shown as it was written until a day is picked, and is never refused.
class GoodsDateField extends StatelessWidget {
  const GoodsDateField({
    super.key,
    required this.field,
    required this.value,
    required this.first,
    required this.last,
    required this.onChanged,
    this.enabled = true,
  });

  final SpecField field;

  /// What is stored: a `YYYY-MM-DD`, an old free text, or null.
  final Object? value;

  /// The first and the last day the picker offers, as calendar days (midnight UTC, Riyadh's).
  final DateTime first;
  final DateTime last;

  /// The day picked (`YYYY-MM-DD`), or null when it is cleared.
  final ValueChanged<String?> onChanged;
  final bool enabled;

  String get _stored => value is String ? (value! as String).trim() : '';

  Future<void> _pick(BuildContext context) async {
    // A day is not more typing: the keyboard of the field that held the focus must not rise again over the picker.
    FocusManager.instance.primaryFocus?.unfocus();
    final DateTime today = quoteDate(riyadhToday());
    DateTime initial = isListingDay(_stored) ? quoteDate(_stored) : today;
    if (initial.isBefore(first)) initial = first;
    if (initial.isAfter(last)) initial = last;
    DateTime local(DateTime d) => DateTime(d.year, d.month, d.day);
    final DateTime? day = await showDatePicker(
      context: context,
      initialDate: local(initial),
      firstDate: local(first),
      lastDate: local(last),
      helpText: field.label,
      cancelText: 'إلغاء',
      confirmText: 'تم',
    );
    if (day == null) return;
    onChanged(quoteDayOf(DateTime.utc(day.year, day.month, day.day)));
  }

  @override
  Widget build(BuildContext context) {
    final String stored = _stored;
    final bool has = stored.isNotEmpty;
    final String shown = !has ? 'اختر اليوم' : (isListingDay(stored) ? quoteDayLabel(stored, today: riyadhToday()) : stored);
    final bool clearable = has && !field.required && enabled;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Flexible(
              child: Text(
                field.label,
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 13.r, color: Colors.black54, fontWeight: FontWeight.w600),
              ),
            ),
            if (field.required) Text(' *', style: TextStyle(fontSize: 13.r, color: const Color(0xFFB3261E))),
          ],
        ),
        if (field.hint != null && field.hint!.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 2.h),
          Text(field.hint!, textAlign: TextAlign.start, style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint)),
        ],
        SizedBox(height: 8.h),
        Material(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          child: InkWell(
            key: ValueKey<String>('goods-date-${field.key}'),
            borderRadius: BorderRadius.circular(14.r),
            onTap: enabled ? () => _pick(context) : null,
            child: Container(
              padding: EdgeInsetsDirectional.only(start: 12.w, end: clearable ? 4.w : 12.w, top: clearable ? 4.h : 12.h, bottom: clearable ? 4.h : 12.h),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(14.r), border: Border.all(color: AppTheme.border)),
              child: Row(
                children: <Widget>[
                  Icon(Icons.calendar_today_outlined, size: 16.r, color: enabled ? AppTheme.accent : Colors.black26),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      shown,
                      key: ValueKey<String>('goods-date-text-${field.key}'),
                      textAlign: TextAlign.start,
                      style: TextStyle(fontSize: 14.r, color: has ? Colors.black87 : AppTheme.textFaint),
                    ),
                  ),
                  if (clearable)
                    IconButton(
                      key: ValueKey<String>('goods-date-clear-${field.key}'),
                      tooltip: 'مسح',
                      visualDensity: VisualDensity.compact,
                      icon: Icon(Icons.close, size: 18.r, color: AppTheme.textSecondary),
                      onPressed: () => onChanged(null),
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
