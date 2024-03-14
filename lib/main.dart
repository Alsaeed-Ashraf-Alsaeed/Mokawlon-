import 'package:device_preview/device_preview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';

import 'package:real_state/logic/users_cubit/user_cubit.dart';

import 'package:firebase_core/firebase_core.dart';
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'firebase_options.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

void main() async {


  WidgetsFlutterBinding.ensureInitialized();

  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  FirebaseMessaging.instance.getToken();
  FirebaseMessaging.onBackgroundMessage(onBackgroundMessage);
  await setUserPhone();






  runApp( DevicePreview(
    enabled: false,
    tools: const [
      ...DevicePreview.defaultTools,

    ],
    builder: (context) => Phoenix(child: const MyApp()),
  ));
}

Future<void> onBackgroundMessage(RemoteMessage handler) async {
  print('recieved');
  return Future(() => null);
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
Future setUserPhone()async{
  SharedPreferences pref1 = await SharedPreferences.getInstance();
  userPhone = pref1.getString('phone');

}