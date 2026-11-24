// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GUEST'S «دفاتر أفكاري» SAYS ONE THING AND OFFERS ONE THING (the review of fixI, 24 Nov 2026). It said «سجل الدخول لاستخدام
// حسابك», then «احفظ صور الأعمال التي تعجبك…» (an invitation to a save the door refuses), then offered «تصفح معرض الأفكار» (the page
// he came from): three sentences pulling two ways, and no way to sign in. Now: the sign-in words, and a «تسجيل الدخول» button that
// does what the home header's chip does (`signInFromGuest`: the guest flag and the phone dropped, the app restarted into the welcome
// screen). A signed-in empty shelf is as it was.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/ui/widgets/home/home_header.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart' show kSavedTestAccount;

const String _hint = 'احفظ صور الأعمال التي تعجبك من معرض الأفكار، ثم أرسل الدفتر كله في طلب واحد.';
const String _browse = 'تصفح معرض الأفكار';
const String _empty = 'لا توجد دفاتر بعد';

/// N1–N4 that take everything and hold nothing.
class _Books implements IdeabooksRemote {
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async => const IdeabooksPull();

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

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
  late bool wasFatal;
  late UsersCubit cubit;

  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasFatal = WidgetController.hitTestWarningShouldBeFatal;
    WidgetController.hitTestWarningShouldBeFatal = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    Ideabooks.instance.remoteForTesting = _Books();
    Ideabooks.instance.clearInMemory();
    cubit = UsersCubit();
  });
  tearDown(() async {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = wasFatal;
    Ideabooks.instance.remoteForTesting = null;
    Ideabooks.instance.clearInMemory();
    await cubit.close();
  });

  /// [page] under a [Phoenix], so a restart is a thing this test can see: [born] counts the builds from nothing.
  Future<void> pump(WidgetTester tester, Widget page, void Function() onBorn) async {
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(Phoenix(
      child: _Born(
        onBorn: onBorn,
        child: BlocProvider<NotificationsCubit>(
          create: (_) => NotificationsCubit(),
          child: BlocProvider<UsersCubit>.value(
            value: cubit,
            child: ScreenUtilInit(
              designSize: const Size(400, 800),
              builder: (BuildContext context, Widget? _) => MaterialApp(
                builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
                home: page,
              ),
            ),
          ),
        ),
      ),
    ));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  group('a guest on «دفاتر أفكاري»', () {
    setUp(() async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
    });

    testWidgets('sees the sign-in words and a «تسجيل الدخول» button, and not the save hint, the browse button or «no books yet»',
        (WidgetTester tester) async {
      await pump(tester, const IdeabooksPage(), () {});
      expect(find.text(kSignInToUseAccount), findsOneWidget);
      expect(find.text('سجل الدخول لاستخدام حسابك'), findsOneWidget, reason: 'the exact words of «حسابي»');
      expect(find.widgetWithText(ElevatedButton, 'تسجيل الدخول'), findsOneWidget, reason: 'the way in, as a button');
      expect(find.text(_hint), findsNothing, reason: 'no invitation to a save the door refuses');
      expect(find.text(_browse), findsNothing, reason: 'no way back to the gallery he came from');
      expect(find.text(_empty), findsNothing);
    });

    testWidgets('«تسجيل الدخول» does what the home header\'s chip does: drops the guest flag and the phone, and restarts into the welcome screen',
        (WidgetTester tester) async {
      int born = 0;
      userPhone = kSavedTestAccount; // a phone left over from an earlier session: dropping the flag alone would leave it
      await pump(tester, const IdeabooksPage(), () => born++);
      expect(born, 1);
      await tester.tap(find.widgetWithText(ElevatedButton, 'تسجيل الدخول'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(isGuestUser, isFalse, reason: 'the guest flag is dropped');
      expect(userPhone, isNull);
      expect(born, 2, reason: 'the app restarted');
    });

    testWidgets('THE HEADER\'S CHIP, through the same action: the same two effects and the same restart', (WidgetTester tester) async {
      int born = 0;
      userPhone = kSavedTestAccount; // a phone left over from an earlier session
      await pump(tester, Scaffold(body: HomeHeader(onOpenProfile: () {})), () => born++);
      expect(find.text('تسجيل الدخول'), findsOneWidget, reason: 'the guest\'s chip');
      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(isGuestUser, isFalse);
      expect(userPhone, isNull);
      expect(born, 2, reason: 'the app restarted');
    });
  });

  testWidgets('CONTROL: signed in, the empty shelf is as it was: «no books yet», the save hint, «تصفح معرض الأفكار», and no sign-in button',
      (WidgetTester tester) async {
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    await Ideabooks.instance.load(owner: kSavedTestAccount);
    await pump(tester, const IdeabooksPage(), () {});
    expect(find.text(_empty), findsOneWidget);
    expect(find.text(_hint), findsOneWidget);
    expect(find.text(_browse), findsOneWidget);
    expect(find.text(kSignInToUseAccount), findsNothing);
    expect(find.text('تسجيل الدخول'), findsNothing);
  });
}
