// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CAMERA ON THE AVATAR (owner, 12 Nov 2026: "user can change their image in the app by the settings and add a icon on the avatar
// as a short cut"): the profile header's avatar carries a camera that runs the same photo change as the «الصورة الشخصية» row. A guest
// has none, a card given no callback has none, and nothing happens while a photo is uploading.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';

UserModel _user() => UserModel(
      name: 'سلطان', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: '', stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Future<void> _pump(WidgetTester tester, {UserModel? user, bool guest = false, bool uploading = false, VoidCallback? onChangePhoto}) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  return tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(
            child: ProfileHeaderCard(user: user, isGuest: guest, uploadingAvatar: uploading, onChangePhoto: onChangePhoto),
          ),
        ),
      ),
    ),
  ));
}

Finder _camera() => find.byKey(const ValueKey<String>('profileAvatarCamera'));
Finder _door() => find.byKey(const ValueKey<String>('profileAvatarChange'));

void main() {
  testWidgets('A signed-in account sees the camera on its avatar, and the avatar and the camera both run the photo change', (WidgetTester tester) async {
    int taps = 0;
    await _pump(tester, user: _user(), onChangePhoto: () => taps++);
    expect(_camera(), findsOneWidget);
    expect(find.byIcon(Icons.photo_camera_outlined), findsOneWidget);
    expect(find.bySemanticsLabel('تغيير الصورة الشخصية'), findsOneWidget, reason: 'a screen reader hears what the camera does');
    await tester.tap(_camera());
    expect(taps, 1, reason: 'the camera');
    await tester.tap(_door());
    expect(taps, 2, reason: 'the avatar itself');
  });

  testWidgets('A guest has no camera: there is nothing of theirs to change', (WidgetTester tester) async {
    int taps = 0;
    await _pump(tester, guest: true, onChangePhoto: () => taps++);
    expect(_camera(), findsNothing);
    expect(_door(), findsNothing);
    expect(taps, 0);
  });

  testWidgets('An account not yet loaded (no profile document) has no camera either', (WidgetTester tester) async {
    await _pump(tester, onChangePhoto: () {});
    expect(_camera(), findsNothing);
  });

  testWidgets('A card given no callback draws no camera and no tap target', (WidgetTester tester) async {
    await _pump(tester, user: _user());
    expect(_camera(), findsNothing);
    expect(_door(), findsNothing);
  });

  testWidgets('While a photo is uploading the avatar shows the spinner and a tap does nothing', (WidgetTester tester) async {
    int taps = 0;
    await _pump(tester, user: _user(), uploading: true, onChangePhoto: () => taps++);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.tap(_door(), warnIfMissed: false);
    await tester.tap(_camera(), warnIfMissed: false);
    expect(taps, 0, reason: 'a second upload cannot start over the first');
  });

  testWidgets('A CONTRACTOR\'S HEADER DRAWS NO ROW OF NUMBERS (owner, 15 Nov 2026: «this whole row remove it»): no hourly rate, no works '
      'done, no project rating; the name, the role and the city stay', (WidgetTester tester) async {
    final UserModel contractor = _user()
      ..wasCustomer = false
      ..hourlyRate = '150'
      ..commulativeRating = 4.8;
    await _pump(tester, user: contractor);
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text('مقاول'), findsOneWidget, reason: 'the control: this is a contractor\'s header, where the row used to be drawn');
    for (final String gone in <String>['سعر الساعة', 'أعمال منجزة', 'تقييم المشاريع', '150 ريال', '4.8', 'جديد']) {
      expect(find.text(gone), findsNothing, reason: gone);
    }
    expect(find.byIcon(Icons.payments_outlined), findsNothing);
    expect(find.byIcon(Icons.done_all), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
