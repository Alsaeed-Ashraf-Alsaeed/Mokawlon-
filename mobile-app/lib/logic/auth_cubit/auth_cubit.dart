// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/otp_api.dart';
import 'package:real_state/data/web_services/users_firestore/phone_sms_auth.dart';
import 'package:real_state/data/web_services/users_firestore/session.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/logic/auth_cubit/otp_challenge.dart';
import 'package:real_state/shared.dart';

import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data.dart' show termsVersion;
import 'package:real_state/data/privacy_policy.dart' show privacyPolicyVersion;
import '../../data/web_services/users_firestore/users_firestore.dart';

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
// It had to move because skipping `verifyOtp` is also what skips the only call
// that mints a Firebase session. That was harmless while the database was
// unauthenticated and became fatal the day `firestore.rules` started checking
// `request.auth.uid`: the reviewer signed in, saw a home screen that read fine,
// and had every write silently refused — then got logged out on the next launch
// by the stale-session check in `main.dart`. Apple rejected the app for it
// twice, under 2.1(a) and 4.2.2.
//
// A demo number now takes the ordinary path through this file. Nothing below
// knows it is special; the server does, and hands back a real session token.

class AuthCubit extends Cubit<AuthStates> {
  AuthCubit({
    NotificationsFirestore? notificationsFirestore,
    OtpChallenge? otpChallenge,
    PhoneSmsAuth? phoneSmsAuth,
  })  : _notifications = notificationsFirestore ?? NotificationsFirestore(),
        _otp = otpChallenge ?? OtpChallenge(),
        _sms = phoneSmsAuth ?? PhoneSmsAuth(),
        super(AuthInitialStates());

  UsersFirestore usersFirestore = UsersFirestore();

  /// The API sign-in (55b), present only when the build names an API — then
  /// A1/A2/A3/A5 answer here and `OtpApi`/`Session` are never called; with no
  /// API_URL every line below reaches the same Firestore code in the same
  /// order. A test injects [authApi]/[meApi] over a MockClient.
  ///
  /// What the API build does NOT do, on purpose: ask whether a number has an
  /// account before the code (A1 answers the same for every well-formed
  /// number — the old pre-code check was an enumeration oracle over every
  /// phone in the Kingdom, and this is a security improvement shipping as a
  /// UX regression: the sign-in page learns "new number" only after the code,
  /// and then asks for a name and a role); and send SMS (`channel_unavailable`
  /// until a Saudi vendor exists — the Firebase SMS door is the Firestore
  /// build's). The contractor's CR `serial` has NO API field: on this build it
  /// is collected and goes nowhere, and the card's company badge never shows.
  AuthApi? authApi;
  MeApi? meApi;
  PlacesApi? placesApi;
  TradesApi? tradesApi;

  /// Whether sign-in is the API's. It arms the clients first: the sign-in and
  /// sign-up pages' questions ([accountAssumedBeforeCode],
  /// [numberTakenBeforeCode]) ask it before anything else has used the cubit,
  /// and when it only looked at [authApi] it answered no to that first question
  /// on every API build — so the first tap went to the existence check this
  /// build refuses, and threw (measured on Small_Phone, four times).
  bool get apiSignIn {
    _armApi();
    return authApi != null;
  }

  /// What A2 last answered on this cubit: whether the number is new, and the
  /// ticket [completeApiSignUp] spends.
  VerifyOutcome? lastVerify;

  /// A2's refusal behind the last [OtpResult.wrongCode] on the API build: it
  /// carries the tries the code has left, which the code page says, as the
  /// site does. Never set on the Firestore build, whose challenge counts none.
  ApiException? lastWrongCode;

  /// The phone the API says is signed in, once B1 answered; the screens store
  /// THIS, not the typed number (the API's own spelling of it).
  String? signedInPhone;

