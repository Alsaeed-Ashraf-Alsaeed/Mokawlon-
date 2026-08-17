import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/whats_app_messgae_api.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/shared.dart';

import '../../data/web_services/users_firestore/Users_firestore.dart';

import '../../ui/pages/otp_page.dart';

/// The single store-review test number.
///
/// One constant, referenced by the login screen, this cubit and the OTP screen.
/// It used to be written out separately in each of them, and they drifted: the
/// login screen built `+39`/`+966` numbers while the OTP bypass looked for
/// `+20`, so the bypass was unreachable and the reviewer would have been locked
/// out. Delete this constant to remove the bypass everywhere at once.
const String reviewerTestPhone = '+201555767011';

/// Outcome of a single [AuthCubit.verifyCode] attempt.
enum OtpResult {
  success,
  wrongCode,
  expired,
  tooManyAttempts,

  /// No code has been issued (or the last one was consumed/cleared): the user
  /// has to request a new one.
  noPendingCode,
}

class AuthCubit extends Cubit<AuthStates> {
  AuthCubit({NotificationsFirestore? notificationsFirestore})
      : _notifications = notificationsFirestore ?? NotificationsFirestore(),
        super(AuthInitialStates());

  UsersFirestore usersFirestore = UsersFirestore();

  /// Used for exactly one thing: the welcome entry written when an account is
  /// created. See [storeUserDataFromCubit].
  final NotificationsFirestore _notifications;

  String phone = '';

  // ===========================================================================
  // OTP
  //
  // TODO(server): this is client-side *mitigation*, not authentication. The code
  // still lives on the device that is being verified, so a determined attacker
  // with a patched build can bypass it. Real verification has to happen on a
  // server that owns the code and the send: once Firebase billing is restored,
  // deploy the `requestOtp` / `verifyOtp` Cloud Functions and replace the two
  // bodies below with calls to them (see `data/web_services/.../otp_api.dart`,
  // which is already shaped for exactly that swap). The public contract here —
  // `verifyPhoneNumber2`, [verifyCode], [secondsUntilResend] — is designed so
  // that swap does not touch the UI.
  // ===========================================================================

  /// Number of digits in a generated code. Six digits = 1e6 possibilities,
  /// versus the previous `nextInt(10000)` which could emit a single digit.
  static const int _otpLength = 6;

  /// How long a code stays valid after it is sent.
  static const Duration _otpLifetime = Duration(minutes: 5);

  /// Minimum delay between two sends to the same number.
  static const Duration _resendCooldown = Duration(seconds: 60);

  /// Wrong guesses allowed before the code is burned.
  static const int _maxAttempts = 5;

  /// Cryptographically secure source — `Random()` is a predictable PRNG, so the
  /// previous codes were guessable from a couple of observed samples.
  final Random _secureRandom = Random.secure();

  /// The pending code. Private on purpose: it is never a widget parameter and
  /// never travels inside an emitted state, so nothing outside this cubit can
  /// read it.
  String? _pendingCode;
  String? _pendingPhone;
  DateTime? _codeIssuedAt;
  DateTime? _lastSentAt;
  int _attempts = 0;
  bool _attemptsExhausted = false;

  Future<bool> checkUserExistanceFromCubit(String phone) async {
    return await usersFirestore.checkUserExistance(phone);
  }

