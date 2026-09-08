// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/properties/property_schema.dart';
import '../../../styles/app_theme.dart';

/// One generated question from the property catalogue.
///
/// The form's third step is nothing but a column of these, one per
/// [SpecField] in `fieldsFor(type, offer)` — which is the whole point of the
/// catalogue: forty types, one input widget per *kind* of answer rather than
/// one form per type.
///
/// Writes into the shared `specs` map via [onChanged]; never holds the value
/// itself, so the parent `PageView` can dispose and rebuild this page without
/// losing an answer (the documented PageView trap).
class SpecFieldInput extends StatefulWidget {
  const SpecFieldInput({
    super.key,
    required this.field,
    required this.value,
    required this.onChanged,
    this.enabled = true,
  });

  final SpecField field;
  final dynamic value;
  final ValueChanged<dynamic> onChanged;
  final bool enabled;

  @override
  State<SpecFieldInput> createState() => _SpecFieldInputState();
}

class _SpecFieldInputState extends State<SpecFieldInput> {
  TextEditingController? _controller;

  @override
  void initState() {
    super.initState();
    if (widget.field.kind == SpecKind.integer ||
        widget.field.kind == SpecKind.decimal ||
        widget.field.kind == SpecKind.text) {
      _controller = TextEditingController(
        text: widget.value == null ? '' : '${widget.value}',
      );
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    switch (widget.field.kind) {
      case SpecKind.boolean:
        return _boolRow();
      case SpecKind.choice:
        return _choiceChips(multi: false);
      case SpecKind.multiChoice:
        return _choiceChips(multi: true);
      case SpecKind.integer:
      case SpecKind.decimal:
      case SpecKind.text:
        return _textInput();
    }
  }

  Widget _label() {
    return Row(
      children: <Widget>[
        Flexible(
          child: Text(
            widget.field.label,
            textAlign: TextAlign.start,
            style: TextStyle(
              fontSize: 13.r,
              color: Colors.black54,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        if (widget.field.required)
          Text(
            ' *',
            style: TextStyle(fontSize: 13.r, color: const Color(0xFFB3261E)),
          ),
        if (widget.field.unit != null) ...<Widget>[
          SizedBox(width: 4.w),
          Text(
            '(${widget.field.unit})',
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  /// A switch row: label on the start edge, switch on the end — the same
  /// shape the notification settings use.
  Widget _boolRow() {
    final bool value = widget.value == true;
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 2.h),
      child: Row(
        children: <Widget>[
          Expanded(child: _label()),
          Switch(
            value: value,
            activeThumbColor: AppTheme.accent,
            onChanged: widget.enabled
                ? (bool next) => widget.onChanged(next)
                : null,
          ),
        ],
      ),
    );
  }

  Widget _choiceChips({required bool multi}) {
    final List<String> selected = multi
        ? (widget.value is List
            ? (widget.value as List).whereType<String>().toList()
            : <String>[])
        : <String>[if (widget.value is String) widget.value as String];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _label(),
        SizedBox(height: 8.h),
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            for (final String option in widget.field.options)
              ChoiceChip(
                label: Text(option, style: TextStyle(fontSize: 12.r)),
                selected: selected.contains(option),
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  color: selected.contains(option)
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                  fontWeight: selected.contains(option)
                      ? FontWeight.bold
                      : FontWeight.normal,
                ),
                onSelected: !widget.enabled
                    ? null
                    : (bool picked) {
                        if (multi) {
                          final List<String> next = <String>[...selected];
                          picked ? next.add(option) : next.remove(option);
                          widget.onChanged(next);
                        } else {
                          // Tapping the selected chip clears an optional
                          // answer; a required one keeps it.
                          widget.onChanged(
                            picked
                                ? option
                                : (widget.field.required ? option : null),
                          );
                        }
                      },
              ),
          ],
        ),
      ],
    );
  }

  Widget _textInput() {
    final bool numeric = widget.field.kind != SpecKind.text;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _label(),
        SizedBox(height: 8.h),
        TextField(
          controller: _controller,
          enabled: widget.enabled,
          maxLength: numeric ? 12 : 120,
          maxLines: 1,
          keyboardType: numeric
              ? TextInputType.numberWithOptions(
                  decimal: widget.field.kind == SpecKind.decimal)
              : TextInputType.text,
          inputFormatters: numeric
              ? <TextInputFormatter>[
                  FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
                ]
              : null,
          textDirection: numeric ? TextDirection.ltr : TextDirection.rtl,
          textAlign: numeric ? TextAlign.left : TextAlign.right,
          style: TextStyle(fontSize: 14.r),
          decoration: InputDecoration(
            counterText: '',
            isDense: true,
            filled: true,
            fillColor: Colors.white,
            contentPadding:
                EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.accent),
            ),
          ),
          onChanged: (String raw) {
            final String text = raw.trim();
            if (text.isEmpty) {
              widget.onChanged(null);
            } else if (widget.field.kind == SpecKind.integer) {
              widget.onChanged(int.tryParse(text));
            } else if (widget.field.kind == SpecKind.decimal) {
              widget.onChanged(num.tryParse(text));
            } else {
              widget.onChanged(text);
            }
          },
        ),
      ],
    );
  }
}
