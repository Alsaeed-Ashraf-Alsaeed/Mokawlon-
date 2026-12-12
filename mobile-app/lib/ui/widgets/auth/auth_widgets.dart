// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';
import '../../../data/countries.dart';
import '../../../styles/my_style.dart';
import '../country_code_picker.dart';
import '../latin_digits_formatter.dart';

// The class lives in `../latin_digits_formatter.dart` now; it is re-exported here so an import of it from this file keeps compiling.
export '../latin_digits_formatter.dart' show LatinDigitsFormatter;

// Shared form furniture for the sign-in and registration screens.
//
// These exist so all three auth screens read as one flow. The app-wide
// [CustomField] is deliberately not used here: its 3px corners and permanent
// outline belong to the older look, and restyling it would change every screen
// in the app at once.

/// White page with a plain back-and-title bar — the standard registration
/// chrome, replacing the tall green logo panel each page used to carry.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({
    Key? key,
    required this.title,
    required this.subtitle,
    required this.child,
  }) : super(key: key);

  final String title;
  final String subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        surfaceTintColor: Colors.white,
        leading: IconButton(
          onPressed: () => Navigator.of(context).maybePop(),
          icon: Icon(Icons.arrow_back, color: Colors.black87, size: 22.r),
        ),
        title: Text(
          title,
          style: TextStyle(
            fontSize: 17.r,
            color: Colors.black87,
            fontWeight: FontWeight.bold,
          ),
        ),
        centerTitle: true,
      ),
      body: SafeArea(
        child: GestureDetector(
          onTap: () => FocusScope.of(context).unfocus(),
          behavior: HitTestBehavior.opaque,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20.w, 4.h, 20.w, 28.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FadeSlideIn(
                  child: Text(
                    subtitle,
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 14.r, color: Colors.black54),
                  ),
                ),
                SizedBox(height: 22.h),
                FadeSlideIn(
                  delay: const Duration(milliseconds: 80),
                  child: child,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Grey label above, bordered box below, error line under that.
class AuthField extends StatelessWidget {
  const AuthField({
    Key? key,
    required this.label,
    required this.controller,
    required this.hint,
    this.error,
    this.icon,
    this.enabled = true,
    this.keyboardType,
    this.inputFormatters,
    this.onChanged,
    this.onSubmitted,
    this.maxLength,
  }) : super(key: key);

  final String label;
  final TextEditingController controller;
  final String hint;
  final String? error;
  final IconData? icon;
  final bool enabled;
  final TextInputType? keyboardType;

  /// A box that takes a number says so here, and puts `const LatinDigitsFormatter()` FIRST in the list.
  final List<TextInputFormatter>? inputFormatters;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  /// Bounds what reaches the server. The registration name field was unbounded,
  /// so the name printed on every card this account appears in was whatever
  /// length the user pasted.
  final int? maxLength;

  @override
  Widget build(BuildContext context) {
    return AuthFieldShell(
      label: label,
      error: error,
      // Arabic form: the leading icon belongs on the right, where the text
      // starts. The phone field stays left-to-right on purpose.
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Row(
        children: [
          if (icon != null) ...[
            SizedBox(width: 12.w),
            Icon(icon, size: 20.r, color: Colors.black38),
          ],
          Expanded(
            child: TextField(
              controller: controller,
              enabled: enabled,
              keyboardType: keyboardType,
              inputFormatters: inputFormatters,
              textDirection: TextDirection.rtl,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 15.r, color: Colors.black87),
              onChanged: onChanged,
              onSubmitted: onSubmitted,
              maxLength: maxLength,
              decoration: InputDecoration(
                border: InputBorder.none,
                counterText: '',
                contentPadding: EdgeInsets.symmetric(horizontal: 12.w),
                hintText: hint,
                hintTextDirection: TextDirection.rtl,
                hintStyle:
                    TextStyle(fontSize: 14.r, color: Colors.grey.shade400),
              ),
            ),
          ),
        ],
        ),
      ),
    );
  }
}

/// Phone entry: dial-code picker, divider, then the number left-to-right.
class AuthPhoneField extends StatelessWidget {
  const AuthPhoneField({
    Key? key,
    required this.controller,
    required this.selected,
    required this.onCountryChanged,
    this.error,
    this.enabled = true,
    this.onChanged,
  }) : super(key: key);

