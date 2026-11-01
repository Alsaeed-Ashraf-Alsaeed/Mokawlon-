// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/cupertino.dart'
    show CupertinoPageTransitionsBuilder;
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/session_bootstrap.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/properties/maps_config.dart';
import 'package:real_state/data/web_services/users_firestore/app_version_gate.dart';
import 'package:real_state/ui/pages/update_required_page.dart';
import 'package:real_state/data/web_services/users_firestore/session.dart';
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
import 'package:real_state/ui/pages/welcome_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

// `show`, not a bare import: the package exports its own `Settings` and
// `Size`, which collide with Firestore's `Settings` and dart:ui's `Size`.
// Only the token setter is needed here.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    show MapboxOptions;

import 'package:real_state/data/api/session_events.dart';
import 'package:real_state/logic/session/session_teardown.dart';
import 'package:real_state/logic/session/sign_out_device.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/shared.dart';
import 'firebase_options.dart';

bool isGuestUser = false;

void main() async {
  isGuestUser = false;
  WidgetsFlutterBinding.ensureInitialized();

  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  // App Check: the attestation that says this request came from a build we
  // published, rather than from a script holding the same public config.
  //
  // Every rule in `firestore.rules` authenticates a USER and stops there.
  // Nothing establishes the CLIENT, which is why the per-address ceilings in
  // `backend/functions/index.js` say they "throttle rather than authorise" and name
  // this as the thing that would make them a guarantee.
  //
  // ## Activated here, enforced nowhere yet, and that order matters
  //
  // Activating only means the SDK starts attaching a token. Requests are still
  // answered without one until enforcement is switched on — in the Firebase
  // console, and with `APPCHECK_ENFORCE=true` on the functions. Doing that
  // before this build is in most people's hands would lock every user on an
  // older binary out of sign-in at once, from an endpoint that has no
  // fallback. See the rollout order in `backend/functions/.env.example`.
  //
  // `androidDebugProvider`/`appleProvider: debug` in a debug build so a
  // simulator, which has no App Attest and no Play Integrity, still gets a
  // token — its debug secret is registered in the console per machine.
  //
  // Never allowed to throw. An unregistered app, a device that fails Play
  // Integrity, an offline first launch: none of them is a reason the app
  // should not start, because none of them stops a request today.
  try {
    await FirebaseAppCheck.instance.activate(
      androidProvider:
          kDebugMode ? AndroidProvider.debug : AndroidProvider.playIntegrity,
      appleProvider: kDebugMode ? AppleProvider.debug : AppleProvider.appAttest,
    );
  } catch (e) {
    debugPrint('App Check not activated: $e');
  }

  // Start following the moderator elevation claim. Cheap — one listener, and a
  // token read only when the token itself changes. See `ModeratorSession`.
  // Not on the API build, which has no Firebase session: there A7 and B1 say
  // it, and the token stream's first answer — nobody — would clear it.
  if (!ApiConfig.enabled) ModeratorSession.instance.watch(FirebaseAuth.instance);

  // The Maps SDK reads its token from a process-wide slot rather than from a
  // widget, so it has to be set before the first [MapWidget] is built — not
  // inside the map screens, which are reachable from a push tap on the very
  // first frame. Synchronous and cheap; skipped entirely when no token is
  // configured, which is the state that keeps the map features off.
  if (MapsConfig.configured) {
    MapboxOptions.setAccessToken(MapsConfig.token);
    // Asks the platform whether its GPU can run the map renderer. Awaited
    // because `MapsConfig.canRenderMaps` must be truthful by the time the
    // first screen builds — a push tap can open the map on frame one.
    await MapsConfig.detectGraphics();
  }

  // Firestore reads are the app's main running cost, so lean on the local
  // cache as hard as possible.
  //
  // Persistence is on by default on mobile, but the cache is capped at 40MB
  // and evicts silently once full — after which every list re-reads from the
  // server. Uncapping it means a page already fetched stays free to re-render,
  // and a cold launch can serve from disk instead of billing four queries.
  FirebaseFirestore.instance.settings = const Settings(
    persistenceEnabled: true,
    cacheSizeBytes: Settings.CACHE_SIZE_UNLIMITED,
  );

  // Before anything else reads or writes: this build may be older than the
  // backend still serves. Once `firestore.rules.next` requires a session, an
  // app that predates sign-in has every write denied while reads keep working
  // — so it opens, looks perfectly normal, and silently refuses to save. The
  // gate turns that into a screen that says what is wrong.
  //
  // Fails open on every error path, including a timeout, so a Firestore hiccup
  // cannot lock anyone out of an app that is perfectly current.
  // Assigned to the gate's own static as well, so [PushService] — which routes
  // notification taps from outside the widget tree — can consult the same
  // verdict instead of pushing a screen over the update wall.
  //
  // NOT awaited. The check has a 5-second timeout, and awaiting it here held
  // the native launch image for the whole of it on a slow link — before the
  // splash, before anything. [SplashPage._leave] awaits the same future
  // before it routes anywhere, which is the first place the verdict is
  // actually needed; the route table's own check covers every rebirth after.
  AppVersionGate.pending = AppVersionGate.check().then((AppVersionStatus s) {
    appVersionStatus = AppVersionGate.current = s;
    return s;
  });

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

  // The API build: a sign-out that could not reach FCM left this install's
  // push token alive and marked the kill owed (`PushService.killDeviceToken`).
  // Finished here, as a guest if need be. Not awaited, and it never throws.
  if (ApiConfig.enabled) unawaited(PushService.instance.finishOwedKill());
  // And a session the API ends from here on takes the device back to sign-in.
  if (ApiConfig.enabled) listenForEndedSessions();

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
            ),
          );
        });
  }
}

