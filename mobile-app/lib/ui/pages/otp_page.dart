// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/home/animations.dart';
import 'home_page.dart';

class OtpPage extends StatefulWidget {
  const OtpPage({
    Key? key,
    this.userModel,
    required this.phone,
    required this.wasExisted,
  }) : super(key: key);

  final UserModel? userModel;
  final bool wasExisted;
  final String phone;

  @override
  State<OtpPage> createState() => _OtpPageState();
}

class _OtpPageState extends State<OtpPage> {
  final TextEditingController controller = TextEditingController();
  final FocusNode _focus = FocusNode();

  /// Digits in a code. Mirrors [OtpChallenge.codeLength] — the boxes drawn on
  /// screen have to match what the challenge will accept.
  static const int _codeLength = OtpChallenge.codeLength;

  bool wasConfirming = false;
  bool _resending = false;

  /// Seconds left before another code may be requested. Ticked locally; the
  /// cubit is still the authority and re-checks on the actual send.
  int _resendIn = 0;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    controller.addListener(_onCodeChanged);
    // `_CodeBoxes` outlines the box the caret is on, which is derived from
    // focus — without this the highlight never appears or clears.
    _focus.addListener(_onFocusChanged);
    _startCooldown();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    controller.removeListener(_onCodeChanged);
    controller.dispose();
    _focus
      ..removeListener(_onFocusChanged)
      ..dispose();
    super.dispose();
  }

  /// Reads the live cooldown from the cubit and counts it down once a second.
  void _startCooldown() {
    _ticker?.cancel();
    final int seconds =
        BlocProvider.of<AuthCubit>(context).secondsUntilResend();
    setState(() => _resendIn = seconds);
    if (seconds <= 0) return;

    _ticker = Timer.periodic(const Duration(seconds: 1), (Timer t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      setState(() => _resendIn = _resendIn > 0 ? _resendIn - 1 : 0);
      if (_resendIn == 0) t.cancel();
    });
  }

  void _onFocusChanged() {
    if (mounted) setState(() {});
  }

  /// Submits as soon as the last digit lands, so the common case needs no
  /// second tap.
  void _onCodeChanged() {
    setState(() {});
    if (controller.text.length == _codeLength && !wasConfirming) {
      FocusScope.of(context).unfocus();
      _confirm();
    }
  }

  Future<void> _resend() async {
    if (_resending || _resendIn > 0) return;
    setState(() => _resending = true);

    final String? error =
        await BlocProvider.of<AuthCubit>(context).resendCodeTo(widget.phone);

    if (!mounted) return;
    setState(() => _resending = false);

    if (error != null) {
      showAlertToast(error, context);
      // A rejected resend usually means the cooldown is still running; resync
      // rather than leaving the button falsely enabled.
      _startCooldown();
      return;
    }

    controller.clear();
    showDoneToast('تم إرسال كود جديد', context);
    _startCooldown();
  }

  /// Fills the boxes from the clipboard.
  ///
  /// Takes the digits and nothing else, so a code copied with its surrounding
  /// sentence — "رمز الدخول 753965، لا تشاركه مع أحد" — still lands, which is
  /// how a code actually arrives. Truncated to [_codeLength] rather than
  /// refused when the clipboard holds more: a longer run of digits means the
  /// message carried a phone number too, and the code is what was asked for.
  Future<void> _pasteCode() async {
    final ClipboardData? data = await Clipboard.getData(Clipboard.kTextPlain);
    final String digits = toLatinDigits(data?.text ?? '')
        .replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) {
      if (mounted) showAlertToast('لا يوجد رمز في الحافظة', context);
      return;
    }
    final String code = digits.length > _codeLength
        ? digits.substring(0, _codeLength)
        : digits;
    controller.text = code;
    controller.selection = TextSelection.collapsed(offset: code.length);
    setState(() {});
  }

  Future<void> _confirm() async {
    setState(() => wasConfirming = true);
    await checkSmsCode();
    if (!mounted) return;
    setState(() => wasConfirming = false);
  }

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
          'التحقق من الرقم',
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
            padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 28.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FadeSlideIn(
                  child: Container(
                    width: 64.r,
                    height: 64.r,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: MyStyles.c1,
                      shape: BoxShape.circle,
                    ),
                    child:
                        Icon(Icons.sms_outlined, size: 30.r, color: MyStyles.c2),
                  ),
                ),
                SizedBox(height: 20.h),
                FadeSlideIn(
                  delay: const Duration(milliseconds: 70),
                  child: Text(
                    'أدخل رمز التحقق',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 20.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                  ),
                ),
                SizedBox(height: 8.h),
                Text(
                  // Names the route the code actually took. The picker on the
                  // sign-in screen offers both, and a screen that always said
                  // "واتساب" would send a user who chose SMS to look in the
                  // wrong app for a message that is not there.
                  BlocProvider.of<AuthCubit>(context)
                          .isSmsPendingFor(widget.phone)
                      ? 'أرسلنا رمزاً برسالة نصية إلى'
                      : 'أرسلنا رمزاً عبر واتساب إلى',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14.r, color: Colors.black54),
                ),
                SizedBox(height: 2.h),
                // The number is a digit run: always left-to-right.
                Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(
                    widget.phone,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 15.r,
                      color: MyStyles.c2,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                SizedBox(height: 28.h),
                _CodeBoxes(
                  controller: controller,
                  focus: _focus,
                  length: _codeLength,
                  enabled: !wasConfirming,
                  onSubmit: _confirm,
                ),
                SizedBox(height: 10.h),
                // An explicit paste, because the field it would paste into is
                // invisible.
                //
                // `enableInteractiveSelection` gives the boxes a long-press
                // toolbar, but a toolbar anchored to a zero-opacity field is
                // not something anyone discovers, and the commonest way to
                // hold a six-digit code on a phone is on the clipboard — the
                // reader has just long-pressed it in WhatsApp or the SMS app.
                // Reading the clipboard on a button press keeps that one tap
                // long, and folds Arabic-Indic digits on the way in for the
                // same reason the keyboard path does.
                if (!wasConfirming)
                  TextButton.icon(
                    onPressed: _pasteCode,
                    icon: Icon(Icons.content_paste_rounded, size: 17.r),
                    label: Text(
                      'لصق الرمز',
                      style: TextStyle(fontSize: 13.5.r),
                    ),
                    style: TextButton.styleFrom(foregroundColor: MyStyles.c2),
                  ),
                SizedBox(height: 14.h),
                SizedBox(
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
                    onPressed: wasConfirming ? null : _confirm,
                    child: wasConfirming
                        ? SizedBox(
                            height: 20.r,
                            width: 20.r,
                            child: const CircularProgressIndicator(
                                strokeWidth: 2.4, color: Colors.white),
                          )
                        : Text(
                            'تأكيد',
                            style: TextStyle(
                              fontSize: 16.r,
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                  ),
                ),
                SizedBox(height: 14.h),
                // Was a line of text telling the user to press back and start
                // over, which threw away the pending challenge. The cubit has
                // always tracked a resend cooldown; nothing used it.
                _ResendRow(
                  secondsLeft: _resendIn,
                  busy: _resending,
                  onResend: _resend,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _goHome(NavigatorState navigator) {
    navigator.pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (ctx) => HomePage(phone: widget.phone),
      ),
      (Route<dynamic> route) => false,
    );
  }

  Future<void> checkSmsCode() async {
    // Captured before the first await: `context` must not be read across an
    // async gap, and the route this page sits on is removed on success.
    final NavigatorState navigator = Navigator.of(context);
    final AuthCubit authCubit = BlocProvider.of<AuthCubit>(context);

    // Every number verifies, store-review demo accounts included.
    //
    // This screen used to skip the check for one hard-coded number. Skipping it
    // also skips `Session.signIn`, which is the only thing that turns a
    // verified code into a Firebase session — so the bypass handed the reviewer
    // an app in which nothing could be written. The demo accounts now live on
    // the server and answer a fixed code with a real token; see the
    // `DEFAULT_DEMO_ACCOUNTS` block in `functions/index.js`.
    final String input = controller.text.trim();
    if (input.isEmpty) {
      showAlertToast('برجاء إدخال الكود', context);
      return;
    }

    // Verification is a network call now, so the context can die mid-flight
    // exactly as it can during the send.
    final OtpResult outcome =
        await authCubit.verifyCode(input, phone: widget.phone);
    if (!context.mounted) return;

    switch (outcome) {
      case OtpResult.success:
        break;
      case OtpResult.wrongCode:
        showAlertToast('الكود الذي أدخلته خاطئ', context);
        return;
      case OtpResult.networkError:
        showAlertToast(
            'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى',
            context);
        return;
      case OtpResult.serverError:
        showAlertToast(
            'تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل', context);
        return;
      case OtpResult.expired:
        // Names the button that fixes it. On the SMS route this is also what a
        // single mistyped digit produces — Firebase spends the verification on
        // a wrong code — so the person reading this often has the right code in
        // front of them and no idea why it was refused.
        showAlertToast(
            'انتهت صلاحية الرمز، اضغط «إعادة إرسال الرمز» للحصول على رمز جديد',
            context);
        // Re-read the cooldown rather than only repainting.
        //
        // [AuthCubit] has just cleared it, but `_resendIn` is this screen's own
        // number, counted down by `_ticker` since the send. Repainting alone
        // leaves it at whatever it had reached, `_resend` returns early on it,
        // and the toast above tells the user to press a button that ignores
        // them for the rest of the minute — the exact trap the cleared cooldown
        // was meant to remove.
        _startCooldown();
        return;
      case OtpResult.tooManyAttempts:
        showAlertToast(
            'تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد', context);
        return;
      case OtpResult.noPendingCode:
        showAlertToast('لا يوجد رمز فعال، اضغط «إعادة إرسال الرمز»', context);
        // Reached on the SMS route once a dead session has been forgotten, so
        // the same resync applies: nothing is pending, and a new code is the
        // only way on.
        _startCooldown();
        return;
    }

    // The account record has to exist before we leave this route: the previous
    // order pushed HomePage first and then awaited the write on a context whose
    // route had already been removed, so a new user could land on a home page
    // backed by no document at all.
    if (widget.wasExisted == false && widget.userModel != null) {
      try {
        await authCubit.storeUserDataFromCubit(widget.userModel!);
      } catch (_) {
        if (!mounted) return;
        showAlertToast(
            'تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى', context);
        return;
      }
    }

    final SharedPreferences pref1 = await SharedPreferences.getInstance();
    await pref1.setString('phone', widget.phone);

    // Pulls this account's دفاتر أفكار down onto this device.
    //
    // `main` already does this, but only for a user who was *already* signed in
    // when the app launched — so without this line, somebody signing in on a
    // new phone would find their books missing until they restarted the app,
    // which reads as the books having been lost.
    //
    // Not awaited: a slow network must not sit between tapping "تأكيد" and
    // reaching the home screen. The store merges by book id and keeps the
    // newer edit, so a sync landing after the user has already started
    // browsing cannot undo anything.
    //
    // The three other device-local stores — `BlockedUsers`, `SavedContractors`
    // and `SavedGoods` — have exactly this gap and are deliberately left alone
    // here: this change is scoped to the feature that introduced the need, and
    // they lose only a set of ids rather than a book's contents.
    // Every store, not only the books, now that they are keyed per account:
    // switch to this account's lists (awaited — one preferences read each,
    // and the home feeds filter on them synchronously), then pull the server
    // copies down (not awaited, forced past the sync interval — this is a
    // new sign-in on this device).
    await loadDeviceStores(owner: widget.phone);
    unawaited(syncDeviceStores(widget.phone, force: true));

    if (!mounted) return;
    _goHome(navigator);
  }
}