  final TextEditingController controller;
  final Country selected;
  final ValueChanged<Country> onCountryChanged;
  final String? error;
  final bool enabled;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    return AuthFieldShell(
      label: 'رقم الجوال',
      error: error,
      // The field's *contents* are left-to-right, even though the app is not.
      //
      // Setting `textDirection` on the TextField alone was not enough: the app
      // runs under `Locale('ar')`, so this Row laid its children out
      // right-to-left and put the dial code on the right of the digits —
      // "5XXXXXXXX ▾966+". A phone number is one left-to-right run, and the
      // country code is its first component, so the row that composes them has
      // to be left-to-right too.
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Row(
          children: [
            CountryCodePicker(
              selected: selected,
              enabled: enabled,
              onChanged: onCountryChanged,
            ),
            Container(width: 1, height: 24.h, color: Colors.grey.shade300),
            Expanded(
              child: TextField(
                controller: controller,
                enabled: enabled,
                keyboardType: TextInputType.phone,
                // The number is validated as digits-only and 6-15 long, but
                // nothing stopped the user typing letters, spaces or a second
                // '+' and only learning it was wrong on submit. Rejecting the
                // keystroke says the same thing sooner, and the dial code is
                // already supplied by the picker to the left.
                inputFormatters: <TextInputFormatter>[
                  const LatinDigitsFormatter(),
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(15),
                ],
                // Redundant now that the row above is LTR, but kept: it is what
                // guarantees the caret and the digits behave if this field is
                // ever lifted out of that row.
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.left,
                style: TextStyle(fontSize: 15.r, color: Colors.black87),
                onChanged: onChanged,
                decoration: InputDecoration(
                  border: InputBorder.none,
                  contentPadding: EdgeInsets.symmetric(horizontal: 12.w),
                  hintText: selected.phoneHint,
                  hintStyle:
                      TextStyle(fontSize: 14.r, color: Colors.grey.shade400),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The label / box / error frame every auth input shares.
class AuthFieldShell extends StatefulWidget {
  const AuthFieldShell({
    Key? key,
    required this.label,
    required this.child,
    this.error,
  }) : super(key: key);

  final String label;
  final Widget child;
  final String? error;

  @override
  State<AuthFieldShell> createState() => _AuthFieldShellState();
}

class _AuthFieldShellState extends State<AuthFieldShell> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final bool hasError = widget.error != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          widget.label,
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 13.r,
            color: _focused && !hasError ? MyStyles.c2 : Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        SizedBox(height: 8.h),
        // `Focus` reports its descendants' focus, so the shell can highlight
        // the field the user is actually in — previously every box looked
        // identical whether or not it had the caret.
        Focus(
          canRequestFocus: false,
          onFocusChange: (bool focused) {
            if (mounted && focused != _focused) {
              setState(() => _focused = focused);
            }
          },
          child: AnimatedContainer(
            duration: AppMotion.fast,
            curve: AppMotion.enter,
            height: 54.h,
            decoration: BoxDecoration(
              color: hasError
                  ? Colors.red.shade50.withValues(alpha: 0.5)
                  : Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14.r),
              border: Border.all(
                color: hasError
                    ? Colors.red.shade300
                    : _focused
                        ? MyStyles.c2
                        : Colors.grey.shade300,
                width: _focused && !hasError ? 1.6 : 1,
              ),
            ),
            child: widget.child,
          ),
        ),
        // Grows in rather than shunting the rest of the form down the instant
        // a validation message appears under a field.
        AnimatedSize(
          duration: AppMotion.fast,
          curve: AppMotion.emphasized,
          alignment: Alignment.topCenter,
          child: hasError
              ? Padding(
                  padding: EdgeInsets.only(top: 6.h),
                  child: Text(
                    widget.error!,
                    textAlign: TextAlign.right,
                    style:
                        TextStyle(fontSize: 12.r, color: Colors.red.shade700),
                  ),
                )
              : const SizedBox(width: double.infinity),
        ),
      ],
    );
  }
}

/// Full-width primary action, disabled with an inline spinner while busy.
class AuthPrimaryButton extends StatelessWidget {
  const AuthPrimaryButton({
    Key? key,
    required this.label,
    required this.busy,
    required this.onPressed,
  }) : super(key: key);

  final String label;
  final bool busy;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 54.h,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          elevation: 0,
          backgroundColor: MyStyles.c2,
          disabledBackgroundColor: MyStyles.c2.withValues(alpha: 0.5),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.r),
          ),
        ),
        onPressed: busy ? null : onPressed,
        child: busy
            ? SizedBox(
                height: 20.r,
                width: 20.r,
                child: const CircularProgressIndicator(
                    strokeWidth: 2.4, color: Colors.white),
              )
            : Text(
                label,
                style: TextStyle(
                  fontSize: 16.r,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
      ),
    );
  }
}