  /// Builds the API clients from the environment on first use when the build
  /// names an API; a test sets the fields before that.
  void _armApi() {
    if (authApi != null || !ApiConfig.enabled) return;
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    authApi = AuthApi(client);
    meApi = MeApi(client);
    placesApi = PlacesApi.shared();
    tradesApi = TradesApi.shared();
  }

  /// The sentence for an API refusal, by code; anything else is the generic one.
  String describeApiError(Object e) => e is ApiException ? apiMessage(e) : kApiGenericMessage;

  /// Used for exactly one thing: the welcome entry written when an account is
  /// created. See [storeUserDataFromCubit].
  final NotificationsFirestore _notifications;

  String phone = '';
  /// Expiry, single use, the attempt cap and the resend cooldown, all in one
  /// testable place. See [OtpChallenge].
  final OtpChallenge _otp;

  /// The SMS channel. Only in play when the server answers a request with
  /// [OtpMode.firebase]; see [PhoneSmsAuth] for why the session it creates is
  /// thrown away rather than used.
  final PhoneSmsAuth _sms;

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

  /// Whether the pending verification for [phone] belongs to Firebase rather
  /// than to `verifyOtp`. Read by the OTP screen to label itself.
  ///
  /// Scoped to a number on purpose. The un-scoped version of this asked only
  /// "is any Firebase send outstanding", which stayed true after the user
  /// backed out of one number and typed another — so a demo account, which
  /// sends nothing at all, was announced on the OTP screen as
  /// "أرسلنا رمزاً برسالة نصية". Somebody then waits for a text that was never
  /// sent and concludes SMS is broken. It reads as a broken integration and it
  /// is only a stale flag.
  bool isSmsPendingFor(String phone) =>
      _sms.hasPending && _sms.pendingPhone == phone;


  /// The welcome screen's question before it asks for the code: does this
  /// number have an account? The API build cannot know before the code — A1
  /// answers the same for every number — so it assumes one, and the code
  /// decides; the Firestore build asks.
  Future<bool> accountAssumedBeforeCode(String phone) async =>
      apiSignIn || await checkUserExistanceFromCubit(phone);

  /// The sign-up pages' question before they ask for the code: is this number
  /// already used? Never on the API build, which learns it only after the code;
  /// the Firestore build asks.
  Future<bool> numberTakenBeforeCode(String phone) async =>
      !apiSignIn && await checkUserExistanceFromCubit(phone);

  /// Whether the number has an account, asked before the code — for the two
  /// questions above only. The pages used to ask it themselves, each behind an
  /// expression of its own, and that is where the API build's first tap threw
  /// (P-2); so `flutter analyze` refuses any caller outside this file and the
  /// tests.
  @visibleForTesting
  Future<bool> checkUserExistanceFromCubit(String phone) async {
    // Removed at the SOURCE on the API build, not only at the pages (c8, 55b):
    // a pre-code existence answer is the enumeration oracle A1 refuses to be,
    // and a page that kept its guard on the toast and dropped it on the query
    // would bring it back. No caller on this build may ask.
    _armApi();
    if (apiSignIn) {
      throw StateError('no account-existence check before the code on the API build');
    }
    return await usersFirestore.checkUserExistance(phone);
  }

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

  /// A3 then the profile (API build): spends the ticket A2 left with a name,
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
    if (apiSignIn) return _verifyCodeApi(input, phone: phone);
    // The SMS route checks the code with Firebase, then trades the result for
    // the same `+digits` session `verifyOtp` mints. Everything after the
    // exchange is identical, deliberately: one sign-in path, two doors.
    if (_sms.hasPending && _sms.pendingPhone == phone) {
      final PhoneSmsVerification sms = await _sms.verify(input);
      if (!sms.ok) {
        switch (sms.errorCode) {
          case 'wrong_code':
            return OtpResult.wrongCode;
          case 'expired':
            // The Firebase session is spent — see the `session-expired` note in
            // [PhoneSmsAuth.verify], which is reached by mistyping a digit as
            // well as by running out of time. Nothing the user types can
            // succeed now, so the minute they would otherwise wait before
            // asking for a new code buys nobody anything and strands them.
            _otp.clearCooldown();
            return OtpResult.expired;
          case 'no_pending_code':
            return OtpResult.noPendingCode;
          case 'network':
            return OtpResult.networkError;
          default:
            return OtpResult.serverError;
        }
      }
      final bool smsSignedIn =
          await Session.signIn(sms.sessionToken, expectedUid: phone);
      if (!smsSignedIn) {
        debugPrint('AuthCubit: SMS-verified $phone but no Firebase session.');
        return OtpResult.networkError;
      }
      return OtpResult.success;
    }

