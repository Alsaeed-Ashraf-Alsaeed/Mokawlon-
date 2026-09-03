import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/cupertino.dart'
    show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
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
import 'package:real_state/logic/push/push_service.dart';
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

import 'firebase_options.dart';

bool isGuestUser = false;

void main() async {
  isGuestUser = false;
  WidgetsFlutterBinding.ensureInitialized();

  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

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
  appVersionStatus = AppVersionGate.current = await AppVersionGate.check();

  await setUserPhone();

  // Before the first feed is built: every list filters blocked authors out as
  // it maps documents to models, and that check has to be synchronous. Loading
  // it late would render a blocked user's card and then remove it.
  await BlockedUsers.instance.load();
  // Same reason, one step weaker: cards decide whether to draw a filled heart
  // synchronously as they scroll, so the shortlist has to be in memory before
  // the first list is built. Cheap — one SharedPreferences read.
  await SavedContractors.instance.load();
  await SavedGoods.instance.load();
  await SavedRequests.instance.load();
  await SavedProperties.instance.load();
  // The inbox filters on these as it maps documents to models, so they have to
  // be in memory before the first list is built — same constraint as the block
  // list, same one-read cost.
  await NotificationPrefs.instance.load();
  // Only read when the offer sheet opens, but loading it here keeps every
  // device-local store on one code path and costs one more preferences read.
  await BidDefaults.instance.load();
  // Same constraint as the shortlist, one step stronger: every tile in معرض
  // الأفكار decides whether to draw a filled bookmark while the grid is
  // scrolling past, and that check has to be synchronous. One preferences read.
  await Ideabooks.instance.load();
  if (userPhone != null) {
    // Not awaited: this only adds blocks made on the user's *other* devices,
    // and a slow network must not hold up the first frame.
    unawaited(BlockedUsers.instance.syncFromServer(userPhone!));
    unawaited(SavedContractors.instance.syncFromServer(userPhone!));
    unawaited(SavedGoods.instance.syncFromServer(userPhone!));
    unawaited(SavedRequests.instance.syncFromServer(userPhone!));
    unawaited(SavedProperties.instance.syncFromServer(userPhone!));
    unawaited(Ideabooks.instance.syncFromServer(userPhone!));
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
  try {
    await PushService.instance
        .initialize()
        .timeout(const Duration(seconds: 5));
  } on TimeoutException {
    debugPrint('Push initialisation timed out; starting without it.');
  } catch (e, s) {
    debugPrint('Push initialisation failed: $e');
    debugPrintStack(stackTrace: s);
  }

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

/// Whether this build is still served, decided once at startup.
AppVersionStatus appVersionStatus = AppVersionStatus.ok;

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
  if (Session.migrationRequired && Session.needsReauth(userPhone)) {
    debugPrint('main: stored login predates Firebase sessions; re-login needed.');
    await pref1.remove('phone');
    userPhone = null;
  }
}
