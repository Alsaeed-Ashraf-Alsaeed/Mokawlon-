// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math';

/// Outcome of a single [OtpChallenge.verify] attempt.
enum OtpResult {
  success,
  wrongCode,
  expired,
  tooManyAttempts,

  /// No code has been issued (or the last one was consumed/cleared): the user
  /// has to request a new one.
  noPendingCode,

  /// The server answered, but with something this app does not understand.
  ///
  /// Kept apart from [networkError] because the two ask the user for opposite
  /// things. "Check your connection" is actively misleading when the
  /// connection is fine and the server rejected the request — it sends someone
  /// to their router while the real fault sits on the other end, and on a
  /// working connection they will retry until the attempt cap burns the code.
  serverError,

  /// The API build: the code was right, and A2 refused the number's account —
  /// deleted or suspended (`account_unavailable`). No retry changes that, so
  /// it is not a [serverError], whose sentence asks for one.
  accountUnavailable,

  /// The verification server could not be reached.
  ///
  /// Only ever produced by the server-backed path in `AuthCubit`; the local
  /// [OtpChallenge] never returns it. It exists because "we could not ask" and
  /// "the code was wrong" must not look the same to the user — telling someone
  /// their correct code is wrong because their train went into a tunnel sends
  /// them to request another one, which the cooldown then refuses.
  networkError,
}

/// The pending one-time code, and every rule that governs it.
///
/// Extracted from `AuthCubit` so the rules that actually protect an account —
/// expiry, single use, the attempt cap, the resend cooldown — can be exercised
/// without a network call, a `BuildContext` or a live Firebase. Arming a code
/// used to be reachable only through `verifyPhoneNumber2`, which sends a
/// WhatsApp message and pushes a route, so none of this logic had a test.
///
/// Behaviour is unchanged from the version that lived in the cubit; only the
/// clock and the random source are injectable now, which is what lets expiry
/// and cooldown be tested without sleeping through them.
///
/// **This no longer authenticates anything, and must not be made to again.**
/// The move to server-side OTP is done: `AuthCubit` sends through
/// `OtpApi.requestOtp` and verifies through `OtpApi.verifyOtp`, which owns the
/// code, hashes it with a pepper in Secret Manager, enforces expiry, single use
/// and the attempt cap, and mints the Firebase custom token. Nothing on the
/// device holds a code to check against — see [noteSent], and [arm], which
/// survives only for the tests that pin these rules.
///
/// What is left here is presentation and bookkeeping: the resend countdown, and
/// the local mirror of rules the server enforces anyway. Do not route a
/// verification decision back through it.
class OtpChallenge {
  OtpChallenge({
    Random? random,
    DateTime Function()? clock,
  })  : _random = random ?? Random.secure(),
        _clock = clock ?? DateTime.now;

  /// Cryptographically secure by default — a plain `Random()` is a predictable
  /// PRNG, so codes drawn from it are guessable from a couple of samples.
  final Random _random;

  /// Injectable so tests can move time without sleeping.
  final DateTime Function() _clock;

  /// Number of digits in a generated code. Six digits = 1e6 possibilities.
  static const int codeLength = 6;

  /// How long a code stays valid after it is sent.
  static const Duration lifetime = Duration(minutes: 5);

  /// Minimum delay between two sends to the same number.
  static const Duration resendCooldown = Duration(seconds: 60);

  /// Wrong guesses allowed before the code is burned.
  static const int maxAttempts = 5;

  /// The pending code. Private on purpose: it never travels inside an emitted
  /// state and is never a widget parameter, so nothing outside can read it.
  String? _code;
  String? _phone;
  DateTime? _issuedAt;
  DateTime? _lastSentAt;
  int _attempts = 0;
  bool _attemptsExhausted = false;

  /// Phone number the pending code was sent to, or `null` when none is pending.
  String? get pendingPhone => _phone;

  /// Whether a code is currently armed and unexpired.
  bool get hasPendingCode {
    final DateTime? issuedAt = _issuedAt;
    if (_code == null || issuedAt == null) return false;
    return _clock().difference(issuedAt) <= lifetime;
  }

