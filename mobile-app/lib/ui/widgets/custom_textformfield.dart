// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';
import 'number_box_fit.dart';

class CustomField extends StatelessWidget {
  const CustomField(
      {Key? key,
      required this.controller,
      required this.hint,
       this.icon,
      this.keyType,
      this.onChanged,
        required this.onTap,
        this.textDirection,
        this.perText,
        this.textAlign,
        this.width,
        this.height,
        this.maxLines,
        this.enabled,
        this.minLines,
        this.maxLength,
        this.inputFormatters,
        this.focusNode,
        this.pill,
        this.counter,
        this.wholeText,
        this.questionBorder = false,
      })
      : assert(wholeText == null || (icon == null && perText == null), 'a box sized for its whole text has no icon and no prefix text: its room does not count them'),
        super(key: key);
  final String hint;
  final Widget? icon;
  final TextEditingController controller;
  final TextDirection? textDirection;
  final TextAlign? textAlign;
  final String? perText;
  final void Function(String)? onChanged;
  final VoidCallback onTap;
  final TextInputType? keyType;
  final double? width;
  final double? height;
  final int? maxLines;
  final int? minLines;

  /// Null means enabled, which is what `TextField.enabled` already treats it as.
  ///
  /// This carried a `= true` field initializer that could never take effect:
  /// the `this.enabled` initializing formal runs after it and overwrote the
  /// default with the passed value, which is null whenever the argument is
  /// omitted. Behaviour is unchanged — it is the dead initializer that is gone.
  final bool? enabled;

  /// Hard cap enforced by the field itself.
  ///
  /// Every form in the app was unbounded: whatever was pasted in went to
  /// Firestore verbatim. A document over 1 MiB was rejected outright, and long
  /// values wreck the cards that print them, so the limit belongs at the point
  /// of entry rather than as a check somebody has to remember to write.
  final int? maxLength;

  final List<TextInputFormatter>? inputFormatters;

  /// The caller's focus, for a form that sends the cursor to a field it found a problem in.
  final FocusNode? focusNode;

  /// A pill drawn INSIDE the field at its end, and drawn while the field is empty and unfocused too: the unit a number is in («طن»), or what a price
  /// is per («ريال / طن»). Not [perText]: `prefixText` is hidden by Flutter until the field has focus or text, so a unit that was only a prefix said
  /// nothing on a field nobody had touched. Null (every other form) draws exactly what the field always drew: no icon, no constraints.
  final String? pill;

  /// A counter of the caller's own, drawn in the field's own counter slot: under the border, at its end, in the row the field's error sentence shares. Null (every other form) draws exactly
  /// what the field always drew. Given, it replaces Flutter's «N/max» (so [maxLength] should be null: the caller's counter counts in its own unit), and `counterText` is left null beside it: Flutter
  /// ignores `counterText` when a [counter] is given (it does not assert), so that null only says so. The goods description passes a code-point counter.
  final Widget? counter;

  /// The widest text this box may legally hold, written as the box writes it («100,000,000,000.00»). Given, the box draws its digits at the
  /// size at which that text fits whole ([NumberBoxFit], goods E13): the design size wherever it fits, which is every phone at text ×1.0, and
  /// smaller, never below the design size itself, where the phone's large text would cut it. Null (every other form) draws exactly what the
  /// field always drew.
  final String? wholeText;

  /// The question boxes' border (`SpecFieldInput`'s): round 14.r corners in the light [AppTheme.border], the [AppTheme.accent] while focused, and the
  /// light one while disabled too. For a form whose own boxes stand among its question boxes (goods B19: the goods and project forms drew theirs black
  /// and square beside light round ones, and a disabled one as a bare line). False (every other form) draws exactly what the field always drew.
  final bool questionBorder;

