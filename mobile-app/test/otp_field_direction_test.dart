// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';

/// The code screen, under the RTL locale the app actually runs in.
///
/// ## What this exists to stop happening again
///
/// The six boxes are painted over ONE hidden `TextField`, and `CodeBoxes` reads
/// `controller.text` out of it. That field had no `textDirection`, so it
/// inherited the RTL of `Locale('ar')` and the code left the phone **reversed**
/// — 753965 was submitted as 569357 and the server rightly refused it.
///
/// Nothing on screen could show this. The boxes render `value[i]` inside their
/// own LTR `Directionality`, so they displayed the code exactly as it had been
/// typed while the string behind them ran the other way. The only symptom
/// available to anybody was a correct code being rejected, over and over, which
/// reads as a broken backend rather than a text field.
///
/// `AuthPhoneField` beside it has carried the same fix, and a test for it, the
/// whole time. This field had neither, which is the entire reason the bug
/// survived.
///
/// ## Which of these actually guards the bug
///
/// **The `textDirection` assertion does; the ordering one does not.** Verified
/// by deleting the fix and re-running: only the attribute test went red.
///
/// `tester.enterText` replaces the whole string in one call, so it never
/// exercises the incremental insertion the reversal came out of — that
/// behaviour lives in the engine's RTL caret handling, below anything a widget
/// test can drive. Writing the ordering test to *look* like the guard and
/// leaving it at that would have been the more comfortable option and a false
/// one.
///
/// So the ordering test is kept as a statement of the requirement — it still
/// catches a reversal introduced in Dart, which is the other way this could
/// come back — and the attribute test is the thing standing between this field
/// and the bug returning.
void main() {
  Future<void> pumpBoxes(
    WidgetTester tester,
    TextEditingController controller,
  ) async {
    await tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(390, 844),
        builder: (BuildContext context, Widget? child) => MaterialApp(
          // `Directionality` rather than `locale: ar`: the direction is what
          // reproduces the bug, and declaring the locale without the delegates
          // Flutter ships for it only raises a warning the test framework
          // treats as a failure.
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: CodeBoxes(
                controller: controller,
                focus: FocusNode(),
                length: 6,
                enabled: true,
                onSubmit: () {},
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump();
  }

  // Documentation of the requirement, not the guard — see the note above.
  testWidgets('the code is submitted in the order it was typed',
      (WidgetTester tester) async {
    final TextEditingController controller = TextEditingController();
    addTearDown(controller.dispose);
    await pumpBoxes(tester, controller);

    await tester.enterText(find.byType(TextField), '753965');
    await tester.pump();

    // Not '569357'. This is the whole bug, stated once.
    expect(controller.text, '753965');
  });

  // THE guard. Delete `textDirection` from `CodeBoxes` and this is what fails.
  testWidgets('the hidden field is left-to-right whatever the locale',
      (WidgetTester tester) async {
    final TextEditingController controller = TextEditingController();
    addTearDown(controller.dispose);
    await pumpBoxes(tester, controller);

    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.textDirection, TextDirection.ltr);
  });

  testWidgets('an Arabic-numeral keyboard can enter the code',
      (WidgetTester tester) async {
    final TextEditingController controller = TextEditingController();
    addTearDown(controller.dispose);
    await pumpBoxes(tester, controller);

    // ٧٥٣٩٦٥ — what an Arabic keyboard produces, and the default on a great
    // many phones in this product's own market. Before the fold,
    // `FilteringTextInputFormatter.digitsOnly` deleted every one of these and
    // the box stayed empty while the code sat visible on the same screen.
    await tester.enterText(find.byType(TextField), '٧٥٣٩٦٥');
    await tester.pump();

    expect(controller.text, '753965');
  });

  testWidgets('the OS is offered the code from the SMS',
      (WidgetTester tester) async {
    final TextEditingController controller = TextEditingController();
    addTearDown(controller.dispose);
    await pumpBoxes(tester, controller);

    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.autofillHints, contains(AutofillHints.oneTimeCode));
  });
}
