import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/models/notification_model.dart';
import '../../data/web_services/users_firestore/push_tokens_firestore.dart';
import '../../ui/pages/chat_room_page.dart';
import '../../ui/widgets/notifications/notifications_bell.dart';
import '../chat_cubit/chat_cubit.dart';

/// Entry point for a message that arrives while the app is terminated or
/// backgrounded.
///
/// Must be a top-level function marked `vm:entry-point`: Flutter spins up a
/// *separate* isolate to run it, so it cannot see any state this app has set up
/// — no cubits, no navigator, no `Firebase.initializeApp` from `main`.
///
/// It deliberately does almost nothing. Every push this app sends carries a
/// `notification` block, which means Android and iOS draw the tray entry
/// themselves without waking Dart at all; this handler exists so a data-only
/// message (or a future silent push) has somewhere defined to land instead of
/// crashing the isolate.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  debugPrint('Push received in background: ${message.messageId}');
}

/// Owns FCM for the whole app: permission, the device token, and what a tap on
/// a notification opens.
///
/// Deliberately **not** a cubit and not in the widget tree. Two of the three
/// things it handles — a token refresh, and a tap that launched the app from a
/// terminated state — arrive outside any widget's lifetime, so anything scoped
/// to a screen would miss them.
///
/// This class never composes a notification and never talks to FCM's send API.
/// Sending is the `onNotificationCreated` Cloud Function's job, driven off the
/// inbox documents in `users/{phone}/notifications`; the client's only half of
/// the contract is keeping a valid token on file. See [NotificationModel].
class PushService {
  PushService._();

  static final PushService instance = PushService._();

  // Both resolved lazily, per use, rather than held as fields.
  //
  // `FirebaseMessaging.instance` and `FirebaseFirestore.instance` both throw
  // `[core/no-app]` until `Firebase.initializeApp` has run. As eagerly
  // initialised fields they made *constructing the singleton* depend on
  // Firebase — so `MaterialApp`, which only wants [navigatorKey], could not be
  // built without it. Reading the key is now free, and Firebase is touched
  // only where push actually does something.
  FirebaseMessaging get _messaging => FirebaseMessaging.instance;

  PushTokensFirestore get _tokens => PushTokensFirestore();

  /// Set by `main.dart` onto `MaterialApp.navigatorKey`.
  ///
  /// A tap can arrive when no screen is mounted, so routing cannot go through a
  /// `BuildContext` captured from a widget.
  final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

  /// Phone the current token is filed under, or `''` when signed out.
  String _phone = '';

  /// Last token handed out by FCM, kept so [unbind] can delete the right
  /// document and so [_syncToken] can skip a write that would change nothing.
  String? _token;

  /// A tap that *launched* the app, held until there is somewhere to route it.
  ///
  /// FCM hands this over exactly once, from [FirebaseMessaging.getInitialMessage],
  /// and only during [initialize] — which `main()` runs *before* `runApp`. So
  /// it arrives strictly earlier than the navigator it needs. Parked here and
  /// spent by [routeLaunchTap]; see both for the rest of the story.
  RemoteMessage? _launchMessage;

  bool _initialized = false;

  StreamSubscription<String>? _refreshSub;
  StreamSubscription<RemoteMessage>? _openedSub;
  StreamSubscription<RemoteMessage>? _foregroundSub;

  /// Called by a screen that wants to react to a foreground push itself — the
  /// inbox refreshing its list, for instance. Optional: the badge already
  /// updates on its own through the Firestore listener.
  void Function(RemoteMessage message)? onForegroundMessage;

