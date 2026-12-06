// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/push_tokens_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/chat_thread_model.dart';
import '../../data/models/notification_model.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/shared.dart' show showAlertToast;
import '../../ui/pages/chat_room_page.dart';
import '../../ui/pages/notifications_page.dart' show notificationGoneMessage, resolveNotificationTarget;
import '../../ui/widgets/notifications/notifications_bell.dart';
import '../../ui/widgets/notifications/push_banner.dart';
import '../../ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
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

/// Whether a push is a chat MESSAGE — the one push with no inbox row, which opens its conversation by itself and nudges it
/// while the app is open — rather than a notice.
///
/// Told by the type as sent, never by the target alone: since the owner's 14 Nov 2026 answer the notices about a
/// conversation (a deal's, a chat closed with its advert, a reply to a rating) name it too, as targetType `chat`, and each has
/// a row. A message's type is `newMessage` (push-sender.ts; the Firebase backend's the same); a push with no type is a
/// server's from before 0416, when only a message named a conversation. Any other word — a notice's, `chat`, a near miss, one
/// this build does not know — is a notice: the raw word is matched, because the parser folds every stranger into `system`.
bool isChatMessagePush(Map<String, dynamic> data) {
  if ((data['targetType'] ?? '').toString() != NotificationTarget.chat) return false;
  final String type = (data['type'] ?? '').toString();
  return type.isEmpty || type == NotificationType.newMessage.wire;
}

/// Whether a push is a milestone's notice naming its project's chat: a notice, with its inbox row, whose step is also a card
/// in that chat (0481) — so the conversation is nudged as a message's would be. The raw word is matched, as above.
bool isMilestonePushInChat(Map<String, dynamic> data) =>
    (data['targetType'] ?? '').toString() == NotificationTarget.chat &&
    (data['type'] ?? '').toString() == NotificationType.projectMilestone.wire;

/// Owns FCM for the whole app: permission, the device token, and what a tap on
/// a notification opens.
///
/// Deliberately **not** a cubit and not in the widget tree. Two of the three
/// things it handles — a token refresh, and a tap that launched the app from a
/// terminated state — arrive outside any widget's lifetime, so anything scoped
/// to a screen would miss them.
///
/// This class never composes a notification and never talks to FCM's send API.
/// Sending is the API's job — its worker pushes each notice over FCM v1
/// (backend/api's push-sender.ts); the client's only half of the contract is
/// keeping a valid token on file. See [NotificationModel].
class PushService {
  PushService._();

  static final PushService instance = PushService._();

  // Resolved lazily, per use, rather than held as a field.
  //
  // `FirebaseMessaging.instance` throws `[core/no-app]` until
  // `Firebase.initializeApp` has run. As an eagerly initialised field it made
  // *constructing the singleton* depend on Firebase — so `MaterialApp`, which only wants [navigatorKey], could not be
  // built without it. Reading the key is now free, and Firebase is touched
  // only where push actually does something.
  FirebaseMessaging get _messaging => FirebaseMessaging.instance;

  /// Where the token is filed: V1/V2 under the bearer. A test sets [tokenSink]
  /// before the first bind; it is built once, on first use.
  PushTokenSink? tokenSink;
  PushTokenSink? _sinkChosen;
  PushTokenSink get _tokens => _sinkChosen ??=
      tokenSink ?? PushTokensApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// The store above, chosen, by the field a test hands one in through — for the
  /// tests that pin each choice (as `UsersCubit.chosenStores`).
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

  /// False from [initialize] until the launch has put its first real screen up ([routeLaunchTap], which [SplashPage]
  /// calls once it has). A tap before that — the Android card drawn over the splash, a second tray or banner tap — is
  /// parked as the launch tap (the newest wins) and opened then: routed at once, it opened over the splash, which then
  /// never left, and Back led to a splash that never moved (e2e D2, 16 Nov 2026). True where [initialize] never ran.
  bool _shellUp = true;

  bool _initialized = false;

  StreamSubscription<String>? _refreshSub;
  StreamSubscription<RemoteMessage>? _openedSub;
  StreamSubscription<RemoteMessage>? _foregroundSub;