  /// One of [questionBorder]'s borders, in [color].
  static OutlineInputBorder _questionBorderIn(Color color) =>
      OutlineInputBorder(borderRadius: BorderRadius.circular(14.r), borderSide: BorderSide(color: color));

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height??60.h,
      width: width??340.w,
      child: wholeText == null
          ? _field(17.r)
          : NumberBoxFit(
              wholeText: wholeText!,
              base: 17.r,
              // The text's room, as the field's decorator leaves it: the start padding and gap, then the end padding and gap or the pill and its gap, and the cursor.
              reserved: (BuildContext context) =>
                  5.w + numberBoxInputGap(context) + (pill == null ? 5.w : _FieldPill.widthOf(context, pill!)) + numberBoxInputGap(context) + kNumberBoxCaret,
              builder: (BuildContext context, double fontSize) => _field(fontSize),
            ),
    );
  }

  /// The field itself, its digits at [fontSize]: `17.r` for every box that does not ask for [wholeText], as it always was.
  Widget _field(double fontSize) {
    return TextFormField(
        enabled: enabled,
        focusNode: focusNode,
        textAlignVertical: TextAlignVertical.center,
        textAlign: textAlign==null?TextAlign.right:textAlign!,
        style: TextStyle(fontSize: fontSize),
        onTap: onTap,
        onChanged: onChanged,
        controller: controller,
        textDirection: textDirection?? TextDirection.rtl,
        keyboardType: keyType,
        cursorColor: Colors.black,
        cursorHeight: 25.h,


        maxLines:maxLines??1 ,
        minLines: minLines??1,
        maxLength: maxLength,
        inputFormatters: inputFormatters,
        decoration: InputDecoration(
          // The counter is noise on a short single-line field; it only earns
          // its place where the user is writing enough to approach the cap.
          counter: counter,
          counterText: counter != null ? null : ((maxLength != null && (maxLines ?? 1) > 1) ? null : ''),
          contentPadding: EdgeInsets.symmetric(
            horizontal: 5.w,
            vertical: 5.h
          ),


          prefixText: perText ,
            prefixIcon: icon,
            suffixIcon: pill == null ? null : _FieldPill(pill!),
            suffixIconConstraints: pill == null ? null : const BoxConstraints(minWidth: 0, minHeight: 0),
            hintTextDirection: TextDirection.rtl,
            hintText: hint,
            hintStyle: TextStyle(fontSize: 12.r),
            fillColor: Colors.white,
            filled: true,
            border: questionBorder ? _questionBorderIn(AppTheme.border) : null,
            disabledBorder: questionBorder ? _questionBorderIn(AppTheme.border) : null,
            enabledBorder: questionBorder
                ? _questionBorderIn(AppTheme.border)
                : OutlineInputBorder(
                    borderRadius: BorderRadius.circular(3.r),
                  ),
            focusedBorder: questionBorder
                ? _questionBorderIn(AppTheme.accent)
                : OutlineInputBorder(
                    borderRadius: BorderRadius.circular(3.r),
                  )),
    );
  }
}

/// The pill of [CustomField.pill]: the unit in a small rounded chip at the end of the field.
class _FieldPill extends StatelessWidget {
  const _FieldPill(this.text);

  final String text;

  static EdgeInsetsDirectional _outer() => EdgeInsetsDirectional.only(start: 6.w, end: 8.w);
  static EdgeInsets _inner() => EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h);
  static TextStyle _style() => TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w600, color: const Color(0xFF2E6FA8));

  /// How wide the pill of [text] is here, by the numbers its [build] draws with: what a box sized for its whole text keeps for it.
  static double widthOf(BuildContext context, String text) =>
      _outer().horizontal + _inner().horizontal + numberBoxTextWidth(context, text, DefaultTextStyle.of(context).style.merge(_style()));

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: _outer(),
      child: Container(
        key: const ValueKey<String>('field-pill'),
        padding: _inner(),
        decoration: BoxDecoration(
          color: const Color(0xFFE8F0F7),
          borderRadius: BorderRadius.circular(10.r),
        ),
        child: Text(
          text,
          style: _style(),
        ),
      ),
    );
  }
}
