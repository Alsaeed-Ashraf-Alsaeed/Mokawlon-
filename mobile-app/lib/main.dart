// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/cupertino.dart'
    show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/session_bootstrap.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/ui/pages/update_required_page.dart';
import 'package:real_state/ui/widgets/sbc_seal_strip.dart';
import 'package:real_state/ui/widgets/quotes/quote_draft.dart' show QuoteDrafts;
import 'package:real_state/ui/portrait_only.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/favourites/bid_defaults.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/deep_link_service.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/splash_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// `show`, not a bare import: the package exports its own `Size`, which
// collides with dart:ui's. Only the token and the language setters are needed here.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    show MapboxMapsOptions, MapboxOptions;

import 'package:real_state/data/api/session_events.dart';
import 'package:real_state/logic/session/session_teardown.dart';
import 'package:real_state/logic/session/sign_out_device.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/ui/widgets/quotes/minute_clock.dart' show MinuteClockScope;
import 'firebase_options.dart';

bool isGuestUser = false;

void main() async {
  isGuestUser = false;
  WidgetsFlutterBinding.ensureInitialized();

  // Upright only: the app does not turn with the phone (owner, 15 Nov 2026, first-hand: «the app should not rotate at
  // all»). Not awaited: the platforms already start the app upright (AndroidManifest.xml, Info.plist), so the first frame
  // need not wait on this message.
  unawaited(holdAppUpright());

  // Firebase carries push alone: the API's sender is FCM v1, and the device
  // token comes from firebase_messaging. Nothing else here reaches Firebase —
  // every read and write is the API's (owner, 2 Nov: the app is API-only).
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  // The Maps SDK reads its token from a process-wide slot rather than from a
  // widget, so it has to be set before the first [MapWidget] is built — not
  // inside the map screens, which are reachable from a push tap on the very
  // first frame. Synchronous and cheap; skipped entirely when no token is
  // configured, which is the state that keeps the map features off.
  if (MapsConfig.configured) {
    MapboxOptions.setAccessToken(MapsConfig.token);
    // Place names in Arabic on every map, from the first frame (pathwalk F06). Experimental in the package, and it is
    // the switch the Standard style reads; each map also localizes its labels when its style loads.
    // ignore: experimental_member_use
    MapboxMapsOptions.setLanguage(MapsConfig.language);
    // Asks the platform whether its GPU can run the map renderer. Awaited
    // because `MapsConfig.canRenderMaps` must be truthful by the time the
    // first screen builds — a push tap can open the map on frame one.
    await MapsConfig.detectGraphics();
  }

  // Before anything else reads or writes: this build may be older than the API
  // still serves, and the API refuses a stale app's version (owner, 22 Oct) —
  // so it would open on screens whose every call is refused. The gate turns
  // that into a screen that says what is wrong.
  //
  // Fails open on every error path, including a timeout, so a hiccup cannot
  // lock anyone out of an app that is perfectly current.
  // The verdict lands in the gate's own static (`AppVersionGate.current`), the
  // one the route table reads and the one [PushService] — which routes
  // notification taps from outside the widget tree — consults instead of
  // pushing a screen over the update wall.
  //
  // NOT awaited. The check has a 5-second timeout, and awaiting it here held
  // the native launch image for the whole of it on a slow link — before the
  // splash, before anything. [SplashPage._leave] awaits the same future
  // before it routes anywhere, which is the first place the verdict is
  // actually needed; the route table's own check covers every rebirth after.
  //
  // A build with no API address gets its verdict here at once, and it is a
  // wall too (`AppVersionGate.startLaunchCheck`).
  AppVersionGate.startLaunchCheck();

  await setUserPhone();

  await loadDeviceStores(owner: userPhone ?? '');
  // Only read when the offer sheet opens, but loading it here keeps every
  // device-local store on one code path and costs one more preferences read.
  await BidDefaults.instance.load();
  if (userPhone != null) {
    // Not awaited: this only adds blocks made on the user's *other* devices,
    // and a slow network must not hold up the first frame.
    unawaited(syncDeviceStores(userPhone!));
  }

  // Before the first frame, and before sign-in: a push that *launched* the app
  // is readable exactly once, from `getInitialMessage`, and it is gone by the
  // time any screen could ask for it. Registering this user's device token is a
  // separate step and happens once the home shell knows who they are.
  //
  // Never allowed to block startup — push failing must not cost a launch.
  //
  // The try/catch alone did not achieve that, and on iOS it cost every launch:
  //
  // `getInitialMessage` does not complete until firebase_messaging's iOS plugin
  // sets `_initialNotificationGathered`, which it does only from its
  // `UIApplicationDidFinishLaunchingNotification` observer. Flutter's UIScene
  // migration registers plugins from `didInitializeImplicitFlutterEngine`,
  // which runs *after* that notification has already been posted — so with
  // firebase_messaging 14.7.10 the observer is installed too late, the flag is
  // never set, and the returned Future never completes. A hang is not an
  // exception, so nothing below ever ran and the app sat on the launch image
  // forever. Verified on the iOS 26 simulator.
  //
  // The timeout bounds it. Everything except the launch-tap lookup is already
  // wired by the time `initialize` reaches that call, so the only thing given
  // up in the timeout case is routing a notification that *launched* the app —
  // which is strictly better than not launching.
  //
  // Started here, so `getInitialMessage` is asked for before the first frame,
  // but NOT awaited: nothing before `runApp` needs its result. [SplashPage]
  // calls [PushService.routeLaunchTap] after its own dwell, by which time the
  // parked message — if there is one — has long been read; and in the timeout
  // case the launch tap is dropped exactly as it was before, minus the five
  // seconds of launch image.
  // Deep links, started beside push and for the same reason: a link that
  // LAUNCHED the app arrives once, at startup, and a listener attached later
  // never sees it. Not awaited — a link that cannot be read must not hold up
  // first paint, and `start()` swallows its own failures, so the worst case is
  // the app opening on the home feed exactly as it did before.
  unawaited(DeepLinkService.instance.start());

  unawaited(
    PushService.instance
        .initialize()
        .timeout(const Duration(seconds: 5))
        .catchError((Object e, StackTrace s) {
      if (e is TimeoutException) {
        debugPrint('Push initialisation timed out; running without it.');
      } else {
        debugPrint('Push initialisation failed: $e');
        debugPrintStack(stackTrace: s);
      }
    }),
  );

  // A sign-out that could not reach FCM left this install's push token alive
  // and marked the kill owed (`PushService.killDeviceToken`). Finished here, as
  // a guest if need be. Not awaited, and it never throws.
  unawaited(PushService.instance.finishOwedKill());
  // And a session the API ends from here on takes the device back to sign-in.
  listenForEndedSessions();

  // DevicePreview was wrapping the app with `enabled: false` — it did nothing
  // at runtime but shipped a debug tool inside every release build.
  runApp(Phoenix(child: const MyApp()));
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (context, widget) {
          return MultiBlocProvider(
            providers: [
              BlocProvider<AuthCubit>(create: (ctx) => AuthCubit()),
              BlocProvider<UsersCubit>(create: (ctx) => UsersCubit()),
              BlocProvider<ChatCubit>(create: (ctx) => ChatCubit()),
              BlocProvider<NotificationsCubit>(
                  create: (ctx) => NotificationsCubit()),
              // App-wide because three unrelated surfaces read it: the strip at
              // the top of the home feed, the publish sheet reachable from the
              // bottom bar of every tab, and the admin panel. Scoping it to any
              // one of them would mean an approval made in the panel could not
              // reach the strip behind it.
              BlocProvider<SponsoredCubit>(create: (ctx) => SponsoredCubit()),
              BlocProvider<PropertiesCubit>(
                  create: (ctx) => PropertiesCubit()),
              // App-wide for the same reason the two above are: the home
              // strip, the السوق tab, «عروضي» in the profile and the review
              // queue all read it, and a decision made in the queue has to
              // reach the board behind it.
              BlocProvider<ListingsCubit>(create: (ctx) => ListingsCubit()),
            ],
            child: MaterialApp(
              // Owned by PushService: a notification tap has to be able to
              // navigate when no screen of ours is mounted. It sits inside the
              // MultiBlocProvider above, so routing a tap can still reach the
              // app-wide cubits.
              navigatorKey: PushService.instance.navigatorKey,
              debugShowCheckedModeBanner: false,
              title: 'مقاولون',
              // The app is Arabic and right-to-left, and until now it never
              // said so: with no `locale` and no delegates, `MaterialApp`
              // falls back to `en_US`, which means `Directionality.of` returns
              // LTR everywhere. Individual screens had been papering over that
              // one at a time — around twenty of them wrap their own body in
              // `Directionality(textDirection: TextDirection.rtl)` — but the
              // home shell, the feed, browse, requests, chats and the profile
              // never did, so they laid out mirrored: the bottom bar started
              // at الرئيسية on the left, every carousel scrolled in from the
              // wrong edge, and each section's icon and "الكل" button sat on
              // the side opposite the text they belonged to.
              //
              // Declaring it here fixes all of them at once. The screens that
              // already force RTL are unaffected — a `Directionality` inside
              // an RTL context is a no-op — so this only moves the ones that
              // were wrong.
              //
              // It also gives `AppPageTransitionsBuilder` the direction it
              // documents itself as needing, and hands Material's own widgets
              // (date pickers, text-selection menus, the "no items" strings)
              // their Arabic translations instead of English ones.
              locale: const Locale('ar'),
              supportedLocales: const <Locale>[Locale('ar')],
              localizationsDelegates: const <LocalizationsDelegate<Object>>[
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              theme: ThemeData(
                // Was `primarySwatch: Colors.blue`, which is what every
                // Material widget the app does not style by hand fell back to:
                // text selection handles and the caret, dialog and date-picker
                // accents, default progress indicators, switches and radios all
                // rendered blue inside a green product. Seeding the scheme from
                // the brand colour is what makes those agree with the rest of
                // the app without restyling each one.
                colorScheme: ColorScheme.fromSeed(
                  seedColor: MyStyles.c2,
                  primary: MyStyles.c2,
                ),
                scaffoldBackgroundColor: Colors.white,
                // Applies the app's shared-axis transition to every
                // MaterialPageRoute at once — see [AppPageTransitionsBuilder]
                // for why iOS is left on the Cupertino builder.
                pageTransitionsTheme: const PageTransitionsTheme(
                  builders: <TargetPlatform, PageTransitionsBuilder>{
                    TargetPlatform.android: AppPageTransitionsBuilder(),
                    TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
                  },
                ),
              ),
              onGenerateRoute: onRouteGenerate,
              // The «متجر موثّق» band under every screen (owner, 10 Nov 2026); see [SealFrame] for why it is a
              // band under the navigator and not a badge over it, and for when it is held back. Above it, the app's one minute
              // clock (F-sweep F38): every «منذ 5 دقائق» below reads it ([MinuteClock]), so a list, an inbox or an advert says
              // its age again each minute, for one timer and a redraw of those texts only. It reads nothing.
              builder: (BuildContext context, Widget? navigator) =>
                  MinuteClockScope(child: SealFrame(child: navigator ?? const SizedBox.shrink())),
            ),
          );
        });
  }
}

