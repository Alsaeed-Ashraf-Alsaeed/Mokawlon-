// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/logic/auth_cubit/otp_challenge.dart';
import 'package:real_state/shared.dart';

import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data.dart' show termsVersion;
import 'package:real_state/data/privacy_policy.dart' show privacyPolicyVersion;

import '../../ui/pages/otp_page.dart';

// Re-exported so screens that import this file for `OtpResult` keep
// compiling now that the state machine lives in its own file.
export 'package:real_state/logic/auth_cubit/otp_challenge.dart'
    show OtpChallenge, OtpResult;

// The store-review bypass used to live here, as a hard-coded number this cubit,
// the login screen and the OTP screen each checked for. It is gone, and the
// demo accounts it existed for now live in `backend/functions/index.js` — see the
// `DEFAULT_DEMO_ACCOUNTS` block there.
//
// It had to move because skipping the code check is also what skips the only
// call that mints a session: the reviewer signed in, saw a home screen that
// read fine, and had every write silently refused. Apple rejected the app for
// it twice, under 2.1(a) and 4.2.2.
//
// A demo number now takes the ordinary path through this file. Nothing below
// knows it is special; the server does, and hands back a real session.

class AuthCubit extends Cubit<AuthStates> {
  AuthCubit({
    OtpChallenge? otpChallenge,
  })  : _otp = otpChallenge ?? OtpChallenge(),
        super(AuthInitialStates());

  /// The API sign-in (55b): A1/A2/A3/A5 answer here, built from the
  /// environment on first use. A test injects [authApi]/[meApi] over a
  /// MockClient.
  ///
  /// What it does NOT do, on purpose: ask whether a number has an account
  /// before the code (A1 answers the same for every well-formed number — a
  /// pre-code check is an enumeration oracle over every phone in the Kingdom,
  /// and this is a security improvement shipping as a UX regression: the
  /// sign-in page learns "new number" only after the code, and then asks for a
  /// name and a role); and send SMS (`channel_unavailable` until a Saudi vendor
  /// exists). The contractor's CR `serial` has NO API field: it is collected
  /// and goes nowhere, and the card's company badge never shows.
  AuthApi? authApi;
  MeApi? meApi;
  PlacesApi? placesApi;
  TradesApi? tradesApi;

  /// What A2 last answered on this cubit: whether the number is new, and the
  /// ticket [completeApiSignUp] spends.
  VerifyOutcome? lastVerify;

  /// A2's refusal behind the last [OtpResult.wrongCode]: it carries the tries
  /// the code has left, which the code page says, as the site does.
  ApiException? lastWrongCode;

  /// The phone the API says is signed in, once B1 answered; the screens store
  /// THIS, not the typed number (the API's own spelling of it).
  String? signedInPhone;

  /// Builds the API clients from the environment on first use; a test sets
  /// the fields before that.
  void _armApi() {
    if (authApi != null) return;
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    authApi = AuthApi(client);
    meApi = MeApi(client);
    placesApi = PlacesApi.shared();
    tradesApi = TradesApi.shared();
  }

  /// The sentence for an API refusal, by code; anything else is the generic one.
  String describeApiError(Object e) => e is ApiException ? apiMessage(e) : kApiGenericMessage;

  String phone = '';
  /// Expiry, single use, the attempt cap and the resend cooldown, all in one
  /// testable place. See [OtpChallenge].
  final OtpChallenge _otp;

  /// Which way the user asked for the code.
  ///
  /// `whatsapp` matches what the screens preselect, so a resend that somehow
  /// arrives before a screen has set this goes the same way the original send
  /// did. Every screen assigns it explicitly before requesting a code.
  ///
  /// The route that satisfies Guideline 4.2.3(i) is `sms`, and it is always
  /// one tap away — the requirement is that a login exists which needs no
  /// other app, not that it is the one selected first.
  String channel = 'whatsapp';

  /// A2 over the API. Success stores the tokens for an existing number, or
  /// keeps the ticket for a new one; the screen reads [lastVerify].
  Future<OtpResult> _verifyCodeApi(String input, {required String phone}) async {
    try {
      lastVerify = await authApi!.verifyOtp(phone, input);
      if (!lastVerify!.isNew) signedInPhone = (await meApi!.me()).phone;
      return OtpResult.success;
    } on ApiException catch (e) {
      switch (e.code) {
        case 'wrong_code':
        case 'invalid_code':
          lastWrongCode = e;
          return OtpResult.wrongCode;
        case 'expired':
          _otp.clearCooldown();
          return OtpResult.expired;
        case 'too_many_attempts':
        case 'rate_limited':
          return OtpResult.tooManyAttempts;
        case 'no_pending_code':
          return OtpResult.noPendingCode;
        case 'account_unavailable':
          return OtpResult.accountUnavailable;
        case 'network':
          return OtpResult.networkError;
        default:
          return OtpResult.serverError;
      }
    }
  }

