// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

import 'otp_api.dart';

/// How a Firebase Phone Auth send ended.
enum SmsSendResult {
  /// The SMS is on its way and [PhoneSmsAuth.hasPending] is now true.
  sent,

  /// Firebase verified the number without a code — Android autoretrieval, or a
  /// number Firebase itself has whitelisted for testing. The session is already
  /// live and the OTP screen must not ask for anything.
  autoResolved,

  /// The number was refused before anything was sent.
  invalidNumber,

  /// Too many sends to this number or from this device.
  quota,

  /// Anything else, including no network.
  failed,
}

/// Firebase Phone Auth, used strictly as a delivery channel.
///
/// ## Why this is not the app's identity
///
/// Apple rejected the app under Guideline 4.2.3(i) on 4 September 2026: the
/// verification code arrived over WhatsApp and nothing else, so a user without
/// WhatsApp could not log in. This is the answer to that, and it costs no new
/// vendor — the Firebase project already bills for it.
///
/// What it must not do is become the identity. Phone Auth signs the user in
/// under a uid of its own invention, while every account document here is
/// `users/+9665…`, `firestore.rules` compares `request.auth.uid` to that id in
/// fifteen places, and [ChatThreadModel.idFor] builds a thread id out of the
/// two participants' digits. A Phone Auth uid satisfies none of that.
///
/// So the session Firebase creates is temporary. Its ID token is handed to
/// `exchangePhoneSession`, which returns the same `+digits`-keyed custom token
/// `verifyOtp` mints, and [Session.signIn] takes it from there. The throwaway
/// user is deleted server-side. Nothing downstream can tell the two routes
/// apart.
class PhoneSmsAuth {
  PhoneSmsAuth({FirebaseAuth? auth}) : _injected = auth;

  /// Only set by a test. Production resolves [_auth] lazily instead.
  final FirebaseAuth? _injected;

  /// Resolved on use, never in the constructor.
  ///
  /// `AuthCubit` is constructed in `main.dart`'s provider tree, and a unit test
  /// builds one with no Firebase app at all — `auth_resend_test.dart` pins that
  /// as an invariant. Touching `FirebaseAuth.instance` from the initializer
  /// list throws `[core/no-app]` there, and would also make the cubit
  /// unbuildable on any path that runs before `Firebase.initializeApp`.
  FirebaseAuth get _auth => _injected ?? FirebaseAuth.instance;

  /// Firebase's handle on the code it just sent. Held between the send and the
  /// user typing the digits.
  String? _verificationId;

  /// The number [_verificationId] belongs to, so a user who backs out and
  /// retypes a different number cannot verify the new one against the old
  /// send.
  String? _pendingPhone;

  /// Set when Firebase resolved the number on its own, so [verify] knows the
  /// session already exists and there is nothing to check.
  bool _autoResolved = false;

  bool get hasPending => _verificationId != null || _autoResolved;

  String? get pendingPhone => _pendingPhone;

  void reset() {
    _verificationId = null;
    _pendingPhone = null;
    _autoResolved = false;
  }

  /// Asks Firebase to text a code to [phone].
  ///
  /// Waits for Firebase to call back rather than returning the moment the
  /// request is made: the caller has to know whether to push the code screen,
  /// and `verifyPhoneNumber` reports failure asynchronously. The timeout is a
  /// backstop for the case where no callback ever arrives — without one the
  /// login would hang on a spinner with nothing to cancel it.
  Future<SmsSendResult> send(String phone) async {
    reset();
    _pendingPhone = phone;

    final Completer<SmsSendResult> done = Completer<SmsSendResult>();
    void finish(SmsSendResult result) {
      if (!done.isCompleted) done.complete(result);
    }

    try {
      await _auth.verifyPhoneNumber(
        phoneNumber: phone,
        // Android can read the SMS itself and hand back a finished credential.
        // Signing in here is safe because the exchange still runs afterwards —
        // see [verify], which treats this exactly like a typed code.
        verificationCompleted: (PhoneAuthCredential credential) async {
          try {
            await _auth.signInWithCredential(credential);
            _autoResolved = true;
            finish(SmsSendResult.autoResolved);
          } catch (e) {
            debugPrint('PhoneSmsAuth: auto-resolve sign-in failed.');
            finish(SmsSendResult.failed);
          }
        },
        verificationFailed: (FirebaseAuthException e) {
          debugPrint('PhoneSmsAuth: send refused (${e.code}).');
          switch (e.code) {
            case 'invalid-phone-number':
              finish(SmsSendResult.invalidNumber);
              break;
            case 'too-many-requests':
            case 'quota-exceeded':
              finish(SmsSendResult.quota);
              break;
            default:
              finish(SmsSendResult.failed);
          }
        },
        codeSent: (String verificationId, int? resendToken) {
          _verificationId = verificationId;
          finish(SmsSendResult.sent);
        },
        // Fires long after the user has typed the code, and only tells us the
        // autoretrieval window closed. Replacing the id here keeps a late
        // callback from blanking one that is still being used.
        codeAutoRetrievalTimeout: (String verificationId) {
          _verificationId ??= verificationId;
        },
        timeout: const Duration(seconds: 60),
      );
    } catch (e) {
      debugPrint('PhoneSmsAuth: verifyPhoneNumber threw.');
      finish(SmsSendResult.failed);
    }

    return done.future.timeout(
      const Duration(seconds: 45),
      onTimeout: () => SmsSendResult.failed,
    );
  }