  /// Seconds the caller must wait before another code may be requested.
  ///
  /// Returns `0` when a resend is allowed right now.
  int secondsUntilResend() {
    final DateTime? sentAt = _lastSentAt;
    if (sentAt == null) return 0;

    final Duration remaining = resendCooldown - _clock().difference(sentAt);
    if (remaining.isNegative || remaining.inMicroseconds == 0) return 0;
    return (remaining.inMilliseconds / 1000).ceil();
  }

  /// Generates a code without arming it.
  ///
  /// Separate from [arm] because the caller has to get the code to the user
  /// before it becomes the expected answer: arming a code the gateway then
  /// failed to deliver would leave the user staring at a screen expecting a
  /// message that never arrives.
  String generateCode() =>
      _random.nextInt(pow(10, codeLength).toInt()).toString().padLeft(
            codeLength,
            '0',
          );

  /// Records that the *server* sent a code to [phone], starting the resend
  /// cooldown without arming anything to verify against.
  ///
  /// With server-side OTP the code never reaches this device — it is hashed
  /// with a pepper in Secret Manager and checked by `verifyOtp`. So there is
  /// nothing to put in [_code], and [arm] cannot be used: passing it a
  /// placeholder would leave [hasPendingCode] and [verify] claiming to know an
  /// answer they do not have.
  ///
  /// What is still wanted locally is the countdown on the resend button, which
  /// is purely presentational — the server enforces its own cooldown and
  /// answers `cooldown` regardless of what this thinks.
  void noteSent({required String phone}) {
    _code = null;
    _phone = phone;
    _issuedAt = null;
    _lastSentAt = _clock();
    _attempts = 0;
    _attemptsExhausted = false;
  }

  /// Drops the resend cooldown, because there is no longer anything to wait
  /// for.
  ///
  /// The cooldown exists to stop somebody hammering the send button while a
  /// perfectly good code is already in their hand. When the verification behind
  /// it is *dead* — Firebase answered `session-expired`, which it does after a
  /// wrong code as well as after a timeout — that reasoning inverts: the only
  /// way forward is a new code, and making the user wait a minute to ask for
  /// one strands them on a screen where nothing they type can work.
  ///
  /// Leaves [_phone] alone so the screen still knows whose code it is asking
  /// for.
  void clearCooldown() {
    _lastSentAt = null;
  }

  /// Arms [code] for [phone], starting the lifetime and the resend cooldown and
  /// clearing any attempts spent against a previous code.
  void arm({required String phone, required String code}) {
    _code = code;
    _phone = phone;
    _issuedAt = _clock();
    _lastSentAt = _clock();
    _attempts = 0;
    _attemptsExhausted = false;
  }

  /// Checks [input] against the pending code.
  ///
  /// Consumes the code on success so it cannot be replayed, and burns it after
  /// [maxAttempts] wrong guesses.
  OtpResult verify(String input) {
    if (_attemptsExhausted) return OtpResult.tooManyAttempts;

    final String? code = _code;
    final DateTime? issuedAt = _issuedAt;
    if (code == null || issuedAt == null) return OtpResult.noPendingCode;

    if (_clock().difference(issuedAt) > lifetime) {
      _clearCode();
      return OtpResult.expired;
    }

    _attempts++;

    if (normalizeDigits(input) != code) {
      if (_attempts >= maxAttempts) {
        _attemptsExhausted = true;
        _clearCode();
        return OtpResult.tooManyAttempts;
      }
      return OtpResult.wrongCode;
    }

    // Single use: clear before returning so a replay cannot succeed.
    _clearCode();
    return OtpResult.success;
  }

  void _clearCode() {
    _code = null;
    _issuedAt = null;
  }

  /// Normalizes user input: drops separators and folds Arabic-Indic digits
  /// (٠-٩ and ۰-۹, which Arabic keyboards emit) to ASCII.
  static String normalizeDigits(String input) {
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
}