/// The app's three named routes, and nothing else. Any other name — a link's
/// path, if the platform ever hands one in as the initial route — is unknown
/// (null): the navigator then starts at '/', and the link is app_links' to
/// route (DeepLinkService). Its default arm built «أهلًا بك», so every link
/// pushed the sign-in screen over a signed-in session (rev22, API-ONLY O-1).
Route<dynamic>? onRouteGenerate(RouteSettings settings) {
  switch (settings.name) {
    case '/':
      // An unsupported build goes no further: this is a dead end with no back
      // button, which is the point.
      final AppVersionStatus verdict = AppVersionGate.current;
      if (verdict.mustUpdate) {
        return MaterialPageRoute(
          builder: (ctx) => UpdateRequiredPage(status: verdict),
        );
      }
      // Always the splash, signed in or not. It is what picks between the
      // welcome screen and the home shell once its beat is over — routing
      // straight to `HomePage` here is what made a returning user land on the
      // feed without ever seeing the brand. See [SplashPage].
      return MaterialPageRoute(builder: (ctx) => const SplashPage());
    case 'customer_login_page':
      return MaterialPageRoute(
        builder: (ctx) => const CustomerLoginPage(),
      );
    case 'constructor_login_page':
      return MaterialPageRoute(
        builder: (ctx) => const ConstructorLoginPage(),
      );
    default:
      return null;
  }
}