    final OtpApiResult result = await OtpApi.verifyOtp(phone, input);
    if (result.success) {
      // The code was right, so this is the one moment the app can prove who it
      // is. `verifyOtp` mints a Firebase custom token for exactly this, and
      // exchanging it here is what puts a real `request.auth.uid` behind every
      // later Firestore call.
      //
      // A failed exchange is now a failed login, and that is a deliberate
      // change from "log them in anyway and hope".
      //
      // Every review, hire and reputation write this build makes is checked
      // against `request.auth.uid`. Without a session they do not fail loudly —
      // they come back `permission-denied` one screen at a time, which reaches
      // the user as buttons that do nothing and lists that are empty. Being
      // told the sign-in did not work, and getting a retry, is strictly better
      // than being told it worked and then finding out a screen at a time.
      //
      // It also stops a stale-session account existing at all: `main.dart`
      // already drops a stored phone with no Firebase session behind it, so a
      // user admitted without one is bounced back to this screen on their next
      // cold start regardless.
      // The uid `verifyOtp` mints is the phone in `+digits` shape, so it is
      // also what a recovered session has to match to be this user's.
      final bool signedIn =
          await Session.signIn(result.sessionToken, expectedUid: phone);
      if (!signedIn) {
        debugPrint('AuthCubit: verified $phone but no Firebase session.');
        return OtpResult.networkError;
      }
      return OtpResult.success;
    }

    switch (result.errorCode) {
      case 'wrong_code':
        return OtpResult.wrongCode;
      case 'expired':
        return OtpResult.expired;
      case 'too_many_attempts':
        return OtpResult.tooManyAttempts;
      case 'no_pending_code':
        return OtpResult.noPendingCode;
      case 'network':
        return OtpResult.networkError;
      default:
        // An unrecognised server error is not a wrong code. Reporting it as one
        // would tell a user with the right code to try again until the attempt
        // cap burns their session.
        //
        // It is not a network failure either, which is what this used to
        // claim. The server answered — `method_not_allowed` and
        // `invalid_request` both reach here — so blaming the connection points
        // the user at the one thing that is demonstrably working.
        return OtpResult.serverError;
    }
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

    // A1 over the API, as [verifyPhoneNumber2] asks for the first code. This
    // used to call the Firebase function on every build, so on the API build a
    // resend asked the old backend for a code the new one would then check.
    _armApi();
    if (apiSignIn) {
      try {
        await authApi!.requestOtp(phone, channel: channel);
      } catch (e) {
        return describeApiError(e);
      }
      _sms.reset();
      _otp.noteSent(phone: phone);
      return null;
    }

    final OtpApiResult result =
        await OtpApi.requestOtp(phone, channel: channel);
    if (!result.success) return result.message;

    if (result.mode == OtpMode.firebase) {
      final SmsSendResult sent = await _sms.send(phone);
      final String? failure = _smsFailureMessage(sent);
      if (failure != null) return failure;
    } else {
      _sms.reset();
    }