  /// Called by a screen that wants to react to a foreground push itself — the
  /// inbox refreshing its list, for instance. Optional and additive: the banner
  /// below is drawn either way, and the badge updates on its own, because the
  /// inbox is told here ([_tellTheInbox]).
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
    _shellUp = false;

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
    _shellUp = true;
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
    // must not be the one the previous account's copies still point at.
    await finishOwedKill();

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
  /// sign-out hands it to A5, which forgets the Postgres copy in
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
      // only removes tokens FCM refuses — which is why the sign-out also
      // kills the token at FCM ([killDeviceToken]).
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
    // A chat MESSAGE while the app is open: the tab's red count moves by one read, whatever the banner does. A notice about a
    // conversation is not one ([isChatMessagePush]): it reads the page on screen again, as it did when it named its advert.
    if (isChatMessagePush(message.data)) {
      ChatUnread.refreshShared();
      // ...and whatever draws that conversation reads it again: the open room and the list (owner, 12 Nov 2026: «use FCM
      // to update everything»; ChatNudge).
      ChatNudge.conversation((message.data['targetId'] ?? '').toString());
    } else {
      // Any other push: the page on screen reads again, quietly (owner, 12 Nov 2026: «every push FCM notification should
      // refresh its relevant page»; ShownPageNudge). A page covered reads when it is shown again.
      ShownPageNudge.pushHeard();
      // A milestone's notice is ALSO a message: each step of a request is a card in the project's chat (0481), and the card
      // has no push of its own. So the conversation it names is told as a message's is — the open room asks for what came
      // after its last message, the list reads its rows, the tab's count moves — or a room whose stream went quiet would
      // show «طلب بانتظارك» on its top card and never the card to answer. The other notices about a conversation stay
      // notices: theirs is not a card in it.
      if (isMilestonePushInChat(message.data)) {
        ChatUnread.refreshShared();
        ChatNudge.conversation((message.data['targetId'] ?? '').toString());
      } else if ((message.data['targetType'] ?? '').toString() == NotificationTarget.chat) {
        // Any other notice that names a conversation (a deal's, a chat closed or opened with its advert, a reply to a rating): the
        // room it names, if open, reads its strip and its card again at once, by its id, and not only when it happens to be the page on
        // screen with no read out (owner, 25 Nov 2026, F45). The server tells the same room on its stream as well (0520); either is enough.
        ChatNudge.moved((message.data['targetId'] ?? '').toString());
      }
    }
    // A deal push while the app is open (a proposal made to this account, the answer to theirs, a rating of theirs): what waits on
    // the caller moved, so the banner at the top of the shell reads it again, whatever the banner of the push itself does.
    if (pushChangesDealTasks(message.data['type'])) DealTasks.refreshShared();
    _tellTheInbox(message);
    if (_systemDrawsForegroundBanner) return;

    final Map<String, dynamic> data = message.data;
    final NotificationType type = notificationTypeFromWire(data['type']);