  /// Whether Firebase now holds a session for the number [send] was called
  /// with.
  ///
  /// Compared by digits: the uid on a phone-auth user is E.164 while
  /// [_pendingPhone] is whatever shape the UI composed, and a `+` of difference
  /// must not decide a login. Matching the number matters as much as matching
  /// "somebody is signed in" — a leftover session from a previous user would
  /// otherwise satisfy the check and admit the wrong person.
  bool _signedInAsPending() {
    final User? user = _auth.currentUser;
    final String? actual = user?.phoneNumber;
    if (actual == null || actual.isEmpty) return false;
    return _digits(actual) == _digits(_pendingPhone ?? '');
  }

  static String _digits(String value) =>
      value.replaceAll(RegExp(r'[^0-9]'), '');

  /// Checks [code] against the pending send and returns this app's session
  /// token, or `null` with an error code the caller can render.
  ///
  /// The two failure kinds are kept apart deliberately. A wrong code is the
  /// user's to fix by retyping; anything else is not, and telling someone their
  /// correct code was wrong sends them round a loop that cannot end.
  Future<PhoneSmsVerification> verify(String code) async {
    if (!hasPending) {
      return const PhoneSmsVerification(errorCode: 'no_pending_code');
    }

    try {
      if (!_autoResolved) {
        final PhoneAuthCredential credential = PhoneAuthProvider.credential(
          verificationId: _verificationId!,
          smsCode: code,
        );
        await _auth.signInWithCredential(credential);
      }
    } on FirebaseAuthException catch (e) {
      debugPrint('PhoneSmsAuth: verify refused (${e.code}).');
      switch (e.code) {
        case 'invalid-verification-code':
          return const PhoneSmsVerification(errorCode: 'wrong_code');
        case 'session-expired':
          // Firebase answers this after a wrong code, not only after a
          // timeout: one mistyped digit and the verification behind
          // `_verificationId` is spent, so the *correct* code typed next
          // fails too. Reported from a real handset, and it reads as the app
          // rejecting a code the user can see is right.
          //
          // Forgetting it here is what makes the next step obvious. With no
          // pending send, `hasPending` is false, so nothing keeps retrying
          // against a session that can never succeed, and [AuthCubit] lifts
          // the resend cooldown so a fresh code is one tap away.
          reset();
          return const PhoneSmsVerification(errorCode: 'expired');
        default:
          return const PhoneSmsVerification(errorCode: 'server');
      }
    } catch (e) {
      // Not every throw from here means the sign-in failed.
      //
      // `firebase_auth`'s Pigeon layer decodes the native result into
      // `PigeonUserDetails`, and that cast throws a `TypeError` when the native
      // SDK returns a shape the generated Dart code does not expect — *after*
      // Firebase has already signed the user in. [Session.signIn] carries the
      // same workaround for `signInWithCustomToken`, with the field report that
      // produced it; this is the same defect on `signInWithCredential`, and it
      // reached a real handset as a correct SMS code that answered
      // "تعذر إتمام تسجيل الدخول" — the code arrived, the code was right, and
      // the login failed anyway.
      //
      // So the exception is not the evidence. `_auth` is: if a session now
      // exists for the number this send was for, the verification succeeded and
      // the exchange below can proceed on it.
      if (!_signedInAsPending()) {
        debugPrint('PhoneSmsAuth: verify failed unexpectedly.');
        return const PhoneSmsVerification(errorCode: 'server');
      }
      debugPrint('PhoneSmsAuth: recovered a live session after ${e.runtimeType}.');
    }

    // Signed in as the throwaway Phone Auth user. Trade it for the real one.
    final User? user = _auth.currentUser;
    if (user == null) {
      return const PhoneSmsVerification(errorCode: 'server');
    }

    String? idToken;
    try {
      idToken = await user.getIdToken();
    } catch (e) {
      debugPrint('PhoneSmsAuth: could not read the id token.');
      return const PhoneSmsVerification(errorCode: 'network');
    }
    if (idToken == null || idToken.isEmpty) {
      return const PhoneSmsVerification(errorCode: 'server');
    }

    final OtpApiResult exchange = await OtpApi.exchangePhoneSession(idToken);
    if (!exchange.success || exchange.sessionToken == null) {
      return PhoneSmsVerification(errorCode: exchange.errorCode ?? 'server');
    }

    reset();
    return PhoneSmsVerification(sessionToken: exchange.sessionToken);
  }
}

/// Either a session token to exchange, or the reason there is none.
class PhoneSmsVerification {
  const PhoneSmsVerification({this.sessionToken, this.errorCode});

  final String? sessionToken;
  final String? errorCode;

  bool get ok => sessionToken != null && sessionToken!.isNotEmpty;
}
