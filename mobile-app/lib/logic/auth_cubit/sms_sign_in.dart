// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The SMS sign-in code (owner, 7 Nov 2026, first-hand: "app sender for the whatsapp and
// firebase for sms"). WhatsApp codes are the API's own (A1/A2, Appsenders). An SMS code is
// FIREBASE's: Firebase texts it and checks it, and the API never sees it. What reaches the API is
// Firebase's ID token, whose phone_number claim is the proof (POST /auth/firebase, server by
// main2). Firebase's own sign-in is dropped the moment the token is read: the only session this
// app holds is the API's.
//
// A seam, so the cubit and the code page are tested without Firebase, and so a development build
// can point Firebase at the local Auth Emulator (FIREBASE_AUTH_EMULATOR=host:port) instead of the
// live project. A release build ignores that define.
import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

/// Why Firebase would not send or check a code, by a code the cubit maps to its results.
class SmsSignInError implements Exception {
  const SmsSignInError(this.code);

  /// One of: `invalid_phone`, `wrong_code`, `expired`, `too_many_requests`, `network`,
  /// `no_pending_code`, `channel_unavailable` (SMS cannot be sent at all: quota, provider off, or
  /// the app not set up in the console), `failed`.
  final String code;

  @override
  String toString() => 'SmsSignInError($code)';
}

/// How a send ended: a code is on its way, or the phone was verified without one (Android's
/// instant verification), so there is nothing to type.
enum SmsSendOutcome { codeSent, verified }

abstract class SmsSignIn {
  /// Asks Firebase to text [phone] (E.164). Throws [SmsSignInError].
  Future<SmsSendOutcome> send(String phone);

  /// Checks [code] with Firebase (or uses the instant verification, when [code] is empty and one
  /// is held), and answers the fresh ID token. Throws [SmsSignInError].
  Future<String> verify(String code);

  /// A new ID token for the same Firebase sign-in, for one retry after `token_used`.
  Future<String> refreshedToken();

  /// Drops Firebase's sign-in. Best effort.
  Future<void> signOut();
}

/// Firebase's answer codes, as [SmsSignInError] codes.
String smsErrorCode(String firebaseCode) {
  switch (firebaseCode) {
    case 'invalid-phone-number':
    case 'missing-phone-number':
      return 'invalid_phone';
    case 'invalid-verification-code':
    case 'missing-verification-code':
      return 'wrong_code';
    case 'session-expired':
    case 'code-expired':
      return 'expired';
    case 'too-many-requests':
      return 'too_many_requests';
    // Not the person's doing, and not cured by trying again: the line that sends them to WhatsApp.
    case 'quota-exceeded':
    case 'operation-not-allowed':
    case 'app-not-authorized':
    case 'missing-client-identifier':
    case 'invalid-app-credential':
    case 'missing-app-credential':
    case 'invalid-api-key':
      return 'channel_unavailable';
    case 'network-request-failed':
      return 'network';
    case 'invalid-verification-id':
    case 'missing-verification-id':
      return 'no_pending_code';
    default:
      return 'failed';
  }
}

/// The real one, over `firebase_auth`.
class FirebaseSmsSignIn implements SmsSignIn {
  FirebaseSmsSignIn({FirebaseAuth? auth}) : _given = auth;

  final FirebaseAuth? _given;
  FirebaseAuth? _armed;
  String? _verificationId;
  PhoneAuthCredential? _instant;

  static const String _emulator = String.fromEnvironment('FIREBASE_AUTH_EMULATOR');