/// The terms checkbox, right-aligned for Arabic: «أوافق على الشروط والأحكام
/// وسياسة الخصوصية», each text a link to itself — the website's sentence
/// (`SignupForm.tsx`). Both are named because the acceptance is recorded for
/// both (A3, owner 22 October 2026), and consent to a text is recorded only
/// where that text is shown (0170).
///
/// The links are text spans, not widgets in the text: two widgets inside
/// right-to-left text were laid out in each other's places, the privacy policy
/// where the terms belong (measured in `app-login-customer.png`), while a span
/// follows the text's own direction.
class AuthTermsRow extends StatefulWidget {
  const AuthTermsRow({
    Key? key,
    required this.value,
    required this.onChanged,
    required this.onShowTerms,
    required this.onShowPrivacy,
  }) : super(key: key);

  final bool value;
  final ValueChanged<bool> onChanged;
  final VoidCallback onShowTerms;
  final VoidCallback onShowPrivacy;

  @override
  State<AuthTermsRow> createState() => _AuthTermsRowState();
}

class _AuthTermsRowState extends State<AuthTermsRow> {
  final TapGestureRecognizer _terms = TapGestureRecognizer();
  final TapGestureRecognizer _privacy = TapGestureRecognizer();

  @override
  void dispose() {
    _terms.dispose();
    _privacy.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _terms.onTap = widget.onShowTerms;
    _privacy.onTap = widget.onShowPrivacy;
    final TextStyle plain = TextStyle(fontSize: 13.r, color: Colors.black87);
    final TextStyle link = TextStyle(
      fontSize: 13.r,
      color: MyStyles.c2,
      fontWeight: FontWeight.bold,
      decoration: TextDecoration.underline,
    );
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        Expanded(
          child: Text.rich(
            TextSpan(
              children: [
                TextSpan(text: 'أوافق على ', style: plain),
                TextSpan(text: 'الشروط والأحكام', style: link, recognizer: _terms),
                TextSpan(text: ' و', style: plain),
                TextSpan(text: 'سياسة الخصوصية', style: link, recognizer: _privacy),
              ],
            ),
            textDirection: TextDirection.rtl,
            textAlign: TextAlign.right,
          ),
        ),
        Checkbox(
          side: BorderSide(color: Colors.grey.shade400),
          activeColor: MyStyles.c2,
          value: widget.value,
          onChanged: (val) => widget.onChanged(val ?? false),
        ),
      ],
    );
  }
}

/// The statement every sign-up asks for beside the terms (legal issue 29-a,
/// owner 12 December 2026): a person states they are 18 or older. Majority is
/// 18 (Civil Transactions Law, Art. 12(2)), and a minor's data needs a
/// guardian's consent (the data law's Implementing Regulation, Art. 13), which
/// this app has no way to take. Its own box, not a clause in the terms row,
/// because it is a statement of fact, not an acceptance of a text; the server
/// keeps its date (`accounts.adult_declared_at`, 0580) and refuses an account
/// without it.
const String kAdultStatement = 'أقر بأن عمري 18 سنة أو أكثر';

/// What a sign-up says when the box is left empty, and the sentence for the
/// server's own refusal of the field (`adult`, in `kApiFieldMessages`).
const String kAdultRequired = 'برجاء الإقرار بأن عمرك 18 سنة أو أكثر';

/// [kAdultStatement] with its checkbox, laid out as [AuthTermsRow] is.
class AuthAdultRow extends StatelessWidget {
  const AuthAdultRow({Key? key, required this.value, required this.onChanged}) : super(key: key);

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        Expanded(
          child: Text(
            kAdultStatement,
            style: TextStyle(fontSize: 13.r, color: Colors.black87),
            textDirection: TextDirection.rtl,
            textAlign: TextAlign.right,
          ),
        ),
        Checkbox(
          side: BorderSide(color: Colors.grey.shade400),
          activeColor: MyStyles.c2,
          value: value,
          onChanged: (val) => onChanged(val ?? false),
        ),
      ],
    );
  }
}