  /// A3 then the profile: spends the ticket A2 left with a name,
  /// a role and the acceptance of the terms and the privacy policy — by the
  /// versions of the texts this build shows ([termsVersion],
  /// [privacyPolicyVersion]), which every caller has asked the person to accept
  /// first (the signup pages and the wall: «الموافقة على الشروط») — then B2 (the city, resolved through the catalogue — a word
  /// it does not know is not sent) and, for a contractor, B3 (the trades, the
  /// same way, at most twenty). `model` is what the signup pages collected;
  /// `name`/`role` override it for the signup wall. Answers the signed-in
  /// account as the API sees it, and sets [signedInPhone].
  Future<UserModel> completeApiSignUp({UserModel? model, String? name, String? role}) async {
    final VerifyOutcome? verified = lastVerify;
    if (verified == null || verified.signupToken == null || verified.signupToken!.isEmpty) {
      throw const ApiException(401, 'signup_token_invalid');
    }
    final String theName = (name ?? model?.name ?? '').trim();
    final String theRole = role ?? (model == null || model.wasCustomer ? 'customer' : 'contractor');
    await authApi!.register(
      signupToken: verified.signupToken!,
      name: theName,
      role: theRole,
      termsVersion: termsVersion,
      privacyVersion: privacyPolicyVersion,
    );
    // From here the account EXISTS and the tokens are stored: a refusal of the
    // profile writes below is not a failed sign-up — the ticket is spent, a
    // retry would meet «انتهت صلاحية التسجيل» for an account that is there —
    // so they are best effort, logged, and the profile page is where a missing
    // city or trade is set later (c8, 55b). And each write is its OWN best
    // effort: a city the server refuses (a stale cached catalogue) says nothing
    // about the trades, and a contractor who lost both would have two things
    // to fix instead of one.
    UserModel me = await meApi!.me();
    try {
      final int? cityId = model == null || placesApi == null ? null : await MeApi.cityIdFor(placesApi!, model.location);
      if (cityId != null) me = await meApi!.patchMe(cityId: cityId);
    } catch (e) {
      debugPrint('AuthCubit: registered, but the city was not saved: $e');
    }
    if (theRole == 'contractor' && model != null && tradesApi != null) {
      try {
        final List<int> tradeIds = await MeApi.tradeIdsFor(tradesApi!, model.services);
        if (tradeIds.isNotEmpty) me = await meApi!.putServices(tradeIds);
      } catch (e) {
        debugPrint('AuthCubit: registered, but the trades were not saved: $e');
      }
    }
    signedInPhone = me.phone;
    return me;
  }

  /// Seconds the caller must wait before another code may be requested.
  ///
  /// Returns `0` when a resend is allowed right now.
  int secondsUntilResend() => _otp.secondsUntilResend();

  /// Checks [input] against the code the **server** issued for [phone].
  ///
  /// Verification moved off the device along with generation. Previously
  /// `OtpChallenge` both minted the code and checked it, which meant the
  /// expected answer sat in the app's memory before the user typed anything —
  /// a cap on guessing, not a barrier to anyone willing to read it. Expiry,
  /// the attempt cap and single use are now enforced by `verifyOtp` against a
  /// peppered hash the client never sees.
  ///
  /// [phone] is passed explicitly rather than read from local state because
  /// the screen already knows it, and the server is the only thing holding a
  /// pending code — there is no local challenge left to disagree with.
  Future<OtpResult> verifyCode(String input, {required String phone}) async {
    _armApi();
    return _verifyCodeApi(input, phone: phone);
  }

  /// Phone number the pending code was sent to, or `null` when none is pending.
  String? get pendingPhone => _otp.pendingPhone;

  /// Sends a fresh code to [phone] **without navigating**.
  ///
  /// [verifyPhoneNumber2] both sends and pushes the OTP screen, so the OTP
  /// screen could not call it to resend — doing so would stack a second copy
  /// of itself. Without this there was no resend at all: the screen simply
  /// told the user to press back and start again, which throws away the
  /// pending challenge and makes them retype their number.
  ///
  /// Returns `null` when a code is on its way, or an Arabic message explaining
  /// why not. The cooldown is enforced here rather than in the UI so it cannot
  /// be bypassed by rebuilding the screen.
  Future<String?> resendCodeTo(String phone) async {
    final int wait = secondsUntilResend();
    if (wait > 0) return 'برجاء الانتظار $wait ثانية قبل طلب كود جديد';

    // A1, as [verifyPhoneNumber2] asks for the first code.
    _armApi();
    try {
      await authApi!.requestOtp(phone, channel: channel);
    } catch (e) {
      return describeApiError(e);
    }
    // Starts the countdown on the resend button. The code itself stays on the
    // server — see [OtpChallenge.noteSent].
    _otp.noteSent(phone: phone);
    return null;
  }

  Future<void> verifyPhoneNumber2({
    required String phone,
    required BuildContext context,
    required wasExisted,
    required UserModel? userModel,
  }) async {
    // Rate-limit resends per number.
    final int wait = secondsUntilResend();
    if (wait > 0 && _otp.pendingPhone == phone) {
      showAlertToast('برجاء الانتظار $wait ثانية قبل طلب كود جديد', context);
      return;
    }

    // A1. The picker's SMS is refused by name (see the header); a refusal's
    // Arabic is by code. Then the OTP page, with the page's own belief in
    // `wasExisted` — the truth is A2's.
    _armApi();
    try {
      await authApi!.requestOtp(phone, channel: channel);
    } catch (e) {
      if (!context.mounted) return;
      showAlertToast(describeApiError(e), context);
      return;
    }
    if (!context.mounted) return;
    _otp.noteSent(phone: phone);
    showDoneToast('جاري إرسال كود التحقق عبر واتساب، برجاء إدخاله في الأسفل فور وصوله', context);
    Navigator.of(context).push(
      MaterialPageRoute(
        // `BlocProvider.value(value: this)`, not `create: (ctx) => AuthCubit()`:
        // a fresh instance holds no pending code, so verification on the OTP
        // page could never have succeeded against it.
        builder: (ctx) => BlocProvider<AuthCubit>.value(
          value: this,
          child: OtpPage(phone: phone, wasExisted: wasExisted, userModel: userModel),
        ),
      ),
    );
  }
}