  Future<FirebaseAuth> _auth() async {
    if (_armed != null) return _armed!;
    final FirebaseAuth auth = _given ?? FirebaseAuth.instance;
    if (!kReleaseMode && _emulator.isNotEmpty) {
      final int colon = _emulator.lastIndexOf(':');
      final String host = colon > 0 ? _emulator.substring(0, colon) : _emulator;
      final int port = colon > 0 ? int.tryParse(_emulator.substring(colon + 1)) ?? 9099 : 9099;
      await auth.useAuthEmulator(host, port);
      // The emulator checks no app, so the SDK must not try to. On an iOS simulator FirebaseAuth
      // verifies the app with its reCAPTCHA page, which it opens at https://<the emulator's
      // host>/__/auth/handler; the emulator speaks plain http and serves no such page, so the send
      // never comes back. FirebaseAuth 12 says it in its own source: with this setting it does not
      // fetch the reCAPTCHA config, «as this is not implemented in emulator». The URL scheme
      // check (Info.plist) still runs first, so an emulator walk still proves the scheme is
      // registered. Only inside this branch: a release build, or a build given no emulator, never
      // sets it (test/sms_emulator_skips_app_check_test.dart holds both).
      await auth.setSettings(appVerificationDisabledForTesting: true);
    }
    return _armed = auth;
  }

  @override
  Future<SmsSendOutcome> send(String phone) async {
    final FirebaseAuth auth = await _auth();
    _verificationId = null;
    _instant = null;
    final Completer<SmsSendOutcome> done = Completer<SmsSendOutcome>();
    try {
      await auth.verifyPhoneNumber(
        phoneNumber: phone,
        timeout: const Duration(seconds: 60),
        verificationCompleted: (PhoneAuthCredential credential) {
          // Instant verification, or the code read off the SMS by the phone. Either way the
          // credential is held: an empty code on the page signs in with it.
          _instant = credential;
          if (!done.isCompleted) done.complete(SmsSendOutcome.verified);
        },
        verificationFailed: (FirebaseAuthException e) {
          if (!done.isCompleted) done.completeError(SmsSignInError(smsErrorCode(e.code)));
        },
        codeSent: (String verificationId, int? _) {
          _verificationId = verificationId;
          if (!done.isCompleted) done.complete(SmsSendOutcome.codeSent);
        },
        codeAutoRetrievalTimeout: (String verificationId) => _verificationId ??= verificationId,
      );
    } on FirebaseAuthException catch (e) {
      throw SmsSignInError(smsErrorCode(e.code));
    } catch (_) {
      throw const SmsSignInError('failed');
    }
    return done.future;
  }

  @override
  Future<String> verify(String code) async {
    final FirebaseAuth auth = await _auth();
    final PhoneAuthCredential? credential = code.isEmpty
        ? _instant
        : (_verificationId == null
            ? null
            : PhoneAuthProvider.credential(verificationId: _verificationId!, smsCode: code));
    if (credential == null) throw const SmsSignInError('no_pending_code');
    try {
      final UserCredential signedIn = await auth.signInWithCredential(credential);
      final String? token = await signedIn.user?.getIdToken();
      if (token == null || token.isEmpty) throw const SmsSignInError('failed');
      _verificationId = null;
      _instant = null;
      return token;
    } on SmsSignInError {
      rethrow;
    } on FirebaseAuthException catch (e) {
      throw SmsSignInError(smsErrorCode(e.code));
    } catch (_) {
      // Anything else (a plugin that cannot read its own reply, a platform error) is a failure
      // the page can say, never a wait that does not end.
      throw const SmsSignInError('failed');
    }
  }

  @override
  Future<String> refreshedToken() async {
    final FirebaseAuth auth = await _auth();
    try {
      final String? token = await auth.currentUser?.getIdToken(true);
      if (token == null || token.isEmpty) throw const SmsSignInError('failed');
      return token;
    } on SmsSignInError {
      rethrow;
    } on FirebaseAuthException catch (e) {
      throw SmsSignInError(smsErrorCode(e.code));
    } catch (_) {
      // Anything else (a plugin that cannot read its own reply, a platform error) is a failure
      // the page can say, never a wait that does not end.
      throw const SmsSignInError('failed');
    }
  }

  @override
  Future<void> signOut() async {
    try {
      await (await _auth()).signOut();
    } catch (_) {
      // Nothing of this app's rides on Firebase's sign-in.
    }
  }
}