/// The code input, drawn as one box per digit.
///
/// A single wide field with letter-spacing does not tell the user how long the
/// code is or how far through it they are. The real `TextField` is still here
/// — invisible, on top — so the platform keyboard, paste and SMS autofill all
/// keep working; the boxes are just a readout of its value.
class _CodeBoxes extends StatelessWidget {
  const _CodeBoxes({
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
                    child: _Box(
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
class _Box extends StatelessWidget {
  const _Box({required this.digit, required this.active});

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

/// "لم يصلك الرمز؟" plus a resend that is live only once the cooldown expires.
class _ResendRow extends StatelessWidget {
  const _ResendRow({
    required this.secondsLeft,
    required this.busy,
    required this.onResend,
  });

  final int secondsLeft;
  final bool busy;
  final VoidCallback onResend;

  @override
  Widget build(BuildContext context) {
    final bool waiting = secondsLeft > 0;

    return Column(
      children: <Widget>[
        Text(
          'لم يصلك الرمز؟',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
        ),
        SizedBox(height: 4.h),
        AnimatedSwitcher(
          duration: AppMotion.medium,
          child: busy
              ? SizedBox(
                  key: const ValueKey<String>('busy'),
                  height: 18.r,
                  width: 18.r,
                  child: CircularProgressIndicator(
                      strokeWidth: 2, color: MyStyles.c2),
                )
              : waiting
                  // A bare disabled button gives no sense of how long is left.
                  ? Text(
                      'يمكنك طلب رمز جديد بعد $secondsLeft ثانية',
                      key: const ValueKey<String>('waiting'),
                      textAlign: TextAlign.center,
                      style: TextStyle(
                          fontSize: 12.r, color: AppTheme.textFaint),
                    )
                  : TextButton(
                      key: const ValueKey<String>('resend'),
                      onPressed: onResend,
                      child: Text(
                        'إعادة إرسال الرمز',
                        style: TextStyle(
                          fontSize: 13.r,
                          fontWeight: FontWeight.bold,
                          color: MyStyles.c2,
                        ),
                      ),
                    ),
        ),
      ],
    );
  }
}