/// The six-digit code entry: painted boxes over one hidden `TextField`.
///
/// A single wide field with letter-spacing does not tell the user how long the
/// code is or how far through it they are. The real `TextField` is still here
/// — invisible, on top — so the platform keyboard, paste and SMS autofill all
/// keep working; the boxes are just a readout of its value.
///
/// Lifted out of `otp_page.dart` so it can be tested. That is not incidental —
/// the phone field beside it carries a direction fix and a test for it, this
/// one carried neither, and the bug that followed was invisible on screen: the
/// code displayed exactly as typed while the string behind it ran backwards.
/// See `otp_field_direction_test.dart`.
class CodeBoxes extends StatelessWidget {
  const CodeBoxes({
    super.key,
    required this.controller,
    required this.focus,
    required this.length,
    required this.enabled,
    required this.onSubmit,
  });

  final TextEditingController controller;
  final FocusNode focus;
  final int length;
  final bool enabled;
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context) {
    final String value = controller.text;

    return GestureDetector(
      // Tapping anywhere on the row focuses the hidden field AND parks the
      // caret after the last digit.
      //
      // The caret matters as much as the focus. The field is invisible, so
      // there is no way to place the caret by eye; without this a tap could
      // leave it wherever it happened to be and the next keystroke would be
      // inserted mid-code, or backspace would delete the wrong digit. Parking
      // it at the end is what makes typing and deleting behave the way the
      // boxes look like they should.
      onTap: () {
        focus.requestFocus();
        controller.selection =
            TextSelection.collapsed(offset: controller.text.length);
      },
      behavior: HitTestBehavior.opaque,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          Directionality(
            // The code reads left-to-right even on this RTL screen: the first
            // digit typed must land in the leftmost box.
            textDirection: TextDirection.ltr,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                for (int i = 0; i < length; i++)
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 4.w),
                    child: _CodeBox(
                      digit: i < value.length ? value[i] : null,
                      active: enabled && focus.hasFocus && i == value.length,
                    ),
                  ),
              ],
            ),
          ),
          // Zero-opacity rather than zero-size: a field with no size cannot
          // hold focus or raise the keyboard on every platform.
          Opacity(
            opacity: 0,
            child: SizedBox(
              height: 56.h,
              child: TextField(
                controller: controller,
                focusNode: focus,
                enabled: enabled,
                autofocus: true,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => onSubmit(),
                maxLength: length,
                // **Left to right, even though the app is not.**
                //
                // Without this the field inherits the RTL of `Locale('ar')`,
                // and the code came back REVERSED: 753965 was submitted as
                // 569357 and the server rightly called it wrong. The digits
                // looked correct on screen the whole time — the boxes read
                // `value[i]` inside their own LTR Directionality — so the only
                // evidence anything was wrong was a correct code being
                // rejected, over and over.
                //
                // `AuthPhoneField` carries the same fix and says the same
                // thing: a run of digits is one left-to-right run, whatever the
                // language around it.
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.left,
                // Lets the OS offer the code straight from the SMS instead of
                // making the reader memorise six digits and switch apps.
                autofillHints: const <String>[AutofillHints.oneTimeCode],
                // Long-press to paste. The field is transparent rather than
                // absent, so the selection toolbar has something to attach to.
                enableInteractiveSelection: true,
                inputFormatters: <TextInputFormatter>[
                  // BEFORE `digitsOnly`, and that order is the whole point:
                  // `digitsOnly` is `RegExp(r'[0-9]')`, which matches ASCII
                  // only, so an Arabic-numeral keyboard — the default on a
                  // great many phones here — had every keystroke deleted and
                  // the box stayed empty.
                  const LatinDigitsFormatter(),
                  FilteringTextInputFormatter.digitsOnly,
                ],
                decoration: const InputDecoration(
                  counterText: '',
                  border: InputBorder.none,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One digit cell. Fills and outlines in the brand green as it is reached.
class _CodeBox extends StatelessWidget {
  const _CodeBox({required this.digit, required this.active});

  final String? digit;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final bool filled = digit != null;

    return AnimatedContainer(
      duration: AppMotion.fast,
      curve: AppMotion.enter,
      width: 44.w,
      height: 56.h,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: filled ? AppTheme.tint.withValues(alpha: 0.45) : Colors.grey.shade50,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(
          color: active
              ? MyStyles.c2
              : filled
                  ? MyStyles.c2.withValues(alpha: 0.4)
                  : Colors.grey.shade300,
          width: active ? 2 : 1,
        ),
      ),
      child: Text(
        digit ?? '',
        style: TextStyle(
          fontSize: 22.r,
          fontWeight: FontWeight.bold,
          color: AppTheme.textPrimary,
        ),
      ),
    );
  }
}
