// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/push_tokens_api.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/chat_thread_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/notification_model.dart';
import '../../data/web_services/users_firestore/app_version_gate.dart';
import '../../data/web_services/users_firestore/push_tokens_firestore.dart';
import '../../ui/pages/chat_room_page.dart';
import '../../ui/pages/each_worker_page.dart';
import '../../ui/widgets/notifications/notifications_bell.dart';
import '../../ui/widgets/notifications/push_banner.dart';
import '../chat_cubit/chat_cubit.dart';
import '../notifications_cubit/notifications_cubit.dart';
import '../notifications_prefs/notification_prefs.dart';
import 'token_kill.dart';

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

  /// Where the token is filed: the API when the build names one (V1/V2 under
  /// the bearer), else Firestore under the phone. A test sets [tokenSink]
  /// before the first bind; the choice is made once, on first use.
  PushTokenSink? tokenSink;
  PushTokenSink? _sinkChosen;
  PushTokenSink get _tokens => _sinkChosen ??=
      tokenSink ?? (ApiConfig.enabled ? PushTokensApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())) : PushTokensFirestore());

  /// The store above, chosen, by the field a test hands one in through — for the
  /// tests that pin each choice in each build (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'tokenSink': _tokens};

  /// The token this device last filed, for a sign-out that forgets it in the
  /// same transaction as the session (A5). Null before the first file.
  String? get filedToken => _token;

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
  /// inbox refreshing its list, for instance. Optional and additive: the banner
  /// below is drawn either way, and the badge updates on its own — through the
  /// Firestore listener, or, on an API build, because the inbox is told here
  /// ([_tellTheInbox]).
  void Function(RemoteMessage message)? onForegroundMessage;

  /// Whether this platform draws its own banner over a running app.
  ///
  /// iOS does, once [initialize] has asked it to. Android deliberately does
  /// not: while the app is foregrounded the FCM SDK hands the message to
  /// `onMessage` and posts nothing to the tray, so without [PushBanner] an
  /// Android user with the app open sees no evidence a push arrived at all.
  static bool get _systemDrawsForegroundBanner => !kIsWeb && Platform.isIOS;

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
      _handleForeground,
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

    // A kill an offline sign-out owed goes first: the token about to be read
    // must not be the one the previous account's copies still point at. The
    // API build's alone — only its sign-out ever owes one.
    if (ApiConfig.enabled) await finishOwedKill();

    // Switching accounts on one device: retire the old user's token first, or
    // they keep receiving notifications on a phone somebody else now holds.
    if (_phone.isNotEmpty && _phone != phone) {
      await unbind();
    }

    _phone = phone;

    // Asked for, but deliberately not required below.
    //
    // This used to `return` when permission was refused, and that turned one
    // refusal into permanent silence. On Android 13+ the system prompt is shown
    // once; a user who dismisses it is never asked again, and because this
    // returned before filing a token *and* before subscribing to
    // `onTokenRefresh`, nothing would ever file one — not on the next launch,
    // not when they switched notifications back on in system settings. The
    // account simply stopped being reachable, with nothing in the app to say
    // so.
    //
    // Filing regardless is strictly better on both platforms. On Android
    // `getToken` succeeds whether or not POST_NOTIFICATIONS was granted — the
    // permission governs whether the OS *displays* a notification, not whether
    // the device can receive one — so the token is on file the moment the user
    // relents, with no relaunch. On iOS no permission means no APNs
    // registration, so `getToken` returns null and [_syncToken] returns
    // quietly; if the user grants it later, APNs registers and
    // `onTokenRefresh` below delivers the token then.
    final bool granted = await requestPermission();
    if (!granted) {
      debugPrint('Push: permission refused; filing a token anyway so a later '
          'grant does not need a reinstall.');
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

      // Compared against the token this install last filed, persisted —
      // `_token` alone is null on every cold start, so the document was
      // rewritten once per launch whether or not anything had changed.
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String filedKey = _filedTokenKey(_phone);
      if (prefs.getString(filedKey) == token) {
        _token = token;
        return;
      }

      await _tokens.register(
        phone: _phone,
        token: token,
        platform: _platformName(),
      );
      _token = token;
      await prefs.setString(filedKey, token);
    } catch (e, s) {
      _log('_syncToken', e, s);
    }
  }

  /// Sign-out. Deletes this device's token so the next person to use the phone
  /// does not receive the previous user's notifications — unless
  /// [forgetRemotely] is false, when the caller retires the token itself: the
  /// API build's sign-out hands it to A5, which forgets the Postgres copy in
  /// the same transaction as the session, and then to [killDeviceToken], which
  /// ends every copy at FCM (`apiSignOut`). The local half — the refresh
  /// subscription, the filed-token memory — is dropped either way.
  Future<void> unbind({bool forgetRemotely = true}) async {
    _refreshSub?.cancel();
    _refreshSub = null;

    final String phone = _phone;
    final String? token = _token;
    _phone = '';
    _token = null;

    if (phone.isEmpty) return;
    try {
      // Forgotten before the delete, so a failed delete is retried by the next
      // sign-in's register rather than skipped as "already filed".
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove(_filedTokenKey(phone));
      if (token == null || !forgetRemotely) return;
      await _tokens.unregister(phone: phone, token: token);
    } catch (e, s) {
      // Best effort: a user signing out must never be blocked by this. A failed
      // delete leaves a VALID token filed, and FCM delivers to it — pruning
      // only removes tokens FCM refuses — which is why the API build's
      // sign-out also kills the token at FCM ([killDeviceToken]).
      _log('unbind', e, s);
    }
  }

  /// Where the last token filed for [phone] from this install is remembered.
  static String _filedTokenKey(String phone) => 'pushToken|$phone';

  /// This install's token, deleted at FCM itself — see `killPushToken` for why
  /// a server-side forget is not enough on an upgraded install. Throws when FCM
  /// could not be reached, after marking the kill owed: the next launch and the
  /// next [bind] finish it ([finishOwedKill]).
  Future<void> killDeviceToken() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await killPushToken(
      deleteAtFcm: () => _messaging.deleteToken(),
      markOwed: (bool owed) => _markKillOwed(prefs, owed),
    );
  }

  /// Finishes a kill an offline sign-out owed — as a guest if need be, since
  /// deleting a token at FCM needs no account. Never throws. One at a time:
  /// the launch and [bind] can both ask within the same second.
  Future<void> finishOwedKill() => _finishingKill.run(_finishOwedKill);

  final SingleFlight _finishingKill = SingleFlight();

  Future<void> _finishOwedKill() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await finishOwedPushTokenKill(
      isOwed: () async => prefs.getBool(_killOwedKey) ?? false,
      deleteAtFcm: () => _messaging.deleteToken(),
      markOwed: (bool owed) => _markKillOwed(prefs, owed),
      onFailure: (Object e) => debugPrint('PushService.finishOwedKill failed (${e.runtimeType})'),
    );
  }

  static Future<void> _markKillOwed(SharedPreferences prefs, bool owed) async {
    if (owed) {
      await prefs.setBool(_killOwedKey, true);
    } else {
      await prefs.remove(_killOwedKey);
    }
  }

  /// Set while a token kill is owed to FCM ([killDeviceToken]).
  static const String _killOwedKey = 'pushTokenKillOwed';

  /// A push that arrived while the app was open and on screen.
  ///
  /// Hands the message to [onForegroundMessage] for any screen that asked, then
  /// draws the in-app banner on the platform whose OS will not — see
  /// [_systemDrawsForegroundBanner]. Showing our own on iOS as well would
  /// double every notification.
  void _handleForeground(RemoteMessage message) {
    onForegroundMessage?.call(message);
    _tellTheInbox(message);
    if (_systemDrawsForegroundBanner) return;

    final Map<String, dynamic> data = message.data;
    final NotificationType type = notificationTypeFromWire(data['type']);

    // The same mute the inbox honours. A channel the user switched off must not
    // come back as a banner just because the app happened to be open — the push
    // itself cannot be suppressed (see [NotificationPrefs]), but this can, and
    // this is the half that is actually on screen.
    if (!NotificationPrefs.instance.allows(type)) return;

    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;

    // An unsupported build goes nowhere, notification or not.
    //
    // `UpdateRequiredPage` replaces the root route, so there is no back button
    // and nothing to pop to — but a tap arriving here pushes a route *on top*
    // of it, which walks the user straight past the wall into an app whose
    // every write the security rules will refuse. The push is discarded rather
    // than parked: by the time they have updated, the app relaunches and the
    // inbox shows it anyway.
    if (AppVersionGate.current.mustUpdate) {
      debugPrint('PushService: tap ignored, build is below the served minimum.');
      return;
    }

    final RemoteNotification? alert = message.notification;
    PushBanner.show(
      context,
      title: (alert?.title ?? '').trim().isEmpty ? 'مقاولون' : alert!.title!,
      body: alert?.body ?? '',
      type: type,
      onTap: () => _handleTap(message),
    );
  }

  /// Opens whatever the tapped notification points at.
  ///
  /// The payload carries the same `targetType`/`targetId` pair an inbox
  /// document does, so there is one deep-link encoding across both channels
  /// rather than two that can disagree.
  void _handleTap(RemoteMessage message) {
    // An unsupported build goes nowhere, notification or not. Checked HERE,
    // not only in [_handleForeground]: this is what the background and launch
    // taps reach directly (`onMessageOpenedApp`, [routeLaunchTap]) — the two
    // cases the wall exists for — and it used to push a live screen straight
    // over `UpdateRequiredPage`. See [AppVersionGate.current].
    if (AppVersionGate.current.mustUpdate) {
      debugPrint('PushService: tap ignored, build is below the served minimum.');
      return;
    }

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

    // A moderator's report doorbell. It is the one push in the app with no
    // inbox document behind it (`onContentReportCreated` pushes and stops, so
    // that reports do not bury a moderator's own personal notifications), which
    // meant the default below opened an inbox containing nothing about the
    // report — a notification that led nowhere.
    //
    // The reported account is what a moderator acts on: they can delete a good
    // or a request from that profile. Resolved through the same one-document
    // read the inbox uses, and falling back to the inbox if the account is gone.
    if (targetType == _reportTarget) {
      final String reported = (data['reportedPhone'] ?? '').toString();
      if (reported.isNotEmpty) {
        unawaited(_openWorker(context, reported));
        return;
      }
    }

    if (targetType.isEmpty) {
      debugPrint('Push tap without a target: ${message.messageId}');
    }
    _tellTheInbox(message);
    unawaited(openNotificationsPage(context));
  }

  /// Tells the inbox a notice landed, so an API build's bell and list show it
  /// without waiting for the next ask (NotificationsCubit.heardOfArrival; P-32).
  /// A chat message and a moderator's report doorbell write no inbox row, so
  /// they ask nothing. A tree without the cubit — the version wall — hears
  /// nothing.
  void _tellTheInbox(RemoteMessage message) {
    final String targetType = (message.data['targetType'] ?? '').toString();
    if (targetType == NotificationTarget.chat || targetType == _reportTarget) return;
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;
    try {
      context.read<NotificationsCubit>().heardOfArrival();
    } on ProviderNotFoundException {
      debugPrint('PushService: no inbox to tell.');
    }
  }

  /// [_handleForeground] and [_handleTap], for the tests that send a push.
  @visibleForTesting
  void foregroundForTesting(RemoteMessage message) => _handleForeground(message);
  @visibleForTesting
  void tapForTesting(RemoteMessage message) => _handleTap(message);

  /// `targetType` used by `onContentReportCreated`. Push-only, so it has no
  /// entry in [NotificationTarget] — nothing ever stores it in a document.
  static const String _reportTarget = 'report';

  /// Opens a profile by phone, falling back to the inbox when it cannot be
  /// loaded.
  ///
  /// Split across two methods on purpose. The navigator has to be re-read
  /// *after* the document read, because the screen underneath may have changed
  /// while it was in flight — and reading it inside the same `async` body would
  /// be a `BuildContext` used across an await, which is the bug this shape
  /// avoids rather than suppresses.
  Future<void> _openWorker(BuildContext context, String phone) {
    final NotificationsCubit cubit = context.read<NotificationsCubit>();
    return cubit.loadTargetWorker(phone).then(_routeToWorker);
  }

  void _routeToWorker(UserModel? worker) {
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;
    if (worker == null) {
      unawaited(openNotificationsPage(context));
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => EachWorkerPage(worker: worker),
      ),
    );
  }

  /// Opens the conversation a chat push names. A Firebase build's push carries
  /// the sender's phone and name, and the room opens on them. The new
  /// backend's carries neither — what crosses its push seam is a title, a body
  /// and the conversation's id (push-sender.ts) — so the conversation is read
  /// first, through the chat's store (J3), for the other party's account and
  /// name. One it will not open (closed by a block, not the caller's), or a
  /// read that fails, opens the inbox, as a push with no sender always did.
  void _openChat(
    BuildContext context, {
    required String chatId,
    required Map<String, dynamic> data,
  }) {
    final String myPhone = _phone;
    final String otherPhone = (data['senderPhone'] ?? '').toString();
    if (myPhone.isEmpty) {
      unawaited(openNotificationsPage(context));
      return;
    }
    final ChatCubit chatCubit = context.read<ChatCubit>();
    if (otherPhone.isEmpty) {
      unawaited(chatCubit
          .thread(chatId, myPhone: myPhone)
          .then((ChatThreadModel? thread) => _routeToChat(chatCubit, myPhone, thread),
              onError: (Object error, StackTrace stack) {
        _log('openChat', error, stack);
        _routeToChat(chatCubit, myPhone, null);
      }));
      return;
    }

    final String otherName = (data['senderName'] ?? '').toString();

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

  /// [_openChat]'s second half, after the read: the navigator re-read, as in
  /// [_routeToWorker], and the inbox where there is no conversation to open.
  void _routeToChat(ChatCubit chatCubit, String myPhone, ChatThreadModel? thread) {
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;
    if (thread == null) {
      unawaited(openNotificationsPage(context));
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<ChatCubit>.value(
          value: chatCubit,
          child: ChatRoomPage(
            chatId: thread.id,
            myPhone: myPhone,
            otherPhone: thread.otherParticipant(myPhone),
            otherName: thread.otherName(myPhone),
          ),
        ),
      ),
    );
  }

  /// The signed-in number a tap opens a conversation as — what [bind] sets —
  /// for the tests that tap a push without Firebase Messaging.
  @visibleForTesting
  set phoneForTesting(String phone) => _phone = phone;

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