  /// One-time setup. Safe to call more than once.
  ///
  /// Runs before sign-in, because a tap that *launched* the app has to be read
  /// out of [FirebaseMessaging.getInitialMessage] before that first frame is
  /// built, whether or not a user is signed in yet.
  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;

    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    // iOS would otherwise suppress the banner entirely while the app is open,
    // which is indistinguishable from push being broken.
    await _messaging.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );

    _foregroundSub = FirebaseMessaging.onMessage.listen(
      (RemoteMessage message) => onForegroundMessage?.call(message),
      onError: (Object e, StackTrace s) => _log('onMessage', e, s),
    );

    _openedSub = FirebaseMessaging.onMessageOpenedApp.listen(
      _handleTap,
      onError: (Object e, StackTrace s) => _log('onMessageOpenedApp', e, s),
    );

    // A push that launched the app from terminated is delivered here exactly
    // once, and never on the stream above.
    //
    // Parked rather than handled. Routing it here silently did nothing: this
    // runs before `runApp`, so [navigatorKey] has no `currentContext` yet and
    // [_handleTap] took its `context == null` early return every time. Tapping
    // a notification for a cold-started app therefore opened the app and threw
    // the notification away. [routeLaunchTap] spends it once a screen exists.
    try {
      _launchMessage = await _messaging.getInitialMessage();
    } catch (e, s) {
      _log('getInitialMessage', e, s);
    }
  }

  /// Opens whatever a notification that *launched* the app pointed at, now
  /// that there is a navigator and a screen underneath to return to.
  ///
  /// Called by [SplashPage] once it has put the destination on screen, which
  /// is the earliest moment both of those are true. Pass the signed-in number,
  /// or `null` for a guest or signed-out launch — there is no inbox to open
  /// without an account, so the message is discarded rather than left to fire
  /// at some later, arbitrary point.
  ///
  /// Spends the message either way: a launch tap is a one-shot event, and a
  /// second call must not reopen the same screen.
  void routeLaunchTap({String? phone}) {
    final RemoteMessage? message = _launchMessage;
    _launchMessage = null;
    if (message == null || phone == null || phone.isEmpty) return;

    // [bind] is what normally fills this in, and it has not necessarily got
    // there yet — the home shell calls it from `initState` and it awaits a
    // permission prompt first. [_openChat] needs the number *now*, and falls
    // back to the inbox without it.
    if (_phone.isEmpty) _phone = phone;

    _handleTap(message);
  }

  /// Asks for notification permission.
  ///
  /// Returns whether push may be shown. Android below 13 and a user who has
  /// already decided both answer without a prompt, so this is cheap to call on
  /// every sign-in rather than tracking "have we asked yet" ourselves.
  Future<bool> requestPermission() async {
    try {
      final NotificationSettings settings = await _messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      return settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional;
    } catch (e, s) {
      _log('requestPermission', e, s);
      return false;
    }
  }

  /// Binds push to a signed-in user: asks permission, files the token, and
  /// keeps it fresh.
  ///
  /// Idempotent — calling it again for the same phone (every `initState` of the
  /// home shell) re-checks the token but does not write unless it changed.
  /// Guests are ignored: there is no inbox to deliver to without a phone.
  ///
  /// Never throws. Push failing must not stop a user reaching the app.
  Future<void> bind(String phone) async {
    if (phone.isEmpty) return;
    await initialize();

    // Switching accounts on one device: retire the old user's token first, or
    // they keep receiving notifications on a phone somebody else now holds.
    if (_phone.isNotEmpty && _phone != phone) {
      await unbind();
    }

    _phone = phone;

    final bool granted = await requestPermission();
    if (!granted) {
      debugPrint('Push: permission not granted; no token will be filed.');
      return;
    }

    await _syncToken();

    _refreshSub?.cancel();
    _refreshSub = _messaging.onTokenRefresh.listen(
      (String token) => _syncToken(refreshed: token),
      onError: (Object e, StackTrace s) => _log('onTokenRefresh', e, s),
    );
  }

  /// Reads the current token and files it, skipping the write when unchanged.
  Future<void> _syncToken({String? refreshed}) async {
    if (_phone.isEmpty) return;

    try {
      // On iOS `getToken` returns null until APNs has handed Firebase its own
      // token, which is normal on a cold first launch rather than an error.
      final String? token = refreshed ?? await _messaging.getToken();
      if (token == null || token.isEmpty) return;
      if (token == _token) return;

      await _tokens.register(
        phone: _phone,
        token: token,
        platform: _platformName(),
      );
      _token = token;
    } catch (e, s) {
      _log('_syncToken', e, s);
    }
  }

  /// Sign-out. Deletes this device's token so the next person to use the phone
  /// does not receive the previous user's notifications.
  Future<void> unbind() async {
    _refreshSub?.cancel();
    _refreshSub = null;

    final String phone = _phone;
    final String? token = _token;
    _phone = '';
    _token = null;

    if (phone.isEmpty || token == null) return;
    try {
      await _tokens.unregister(phone: phone, token: token);
    } catch (e, s) {
      // Best effort: a user signing out must never be blocked by this, and the
      // server prunes tokens FCM rejects anyway.
      _log('unbind', e, s);
    }
  }

  /// Opens whatever the tapped notification points at.
  ///
  /// The payload carries the same `targetType`/`targetId` pair an inbox
  /// document does, so there is one deep-link encoding across both channels
  /// rather than two that can disagree.
  void _handleTap(RemoteMessage message) {
    final Map<String, dynamic> data = message.data;
    final String targetType = (data['targetType'] ?? '').toString();
    final String targetId = (data['targetId'] ?? '').toString();

    // `currentContext` sits *inside* `MaterialApp`, which `main.dart` builds
    // below the `MultiBlocProvider` — so the app-wide cubits are reachable from
    // here even though no screen of ours is involved in the tap.
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;

    // A chat push opens the conversation itself; anything else opens the inbox,
    // which already knows how to resolve every target type for exactly one
    // document read (see `NotificationsPage.resolveTarget`). Routing everything
    // else through the inbox rather than re-implementing that resolution here
    // keeps one deep-link path instead of two that can disagree.
    if (targetType == NotificationTarget.chat && targetId.isNotEmpty) {
      _openChat(context, chatId: targetId, data: data);
      return;
    }

    if (targetType.isEmpty) {
      debugPrint('Push tap without a target: ${message.messageId}');
    }
    unawaited(openNotificationsPage(context));
  }

  void _openChat(
    BuildContext context, {
    required String chatId,
    required Map<String, dynamic> data,
  }) {
    final String myPhone = _phone;
    final String otherPhone = (data['senderPhone'] ?? '').toString();
    if (myPhone.isEmpty || otherPhone.isEmpty) {
      unawaited(openNotificationsPage(context));
      return;
    }

    final String otherName = (data['senderName'] ?? '').toString();
    final ChatCubit chatCubit = context.read<ChatCubit>();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<ChatCubit>.value(
          value: chatCubit,
          child: ChatRoomPage(
            chatId: chatId,
            myPhone: myPhone,
            otherPhone: otherPhone,
            otherName: otherName.isEmpty ? otherPhone : otherName,
          ),
        ),
      ),
    );
  }

  static String _platformName() {
    if (kIsWeb) return 'web';
    if (Platform.isAndroid) return 'android';
    if (Platform.isIOS) return 'ios';
    return Platform.operatingSystem;
  }

  static void _log(String operation, Object error, StackTrace stackTrace) {
    debugPrint('PushService.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  /// Test/teardown hook. The app itself never disposes this singleton.
  @visibleForTesting
  Future<void> dispose() async {
    await _refreshSub?.cancel();
    await _openedSub?.cancel();
    await _foregroundSub?.cancel();
    _refreshSub = null;
    _openedSub = null;
    _foregroundSub = null;
    _launchMessage = null;
    _initialized = false;
  }
}
