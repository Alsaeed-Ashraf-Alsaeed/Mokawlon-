// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GUEST'S CENTRE TAB (the owner, 10 Nov 2026: "remove calculate the cost of the building it is not
// good", and, asked what the guest's button becomes, "Sign in / create account"). The bar's middle
// destination is a button, not a page: for a guest it reads «دخول», and tapping it drops the guest flag and
// the phone and restarts the app — the same door as the header's «تسجيل الدخول» chip, which lands on the
// welcome screen that offers both «تسجيل الدخول» and «إنشاء حساب». It is no longer the building-cost
// estimator, and it is not the ad composer either (a guest cannot publish one).
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/home_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Counts how many times the tree under [Phoenix] was built from nothing: one per restart.
class _Born extends StatefulWidget {
  const _Born({required this.child, required this.onBorn});
  final Widget child;
  final VoidCallback onBorn;
  @override
  State<_Born> createState() => _BornState();
}

class _BornState extends State<_Born> {
  @override
  void initState() {
    super.initState();
    widget.onBorn();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = true;
    userPhone = null;
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets(
      'A GUEST\'S CENTRE TAB reads «دخول», and a tap signs the guest out into the welcome screen: no estimator, no ad composer',
      (WidgetTester tester) async {
    // This build has no API address, so every feed under the bar logs its refusal with a stack trace
    // (hundreds of lines); none of it is the subject here. Put back inside the body: the binding checks
    // that no foundation variable is left changed before any tearDown runs.
    final DebugPrintCallback wasDebugPrint = debugPrint;
    debugPrint = (String? message, {int? wrapWidth}) {};
    try {
      await _guestTab(tester);
    } finally {
      debugPrint = wasDebugPrint;
    }
  });
}

Future<void> _guestTab(WidgetTester tester) async {
  int born = 0;
  await tester.pumpWidget(Phoenix(
    child: _Born(
      onBorn: () => born++,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: [
            BlocProvider<UsersCubit>(create: (_) => UsersCubit()),
            BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
            BlocProvider<NotificationsCubit>(
                create: (_) => NotificationsCubit()),
            BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
            BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
            BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
          ],
          child: MaterialApp(
            navigatorKey: PushService.instance.navigatorKey,
            routes: <String, WidgetBuilder>{
              '/': (BuildContext _) => isGuestUser
                  ? const HomePage(phone: '')
                  : const Scaffold(body: Text('welcome')),
            },
          ),
        ),
      ),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 500));
  expect(born, 1);

  // The control: a guest's bar has the centre button, with the sign-in glyph.
  expect(find.text('دخول'), findsOneWidget);
  expect(find.byIcon(Icons.login_outlined), findsOneWidget);
  // And what it replaced is gone, the ad composer's word included.
  expect(find.text('احسب'), findsNothing);
  expect(find.text('أعلن'), findsNothing);
  expect(find.byIcon(Icons.calculate_outlined), findsNothing);
  expect(find.byIcon(Icons.campaign_outlined), findsNothing);

  await tester.tap(find.text('دخول'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));

  expect(isGuestUser, isFalse, reason: 'the guest flag is dropped');
  expect(userPhone, isNull);
  expect(born, 2, reason: 'the app restarted');
  expect(find.text('welcome'), findsOneWidget,
      reason: 'and lands where the welcome screen is');
}