    // Starts the countdown on the resend button. The code itself stays on the
    // server — see [OtpChallenge.noteSent].
    _otp.noteSent(phone: phone);
    return null;
  }

  /// Arabic for a Firebase send that did not happen, or `null` when it did.
  ///
  /// [SmsSendResult.autoResolved] is a success with nothing left to type —
  /// Android read the message itself. The OTP screen still opens, and the first
  /// [verifyCode] on it completes against the session Firebase already made.
  String? _smsFailureMessage(SmsSendResult result) {
    switch (result) {
      case SmsSendResult.sent:
      case SmsSendResult.autoResolved:
        return null;
      case SmsSendResult.invalidNumber:
        return 'رقم الهاتف غير صحيح';
      case SmsSendResult.quota:
        return 'تم تجاوز عدد الرسائل المسموح بها، برجاء المحاولة لاحقا';
      case SmsSendResult.failed:
        return 'تعذر إرسال الرسالة النصية، برجاء المحاولة أو اختيار واتساب';
    }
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

    _armApi();
    if (apiSignIn) {
      // A1 over the API. The picker's SMS is refused by name (see the header);
      // a refusal's Arabic is by code. Then the same OTP page as the Firestore
      // path, with the page's own belief in `wasExisted` — the truth is A2's.
      try {
        await authApi!.requestOtp(phone, channel: channel);
      } catch (e) {
        if (!context.mounted) return;
        showAlertToast(describeApiError(e), context);
        return;
      }
      if (!context.mounted) return;
      _sms.reset();
      _otp.noteSent(phone: phone);
      showDoneToast('جاري إرسال كود التحقق عبر واتساب، برجاء إدخاله في الأسفل فور وصوله', context);
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (ctx) => BlocProvider<AuthCubit>.value(
            value: this,
            child: OtpPage(phone: phone, wasExisted: wasExisted, userModel: userModel),
          ),
        ),
      );
      return;
    }

    final OtpApiResult result =
        await OtpApi.requestOtp(phone, channel: channel);

    // The call takes seconds and every caller can be popped while it is in
    // flight. Touching a dead context here throws instead of showing the toast.
    //
    // Logged rather than swallowed: this path shows the user nothing at all —
    // no toast, no OTP screen — so "I pressed send and nothing happened" is
    // exactly what it looks like from outside, and without a line here there is
    // no way to tell it apart from a send that was never made.
    if (!context.mounted) {
      debugPrint('AuthCubit: context gone before requestOtp answered.');
      return;
    }

    // Previously the send result was discarded, so a failed send still pushed
    // the OTP page and the user waited for a code that never arrived. The
    // server distinguishes a cooldown from a daily cap from a delivery
    // failure, and `OtpApiResult.message` carries the right Arabic for each.
    if (!result.success) {
      showAlertToast(result.message, context);
      return;
    }

    // The server decides the route, not the picker: a demo account asked for
    // SMS comes back [OtpMode.code], because no handset holds those numbers.
    //
    // Dropping any earlier Firebase send is part of taking the code route: a
    // verification left pending against a different number would otherwise
    // outlive it and mislabel this screen. See [isSmsPendingFor].
    if (result.mode != OtpMode.firebase) _sms.reset();
    if (result.mode == OtpMode.firebase) {
      final SmsSendResult sent = await _sms.send(phone);
      if (!context.mounted) {
        debugPrint('AuthCubit: context gone during the Firebase SMS send.');
        return;
      }
      final String? failure = _smsFailureMessage(sent);
      if (failure != null) {
        showAlertToast(failure, context);
        return;
      }
    }

    // Only once the server confirms the send: starting the cooldown on a code
    // that was never delivered leaves the user waiting on a message that is
    // not coming, with a live cooldown blocking the retry.
    _otp.noteSent(phone: phone);

    showDoneToast(
        channel == 'whatsapp'
            ? 'جاري إرسال كود التحقق عبر واتساب، برجاء إدخاله في الأسفل فور وصوله'
            : 'جاري إرسال كود التحقق برسالة نصية، برجاء إدخاله في الأسفل فور وصوله',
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