/// Sends the app back to its launch route after the identity behind it changes.
///
/// Used by sign-out, by account deletion, and by a guest choosing to sign in —
/// every path that changes who the app thinks it is.
///
/// ## Why `Phoenix.rebirth` alone is not enough
///
/// It rebuilds the widget tree, and that half works: a fresh `MultiBlocProvider`
/// means fresh cubits, which is what clears the previous user's data out of
/// memory. What it does not do is reset the route.
///
/// `MaterialApp.navigatorKey` is a `GlobalKey` owned by `PushService.instance`,
/// a singleton that outlives the rebirth. A `GlobalKey` *reparents* its element
/// rather than letting a new one be built, so the rebuilt `MaterialApp` adopts
/// the very same `Navigator` — with its entire route stack intact. The user was
/// left standing on `HomePage` while everything underneath it was replaced:
/// the tab bar silently switched to the signed-out layout, the feeds re-fetched,
/// and nothing navigated. It read as the app freezing on sign-out.
///
/// Resetting the stack after the rebirth frame is what actually returns them to
/// `'/'`, which routes to the welcome screen or the home shell depending on
/// [userPhone]. Post-frame because the rebuilt tree has to be mounted before
/// the navigator can be driven.
void restartApp(BuildContext context) {
  // The launch route is on its way back, and its first frame must not carry the seal's band
  // ([SealFrame]); the splash lets it go once the destination is up.
  SealFrame.held.value = true;
  Phoenix.rebirth(context);
  WidgetsBinding.instance.addPostFrameCallback((_) {
    PushService.instance.navigatorKey.currentState
        ?.pushNamedAndRemoveUntil('/', (Route<dynamic> route) => false);
  });
}