Route onRouteGenerate(RouteSettings settings) {
  switch (settings.name) {
    case '/':
      // An unsupported build goes no further: this is a dead end with no back
      // button, which is the point.
      if (appVersionStatus.mustUpdate) {
        return MaterialPageRoute(
          builder: (ctx) => UpdateRequiredPage(status: appVersionStatus),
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
      return MaterialPageRoute(builder: (ctx) => const WelcomePage());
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

/// Whether this device holds a signed-in person, as the ended-session
/// listener asks it: the in-memory phone, which launch, sign-in and sign-out
/// all keep ([rememberSignedIn], [resetToGuest]).
bool signedInHere() => userPhone != null;

/// Back to a guest on this device: the local half of the API build's sign-out,
/// whether the person tapped it (55c) or the API ended the session (58b). The
/// Firestore build's is inline in `ProfilePage._signOut` — the same four steps;
/// keep the two in step until that build is retired. A fifth here, the
/// moderator elevation, is cleared on the Firestore build by the token watcher
/// when its session ends.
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
  await loadDeviceStores(owner: '');
  final BuildContext? context = PushService.instance.navigatorKey.currentContext;
  if (context == null || !context.mounted) return;
  restartApp(context);
}

/// The API build (58b): a session the API ended — signed out elsewhere, «sign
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

/// Whether this build is still served, decided once at startup.
AppVersionStatus appVersionStatus = AppVersionStatus.ok;

/// Loads every device-local store for [owner] — a phone, or `''` for the
/// guest lists.
///
/// Called before the first frame, and again whenever the account changes:
/// sign-in (`otp_page.dart`) and sign-out (`profile_page.dart`), neither of
/// which re-runs `main`. The stores are keyed per account, so this is what
/// stops the next person to sign in on the same handset inheriting the
/// previous one's block list, shortlists, ideabooks and muted channels.
///
/// Before the first feed is built, because every list filters blocked
/// authors out as it maps documents to models, cards decide whether to draw a
/// filled heart or bookmark while they scroll, and the inbox filters on the
/// mutes — all synchronous checks. One SharedPreferences read each.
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

  // A phone stored by the pre-session login has no Firebase identity behind
  // it, so once `firestore.rules.next` is deployed its owner would reach a home
  // screen whose every query is denied — empty lists, no error, nothing to act
  // on. Dropping the stored phone sends them to the login screen instead, where
  // one WhatsApp code gets them a real session.
  //
  // Deliberately live *ahead* of those rules rather than alongside them. Rules
  // reach every client the instant they are deployed; an app update arrives
  // over days, so shipping both together would break precisely the users who
  // had not updated. Doing this first spreads the re-login out across the
  // rollout while unauthenticated access still works, and costs the same
  // logout either way. See [Session.migrationRequired].
  // The API build (55b): the keystore's tokens are the identity, and B1 says
  // whose. A stored phone with no Firebase session behind it is the NORMAL
  // state there, so the Firestore-era re-login check must not run.
  if (ApiConfig.enabled) {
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
    return;
  }
  if (Session.migrationRequired && Session.needsReauth(userPhone)) {
    debugPrint('main: stored login predates Firebase sessions; re-login needed.');
    await pref1.remove('phone');
    userPhone = null;
  }
}
