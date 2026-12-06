// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// pwR5-A2 (item 44, L5): the empty state of «معرض الأفكار» used to tell EVERY signed-in account «أضف صور أعمالك السابقة من حسابي»,
// but the row is not on «حسابي» (it is the tile «أعمالي و مشاريعي السابقة» inside «ملفي الشخصي»), and only a contractor has it. So the
// sentence splits by role, and its path is built from the labels the contractor taps (`kMyWorkPath`):
//   contractor: «أضف صور أعمالك السابقة من: حسابي ← ملفي الشخصي ← أعمالي و مشاريعي السابقة، لتظهر هنا لكل العملاء.»
//   customer, guest (and an account whose profile has not arrived): «سيظهر هنا معرض أعمال المقاولين فور نشرها.»
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/profile_page.dart' show kMyWorkPath;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

const String _forContractor = 'أضف صور أعمالك السابقة من: حسابي\u00A0←\u00A0ملفي الشخصي\u00A0←\u00A0أعمالي و مشاريعي السابقة، لتظهر هنا لكل العملاء.';
const String _forEveryoneElse = 'سيظهر هنا معرض أعمال المقاولين فور نشرها.';
const String _title = 'لا توجد أعمال منشورة بعد';

/// C7 with no photograph at all, so the page draws its empty state.
class _Nothing implements IdeasReads {
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async => IdeasPage.end;
}

UserModel _me({required bool customer}) => UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _phone, stars: '0', wasCustomer: customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  Future<void> open(WidgetTester tester, {required bool guest, UserModel? me}) async {
    isGuestUser = guest;
    userPhone = guest ? null : _phone;
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final UsersCubit users = UsersCubit()..ideasReads = _Nothing();
    addTearDown(users.close);
    users.currentUserModel = me;
    await users.paginateIdeas(reset: true);
    await tester.pumpWidget(BlocProvider<UsersCubit>.value(
      value: users,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: const IdeaGalleryPage(),
        ),
      ),
    ));
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text(_title), findsOneWidget, reason: 'CONTROL: the empty state is what is drawn');
  }

  test('THE PATH IS THE THREE LABELS A CONTRACTOR TAPS, in order', () {
    expect(kMyWorkPath, 'حسابي\u00A0←\u00A0ملفي الشخصي\u00A0←\u00A0أعمالي و مشاريعي السابقة');
    expect(_forContractor, 'أضف صور أعمالك السابقة من: $kMyWorkPath، لتظهر هنا لكل العملاء.');
  });

  testWidgets('A CONTRACTOR is told the real path, not «من حسابي»', (WidgetTester tester) async {
    await open(tester, guest: false, me: _me(customer: false));
    expect(find.text(_forContractor), findsOneWidget);
    expect(find.text(_forEveryoneElse), findsNothing);
    expect(find.textContaining('من حسابي'), findsNothing);
  });

  testWidgets('A CUSTOMER, who has no such tile, is not sent to look for it', (WidgetTester tester) async {
    await open(tester, guest: false, me: _me(customer: true));
    expect(find.text(_forEveryoneElse), findsOneWidget);
    expect(find.textContaining('أضف صور أعمالك'), findsNothing);
    expect(find.textContaining('أعمالي و مشاريعي السابقة'), findsNothing);
  });

  testWidgets('A GUEST gets the same line as before, even with a contractor\'s profile still held in the cubit (the guest flag wins)', (WidgetTester tester) async {
    await open(tester, guest: true, me: _me(customer: false));
    expect(find.text(_forEveryoneElse), findsOneWidget);
    expect(find.textContaining('أضف صور أعمالك'), findsNothing);
  });

  testWidgets('A SIGNED-IN ACCOUNT WHOSE PROFILE HAS NOT ARRIVED is no contractor yet (the profile page draws no such tile either)', (WidgetTester tester) async {
    await open(tester, guest: false, me: null);
    expect(find.text(_forEveryoneElse), findsOneWidget);
    expect(find.textContaining('أضف صور أعمالك'), findsNothing);
  });
}