String? userPhone;

/// The local half of a sign-in on this device (`otp_page.dart`): the stored
/// phone, and the in-memory one beside it, as `setUserPhone` does at launch.
///
/// The stored phone alone is only read back by `main()`, which a sign-in does
/// not re-run, so every reader of [userPhone] saw nobody until the next cold
/// start. Three of its readers: the save buttons passed an empty owner, which
/// keeps a save on this device and never mirrors it to the account; in the API
/// build the forms ask `SignedIn.phone`, which reads it, and would refuse to
/// publish; and a session the API ended was ignored ([signedInHere]), leaving
/// a signed-in shell whose every call is refused.
Future<void> rememberSignedIn(String phone) async {
  final SharedPreferences prefs = await SharedPreferences.getInstance();
  await prefs.setString('phone', phone);
  userPhone = phone;
}

/// «تغيير رقم الجوال» (legal issue 28-a): the same account under a new number, so this device does what a sign-in does
/// with it. What the device keeps per account ([loadDeviceStores]) is keyed `<store>|<number>`, and
/// `<store>|<number>|pending` for a save the server has not taken yet; those keys move to the new number first, so the
/// account's lists, idea books and blocks are still its own here, unsent saves included. Then the number is remembered,
/// the stores are read under it and their server copies pulled. The caller then starts the shell again on the new
/// number: every cubit the shell bound to the old one (`HomePage`) is bound again there.
Future<void> afterPhoneChanged({required String from, required String to}) async {
  final SharedPreferences prefs = await SharedPreferences.getInstance();
  if (from.isNotEmpty && to.isNotEmpty && from != to) {
    for (final String key in prefs.getKeys().toList()) {
      final int at = key.indexOf('|$from');
      if (at < 0) continue;
      final int end = at + 1 + from.length;
      if (end != key.length && key[end] != '|') continue;
      final String moved = '${key.substring(0, at)}|$to${key.substring(end)}';
      final Object? value = prefs.get(key);
      if (value is String) {
        await prefs.setString(moved, value);
      } else if (value is List) {
        await prefs.setStringList(moved, value.cast<String>());
      } else if (value is bool) {
        await prefs.setBool(moved, value);
      } else if (value is int) {
        await prefs.setInt(moved, value);
      } else if (value is double) {
        await prefs.setDouble(moved, value);
      } else {
        continue;
      }
      await prefs.remove(key);
    }
  }
  await rememberSignedIn(to);
  await loadDeviceStores(owner: to);
  unawaited(syncDeviceStores(to, force: true));
}