    // NOTHING IS MUTED NOW (the owner, 30 Nov 2026): [NotificationPrefs.allows] is true for every push, whatever an older build stored on
    // this device, so this never returns; it stays as the one place a rule would be put back. Before then a channel the user had
    // switched off did not come back as a banner just because the app happened to be open (the push itself could not be suppressed,
    // but this half could, and it is the half on screen), and the place the push opens went with the type so that a moderators'
    // doorbell was never muted.
    if (!NotificationPrefs.instance.allows(type, opens: (data['targetType'] ?? '').toString())) return;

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
      // The navigator's OWN overlay: [context] is the navigator's, and its overlay is below it, where no lookup from it reaches.
      overlay: navigatorKey.currentState?.overlay,
      // A notice of one rating: «رد», which the tap answers too — the rating, with the box to answer it (0458).
      reply: NotificationTarget.namesARating((data['targetType'] ?? '').toString(), (data['targetId'] ?? '').toString()),
    );
  }

  /// Opens whatever the tapped notification points at, and marks the notice it
  /// names read ([_markTheNoticeRead]).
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

    // Still on the splash: parked, and opened with the launch ([_shellUp]).
    if (!_shellUp) {
      _launchMessage = message;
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

    // The newest tap is the one the person wants: a read an older one still has out opens nothing ([_openOverTheInbox]).
    final int tap = ++_taps;

    // A chat MESSAGE opens the conversation itself: it writes no inbox row (see [_tellTheInbox]), so the list would have
    // nothing to tap to reach it. Told apart by its type, not by the target: a notice about a conversation names it too
    // ([isChatMessagePush]), and takes the path below.
    if (isChatMessagePush(data) && targetId.isNotEmpty) {
      _openChat(context, chatId: targetId, data: data);
      return;
    }

    _tellTheInbox(message);
    // ...and the notice the push names is read, as a tap on its row reads it: in the background, never in the way of the
    // place below ([_markTheNoticeRead]).
    _markTheNoticeRead(data);

    // EVERY OTHER PUSH OPENS ITS EXACT PLACE, OVER THE NOTIFICATIONS PAGE (the owner, 14 Nov 2026, first-hand: «pressing on
    // any notifcation should redirect the uset to the place of the notfcation , fo example a user declined a confimation the
    // user gets a notifcation if they pressed it you should opne the chat and so on», then «every notifcation should
    // redirect to the exact location»; asked about the push in the phone's top bar, they chose «Exact place: a push tap opens
    // the chat, project or property straight away; the notifications page sits behind it, so Back goes there»). This
    // replaces the 10 Nov answer, «Notifications page only». The list opens first, at once, and is never stacked twice
    // ([openNotificationsPage]); the place is read through the list's own resolver ([resolveNotificationTarget]: one
    // resolver for a row and a push) and opened on top of it. A push with no target stays on the list; one whose target is
    // gone, reads as nothing or fails stays on it and says so, in the row's words. A report doorbell names no row and no
    // place: the list only.
    unawaited(openNotificationsPage(context));
    if (targetType == _reportTarget) return;
    // The list is the page on top now: just opened, or found there.
    final Route<dynamic>? inbox = _topRoute(Navigator.of(context));
    if (inbox != null) {
      // The offer a notice about an offer is about (0537), so the customer's tap lands on the offers list at that offer, as a tap
      // on the inbox row does. Kept only if it is an id the API issued, as the notice's own id is ([_markTheNoticeRead]): a
      // value that is not one (a server before 0537 sends none) opens the list as it always did.
      final String applicationId = (data['applicationId'] ?? '').toString();
      unawaited(_openOverTheInbox(tap, inbox, targetType, targetId, notificationTypeFromWire(data['type']),
          applicationId: isApiId(applicationId) ? applicationId : null));
    }
  }

  /// Taps counted, so a read that lands after a newer tap opens nothing ([_handleTap]).
  int _taps = 0;

  /// The account's cubit, when this tree holds one (a test's may not).
  static UsersCubit? _usersIn(BuildContext context) {
    try {
      return context.read<UsersCubit>();
    } catch (_) {
      return null;
    }
  }

  /// [_handleTap]'s second half: [targetType]/[targetId] read as a row of the list reads them, and opened over [inbox], the
  /// list it just opened. Only while that list is still the page on top and no newer tap came: a list closed meanwhile
  /// (Back), or covered by a page the person opened from it, keeps what they did. A target that names nothing opens and
  /// says nothing, as a row with none; one that is gone, reads as nothing or whose read fails is said on the list, in the
  /// row's own words ([notificationGoneMessage]). [applicationId], the offer the push names (0537), goes to the resolver as the
  /// row's does: the offers list opens at it; null opens the list at its top.
  Future<void> _openOverTheInbox(
      int tap, Route<dynamic> inbox, String targetType, String targetId, NotificationType type, {String? applicationId}) async {
    final bool gone = NotificationTarget.gone(targetType, targetId);
    if (!gone && !NotificationTarget.opens(targetType, targetId)) return;
    Widget? place;
    if (!gone) {
      // The place may read through the account's profile, and this tap may have come before the launch's profile read
      // answered (a launch tap is routed 340 ms after the home shell starts it): that read is waited for first, or a
      // project, an own list, ratings or a queue said «لم يعد هذا العنصر متاحًا» when it was there (e2e D1, 16 Nov 2026).
      final BuildContext? before = navigatorKey.currentContext;
      if (before == null) return;
      final UsersCubit? users = _usersIn(before);
      if (users != null) await users.profileRead();
      if (tap != _taps) return;
      final BuildContext? context = navigatorKey.currentContext;
      if (context == null || !context.mounted) return;
      try {
        place = await resolveNotificationTarget(context, targetType, targetId, type: type, applicationId: applicationId);
      } catch (e, s) {
        // A cubit this tree does not hold, or a read the resolver lets through: nothing to open, and said so.
        _log('openTarget', e, s);
      }
    }
    if (tap != _taps || !inbox.isCurrent) return;
    final NavigatorState? navigator = navigatorKey.currentState;
    if (navigator == null) return;
    if (place != null) {
      final Widget page = place;
      unawaited(navigator.push(MaterialPageRoute<void>(builder: (BuildContext _) => page)));
      return;
    }
    // Said on the list once it is drawn: a tap that launched the app can be answered before the list's first frame.
    if (inbox is! ModalRoute<dynamic>) return;
    if (inbox.subtreeContext == null) await WidgetsBinding.instance.endOfFrame;
    if (tap != _taps || !inbox.isCurrent) return;
    final BuildContext? list = inbox.subtreeContext;
    if (list != null && list.mounted) showAlertToast(notificationGoneMessage, list);
  }

  /// The route on top of [navigator]: a `popUntil` whose test holds at once pops nothing ([openNotificationsPage] reads it
  /// the same way).
  static Route<dynamic>? _topRoute(NavigatorState navigator) {
    Route<dynamic>? top;
    navigator.popUntil((Route<dynamic> route) {
      top = route;
      return true;
    });
    return top;
  }

  /// Tells the inbox a notice landed, so the bell and the list show it
  /// without waiting for the next ask (NotificationsCubit.heardOfArrival; P-32).
  /// A chat message and a moderator's report doorbell write no inbox row, so
  /// they ask nothing — a message told by its type ([isChatMessagePush]): a
  /// notice about a conversation names it too, and has its row. A tree without
  /// the cubit — the version wall — hears nothing.
  void _tellTheInbox(RemoteMessage message) {
    final String targetType = (message.data['targetType'] ?? '').toString();
    if (isChatMessagePush(message.data) || targetType == _reportTarget) return;
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;
    try {
      context.read<NotificationsCubit>().heardOfArrival();
    } on ProviderNotFoundException {
      debugPrint('PushService: no inbox to tell.');
    }
  }

  /// A tapped notice is a notice read, as a tap on its row reads it (the owner, 14 Nov 2026: a pressed notification opens
  /// its exact place). The server sends the notice's own id with its push, `notificationId`, and the inbox marks that
  /// notice read by it ([NotificationsCubit.markReadById], K4): the row held and the bell with it. In the background: the
  /// place opens whether the mark lands or not, and a failure is logged, never thrown. A push with no id — a server from
  /// before the id; a chat message, which has no row and never reaches here — marks nothing, as before; nor does one whose id
  /// is not the API's, which K4 would refuse (the Firebase backend's pushes carried a document's id). Only a TAP marks: a
  /// push heard in the foreground tells the inbox and no more ([_tellTheInbox]).
  void _markTheNoticeRead(Map<String, dynamic> data) {
    final String id = (data['notificationId'] ?? '').toString();
    if (!isApiId(id)) return;
    final BuildContext? context = navigatorKey.currentContext;
    if (context == null) return;
    final NotificationsCubit inbox;
    try {
      inbox = context.read<NotificationsCubit>();
    } on ProviderNotFoundException {
      debugPrint('PushService: no inbox to mark the notice read in.');
      return;
    }
    unawaited(inbox.markReadById(id).catchError((Object e, StackTrace s) => _log('markRead', e, s)));
  }

  /// [_handleForeground] and [_handleTap], for the tests that send a push.
  @visibleForTesting
  void foregroundForTesting(RemoteMessage message) => _handleForeground(message);
  @visibleForTesting
  void tapForTesting(RemoteMessage message) => _handleTap(message);

  /// `targetType` used by `onContentReportCreated`. Push-only, so it has no
  /// entry in [NotificationTarget] — nothing ever stores it in a document.
  static const String _reportTarget = 'report';

  /// Opens the conversation a chat push names. A push from the Firebase
  /// backend carries the sender's phone and name, and the room opens on them.
  /// The new backend's carries neither — what crosses its push seam is a
  /// title, a body, the conversation's id and the type `newMessage`
  /// (push-sender.ts; the type since 0416) — so the
  /// conversation is read first, through the chat's store (J3), for the other
  /// party's account and name. One it will not open (closed by a block, not the
  /// caller's), or a read that fails, opens the inbox, as a push with no sender
  /// always did.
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

  /// Opens the conversation [chatId] from inside the app (the deal banner's question): as a chat push does when it carries no
  /// sender, so the conversation is read for the other party and the inbox opens where there is none to open.
  void openChatFor(BuildContext context, String chatId) {
    if (chatId.isEmpty) return;
    _openChat(context, chatId: chatId, data: const <String, dynamic>{});
  }

  /// [_openChat]'s second half, after the read: the navigator re-read (the
  /// screen underneath may have changed while the read was in flight), and the inbox where there is no conversation to open.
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

  /// The app still on its splash, as [initialize] leaves it until [routeLaunchTap], for the tests of a tap in that window.
  @visibleForTesting
  set shellUpForTesting(bool up) => _shellUp = up;

  /// A tap that launched the app, parked as [initialize] parks it, for the tests that route one ([routeLaunchTap]).
  @visibleForTesting
  set launchMessageForTesting(RemoteMessage? message) => _launchMessage = message;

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
