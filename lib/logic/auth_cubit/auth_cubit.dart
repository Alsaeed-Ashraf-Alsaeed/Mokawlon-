import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/otp_api.dart';
import 'package:real_state/data/web_services/users_firestore/session.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/logic/auth_cubit/otp_challenge.dart';
import 'package:real_state/shared.dart';

import '../../data/web_services/users_firestore/users_firestore.dart';

import '../../ui/pages/otp_page.dart';

// Re-exported so screens that import this file for `OtpResult` keep
// compiling now that the state machine lives in its own file.
export 'package:real_state/logic/auth_cubit/otp_challenge.dart'
    show OtpChallenge, OtpResult;

/// The single store-review test number.
///
/// One constant, referenced by the login screen, this cubit and the OTP screen.
/// It used to be written out separately in each of them, and they drifted: the
/// login screen built `+39`/`+966` numbers while the OTP bypass looked for
/// `+20`, so the bypass was unreachable and the reviewer would have been locked
/// out. Delete this constant to remove the bypass everywhere at once.
const String reviewerTestPhone = '+201555767011';

class AuthCubit extends Cubit<AuthStates> {
  AuthCubit({
    NotificationsFirestore? notificationsFirestore,
    OtpChallenge? otpChallenge,
  })  : _notifications = notificationsFirestore ?? NotificationsFirestore(),
        _otp = otpChallenge ?? OtpChallenge(),
        super(AuthInitialStates());

  UsersFirestore usersFirestore = UsersFirestore();

  /// Used for exactly one thing: the welcome entry written when an account is
  /// created. See [storeUserDataFromCubit].
  final NotificationsFirestore _notifications;

  String phone = '';
  /// Expiry, single use, the attempt cap and the resend cooldown, all in one
  /// testable place. See [OtpChallenge].
  final OtpChallenge _otp;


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
    // The store-review account never has a code sent to it and never expects
    // one, so a resend is a no-op rather than a failure.
    if (phone == reviewerTestPhone) return null;

    final int wait = secondsUntilResend();
    if (wait > 0) return 'برجاء الانتظار $wait ثانية قبل طلب كود جديد';

    final OtpApiResult result = await OtpApi.requestOtp(phone);
    if (!result.success) return result.message;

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

    final OtpApiResult result = await OtpApi.requestOtp(phone);

    // The call takes seconds and every caller can be popped while it is in
    // flight — constructor_login_page even races it against a 7s timeout.
    // Touching a dead context here throws instead of showing the toast.
    if (!context.mounted) return;

    // Previously the send result was discarded, so a failed send still pushed
    // the OTP page and the user waited for a code that never arrived. The
    // server distinguishes a cooldown from a daily cap from a delivery
    // failure, and `OtpApiResult.message` carries the right Arabic for each.
    if (!result.success) {
      showAlertToast(result.message, context);
      return;
    }

    // Only once the server confirms the send: starting the cooldown on a code
    // that was never delivered leaves the user waiting on a message that is
    // not coming, with a live cooldown blocking the retry.
    _otp.noteSent(phone: phone);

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