/// Whether this device holds a signed-in person, as the ended-session
/// listener asks it: the in-memory phone, which launch, sign-in and sign-out
/// all keep ([rememberSignedIn], [resetToGuest]).
bool signedInHere() => userPhone != null;

/// Back to a guest on this device: the local half of the sign-out, whether the
/// person tapped it (55c) or the API ended the session (58b).
///
/// The النفاذ gate is cached for the run, and the next account may be told
/// something different. `userPhone` is what the route table reads, and
/// `Phoenix.rebirth` does not re-run `main()`, so it is cleared here or the
/// rebirth lands straight back on HomePage. The device's guest lists replace
/// the account's. Then the app restarts on '/', which a null `userPhone` routes
/// to the welcome screen. The restart uses the navigator's context, which sits
/// under Phoenix and outlives whichever screen asked.
Future<void> resetToGuest() async {
  NafathConfig.forget();
  // This account's place on the moderators list and its elevation are not the
  // next one's.
  ModeratorSession.instance.forget();
  userPhone = null;
  isGuestUser = false;
  // The offer drafts kept on this phone (the offer plan, §14.8): the next person to sign in on it finds none of them.
  await QuoteDrafts.forgetAll();
  await loadDeviceStores(owner: '');
  final BuildContext? context = PushService.instance.navigatorKey.currentContext;
  if (context == null || !context.mounted) return;
  restartApp(context);
}

/// A session the API ended (58b) — signed out elsewhere, «sign
/// out of all devices», a detected theft, a suspension, the ninety days — takes
/// this device back to the welcome screen with one sentence, instead of leaving
/// a signed-in shell whose every call is refused. Subscribed once, by `main()`,
/// before the first frame. The teardown is the one the profile page's button
/// uses, so the two arriving together run once.
///
/// A test passes the three steps that sign out, restart and toast; who is
/// signed in and the shared teardown stay as `main()` has them, and
/// `sign_in_identity_test.dart` holds those two.
StreamSubscription<String> listenForEndedSessions({
  Future<void> Function() signOutLocally = _signOutWithoutTheApi,
  Future<void> Function() backToGuest = resetToGuest,
  void Function(String message) tell = _tellAfterRestart,
}) {
  return SessionEvents.ended.listen((String code) {
    unawaited(onSessionEnded(
      code,
      signedIn: signedInHere,
      tearDown: tearDownSession,
      signOutLocally: signOutLocally,
      backToGuest: backToGuest,
      tell: tell,
    ));
  });
}

/// The API has already ended the session, so this device's sign-out does not
/// ask it to (A5).
Future<void> _signOutWithoutTheApi() => signOutThisDevice(askTheApi: false);

