import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/home_page.dart';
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

  await setUserPhone();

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
            ],
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              title: 'مقاولون',
              theme: ThemeData(
                primarySwatch: Colors.blue,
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
      return MaterialPageRoute(
          builder: (ctx) => userPhone == null
              ? const WelcomePage()
              : HomePage(
                  phone: userPhone!,
                ));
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

String? userPhone;

Future setUserPhone() async {
  SharedPreferences pref1 = await SharedPreferences.getInstance();
  userPhone = pref1.getString('phone');
}