  /// Creates the account document, then drops a welcome entry into its inbox.
  ///
  /// The welcome is written after the account, never before: a notification
  /// filed under a phone with no user document would be an orphan if the
  /// account write failed.
  ///
  /// It is deliberately the one notification that does **not** arrive as a
  /// push. No device token is on file yet — `PushService.bind` runs when the
  /// home shell first builds, a moment later — so this lands as an inbox row
  /// and an unread badge, which is exactly what it is for: the new user's first
  /// sight of the inbox is something in it rather than an empty screen.
  ///
  /// Best-effort, like every other notification in this app: a failed welcome
  /// must not turn a created account into a failed sign-up.
  Future storeUserDataFromCubit(UserModel userModel) async {
    await usersFirestore.storeUserData(userModel);

    try {
      await _notifications.createEvent(
        recipientPhone: userModel.phone,
        event: NotificationEvents.welcome(
          name: userModel.name,
          isCustomer: userModel.wasCustomer,
        ),
      );
    } catch (e, s) {
      debugPrint('AuthCubit.storeUserDataFromCubit welcome failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Seconds the caller must wait before another code may be requested.
  ///
  /// Returns `0` when a resend is allowed right now.
  int secondsUntilResend() {
    final DateTime? sentAt = _lastSentAt;
    if (sentAt == null) return 0;

    final Duration remaining =
        _resendCooldown - DateTime.now().difference(sentAt);
    if (remaining.isNegative || remaining.inMicroseconds == 0) return 0;
    return (remaining.inMilliseconds / 1000).ceil();
  }

  /// Checks [input] against the pending code.
  ///
  /// Consumes the code on success so it cannot be replayed, and burns it after
  /// [_maxAttempts] wrong guesses.
  OtpResult verifyCode(String input) {
    if (_attemptsExhausted) return OtpResult.tooManyAttempts;

    final String? code = _pendingCode;
    final DateTime? issuedAt = _codeIssuedAt;
    if (code == null || issuedAt == null) return OtpResult.noPendingCode;

    if (DateTime.now().difference(issuedAt) > _otpLifetime) {
      _clearPendingCode();
      return OtpResult.expired;
    }

    _attempts++;

    if (_normalizeDigits(input) != code) {
      if (_attempts >= _maxAttempts) {
        _attemptsExhausted = true;
        _clearPendingCode();
        return OtpResult.tooManyAttempts;
      }
      return OtpResult.wrongCode;
    }

    // Single use: clear before returning so a replay cannot succeed.
    _clearPendingCode();
    return OtpResult.success;
  }

  /// Phone number the pending code was sent to, or `null` when none is pending.
  String? get pendingPhone => _pendingPhone;

  String _generateCode() => _secureRandom
      .nextInt(pow(10, _otpLength).toInt())
      .toString()
      .padLeft(_otpLength, '0');

  void _clearPendingCode() {
    _pendingCode = null;
    _codeIssuedAt = null;
  }

  /// Normalizes user input: trims, drops separators, and folds Arabic-Indic
  /// digits (٠-٩ and ۰-۹, which Arabic keyboards emit) to ASCII.
  static String _normalizeDigits(String input) {
    final StringBuffer buffer = StringBuffer();
    for (final int rune in input.runes) {
      if (rune >= 0x30 && rune <= 0x39) {
        buffer.writeCharCode(rune);
      } else if (rune >= 0x0660 && rune <= 0x0669) {
        // Arabic-Indic
        buffer.writeCharCode(rune - 0x0660 + 0x30);
      } else if (rune >= 0x06F0 && rune <= 0x06F9) {
        // Extended Arabic-Indic
        buffer.writeCharCode(rune - 0x06F0 + 0x30);
      }
    }
    return buffer.toString();
  }

  Future<void> verifyPhoneNumber2({
    required String phone,
    required BuildContext context,
    required wasExisted,
    required UserModel? userModel,
  }) async {
    // Rate-limit resends per number.
    final int wait = secondsUntilResend();
    if (wait > 0 && _pendingPhone == phone) {
      showAlertToast('برجاء الانتظار $wait ثانية قبل طلب كود جديد', context);
      return;
    }

    // Store-review test account: no code is sent and none is expected, so the
    // send must be skipped entirely. Sending first and refusing to navigate on
    // failure — correct for real users — locks this account out, because the
    // gateway has nothing to deliver to.
    if (phone == reviewerTestPhone) {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (ctx) => BlocProvider<AuthCubit>.value(
            value: this,
            child: OtpPage(
              phone: phone,
              wasExisted: wasExisted,
              userModel: userModel,
            ),
          ),
        ),
      );
      return;
    }

    final String smsCode = _generateCode();

    final bool sent = await WhatsAppMessages.sendWhatsAppMessage(
        '   مرحبا بك في مقاولون, رقم التأكيد هو $smsCode ', phone);

    // The gateway call takes seconds and every caller can be popped while it is
    // in flight — constructor_login_page even races it against a 7s timeout.
    // Touching a dead context here throws instead of showing the toast.
    if (!context.mounted) return;

    // Previously the send result was discarded, so a failed send still pushed
    // the OTP page and the user waited for a code that never arrived.
    if (!sent) {
      showAlertToast(
          'تعذر إرسال كود التحقق، برجاء التحقق من الإنترنت والمحاولة مرة أخرى',
          context);
      return;
    }

    _pendingCode = smsCode;
    _pendingPhone = phone;
    _codeIssuedAt = DateTime.now();
    _lastSentAt = DateTime.now();
    _attempts = 0;
    _attemptsExhausted = false;

    showDoneToast(
        'جاري إرسالة كود التحقق علي رقم الهاتف برجاء إدخال الكود في الأسفل فور وصوله',
        context);

    Navigator.of(context).push(
      MaterialPageRoute(
        // `BlocProvider.value(value: this)`, not `create: (ctx) => AuthCubit()`:
        // a fresh instance holds no pending code, so verification on the OTP
        // page could never have succeeded against it.
        builder: (ctx) => BlocProvider<AuthCubit>.value(
          value: this,
          child: OtpPage(
            phone: phone,
            wasExisted: wasExisted,
            userModel: userModel,
          ),
        ),
      ),
    );
  }
}