/// After the restart's frame, on the overlay of the navigator the rebirth kept.
/// Not from the navigator's own context: a toast finds its overlay from the
/// entry it is asked from, and the navigator sits above every entry of its
/// own, so the sentence was never shown — and the toast's timer threw when it
/// came to dismiss an entry nothing had inserted (Small_Phone, P-1).
void _tellAfterRestart(String message) => WidgetsBinding.instance.addPostFrameCallback((_) {
      final BuildContext? context = _inNavigatorEntry();
      if (context != null && context.mounted) showAlertToast(message, context);
    });

/// The first element under the navigator's overlay that can find it: inside
/// its bottom entry, a few levels down. The toast builds its widget before it
/// inserts it, so the entry being a route the restart is removing is harmless.
BuildContext? _inNavigatorEntry() {
  Element? found;
  void visit(Element element) {
    if (found != null) return;
    if (Overlay.maybeOf(element) != null) {
      found = element;
    } else {
      element.visitChildElements(visit);
    }
  }

  PushService.instance.navigatorKey.currentState?.overlay?.context.visitChildElements(visit);
  return found;
}

/// Loads every device-local store for [owner] — a phone, or `''` for the
/// guest lists.
///
/// Called before the first frame, and again whenever the account changes:
/// sign-in (`otp_page.dart`) and sign-out (`profile_page.dart`), neither of
/// which re-runs `main`. The stores are keyed per account, so this is what
/// stops the next person to sign in on the same handset inheriting the
/// previous one's block list, shortlists and ideabooks (and, before 30 Nov 2026, muted channels: nothing is muted now, and
/// [NotificationPrefs.load] reads nothing).
///
/// Before the first feed is built, because every list filters blocked
/// authors out as it maps documents to models, cards decide whether to draw a
/// filled heart or bookmark while they scroll, and the inbox once filtered on the
/// mutes (it filters on none now) — all synchronous checks. One SharedPreferences read each.
Future<void> loadDeviceStores({required String owner}) async {
  await BlockedUsers.instance.load(owner: owner);
  await SavedContractors.instance.load(owner: owner);
  await SavedGoods.instance.load(owner: owner);
  await SavedRequests.instance.load(owner: owner);
  await SavedProperties.instance.load(owner: owner);
  await NotificationPrefs.instance.load(owner: owner);
  await Ideabooks.instance.load(owner: owner);
}

/// Merges [phone]'s server copies into the loaded stores.
///
/// Each store skips the query inside its own sync interval unless [force]
/// — a sign-in forces it, a launch does not. Every one is a union that never
/// removes, so a launch inside the window bought six queries for nothing.
Future<void> syncDeviceStores(String phone, {bool force = false}) async {
  await Future.wait(<Future<void>>[
    BlockedUsers.instance.syncFromServer(phone, force: force),
    SavedContractors.instance.syncFromServer(phone, force: force),
    SavedGoods.instance.syncFromServer(phone, force: force),
    SavedRequests.instance.syncFromServer(phone, force: force),
    SavedProperties.instance.syncFromServer(phone, force: force),
    Ideabooks.instance.syncFromServer(phone, force: force),
  ]);
}

Future setUserPhone() async {
  SharedPreferences pref1 = await SharedPreferences.getInstance();
  userPhone = pref1.getString('phone');

  // The keystore's tokens are the identity, and B1 says whose (55b).
  final SecureTokenStore store = SecureTokenStore();
  userPhone = await resolveStoredPhone(
    storedPhone: userPhone,
    tokens: store,
    phoneFromMe: () async => (await MeApi(ApiClient.fromEnvironment(tokens: store)).me()).phone,
    storePhone: (String phone) => pref1.setString('phone', phone),
    forgetPhone: () async {
      debugPrint('main: a stored phone with no tokens behind it; signing out.');
      // NOT a sign-out, on purpose, though it looks like one: the push token
      // is not killed here. On the first launch after an upgrade this is the
      // forced re-login, and killing the token would silence the same
      // person's notifications through the drain — the common case — to
      // guard the rare different person signing in at this very moment. A
      // trade, not an omission (55c-1, agreed with c8). A sign-out kills it
      // (`apiSignOut`).
      await pref1.remove('phone');
    },
  );
}
